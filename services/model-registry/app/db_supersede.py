# 업로드 검사가 실패한 등록 · 다른 모델로 잠긴 등록(0277)을 같은 AAS 다시 등록이 대신한다(registry 0262). 등록 거래(db._write_all) 안에서만 부른다.
# 막는 것은 엔진 schema.sql 의 유일 색인 aas_instance(aas_identifier, version_label) 전체다(조건 없음).
# 색인 · 표는 바꾸지 않는다: 옛 행의 version_label 을 묘비 이름으로 바꿔 자리를 비우고, 옛 모델은 deleted_at 으로 숨긴다.
# 옛 aas_json · 판 · 짝 · 검사 기록은 지우지 않는다. 대신할 수 없으면 아무것도 바꾸지 않는다 — 새 짝 INSERT 가 지금처럼 409.
import psycopg

from .audit import write_audit
from .errors import RegistrationError
from .other_model_lock import locked_by_other_model

# 같은 AAS 의 같은 판으로 걸린 옛 짝. 잠가서 두 다시 등록이 함께 대신하지 못하게 한다(뒤에 온 쪽은 새 행과 부딪혀 409)
_LOCK_OLD = """
SELECT ai.aas_instance_id, c.ai_model_id
FROM aas_instance ai JOIN aas_composition c ON c.aas_composition_id = ai.aas_composition_id
WHERE ai.aas_identifier = %s AND ai.version_label = %s
FOR UPDATE OF ai
"""

# 대신해도 되는 모델의 판 하나는 두 갈래다. 둘 다 같은 「기록 없음」 조건(_NO_RECORDS)을 지킨다:
# 학습 · 추론 · 추론 결과 0. 판은 모델에 하나뿐.
_ONE_VERSION = """
SELECT mv.ai_model_version_id
FROM model_version mv
WHERE mv.ai_model_id = %(model)s
  AND (SELECT count(*) FROM model_version x WHERE x.ai_model_id = %(model)s) = 1
"""
_NO_RECORDS = """
  AND NOT EXISTS (SELECT 1 FROM inference_job j WHERE j.ai_model_version_id = mv.ai_model_version_id
                  OR j.aas_composition_id IN (SELECT c.aas_composition_id FROM aas_composition c WHERE c.ai_model_id = %(model)s))
  AND NOT EXISTS (SELECT 1 FROM inference_result r WHERE r.ai_model_version_id = mv.ai_model_version_id
                  OR r.aas_composition_id IN (SELECT c.aas_composition_id FROM aas_composition c WHERE c.ai_model_id = %(model)s))
  AND NOT EXISTS (SELECT 1 FROM train_run t WHERE t.base_ai_model_version_id = mv.ai_model_version_id
                  OR t.aas_composition_id IN (SELECT c.aas_composition_id FROM aas_composition c WHERE c.ai_model_id = %(model)s))
  AND NOT EXISTS (SELECT 1 FROM train_result t WHERE t.produced_model_version_id = mv.ai_model_version_id)
"""
# 갈래 1(0262) — 업로드 검사 실패: 마지막 검사 실패 · 성공 한 번도 없음 · 서빙 · 성능 값(model_profile) 기록 0 · 추론 가능 판정(blocked 밖) 없음.
# 확인 필요(prep.needs_review)도 잡은 failed 로 남는다 — 관리자가 거절했을 때만 대신하고, 결정 전 · 승인은 409(엔진 0165 gate_issues.review).
# 등록이 스스로 만드는 행(prep_job · 그 사건 · agent_task · job_output_line · dataset_build · serving_spec 류)은 기록으로 치지 않는다.
_REPLACEABLE = _ONE_VERSION + """
  AND EXISTS (SELECT 1 FROM (SELECT p.status, p.error_code, p.gate_issues FROM prep_job p
                             WHERE p.ai_model_version_id = mv.ai_model_version_id ORDER BY p.prep_job_id DESC LIMIT 1) last
              WHERE last.status = 'failed'
                AND (last.error_code IS DISTINCT FROM 'prep.needs_review'
                     OR last.gate_issues -> 'review' ->> 'decision' = 'rejected'))
  AND NOT EXISTS (SELECT 1 FROM serving_spec s WHERE s.ai_model_version_id = mv.ai_model_version_id
                  AND s.readiness_state <> 'blocked')
  AND NOT EXISTS (SELECT 1 FROM prep_job p WHERE p.ai_model_version_id = mv.ai_model_version_id AND p.status = 'succeeded')
  AND NOT EXISTS (SELECT 1 FROM model_serving s WHERE s.ai_model_version_id = mv.ai_model_version_id)
  AND NOT EXISTS (SELECT 1 FROM model_profile p WHERE p.ai_model_version_id = mv.ai_model_version_id)
""" + _NO_RECORDS

# 갈래 2(0277) — 검사는 성공했지만 엔진 판정(real)이 「다른 모델」 로 잠근 판: 마지막 검사 성공(대기 · 도는 중 아님) · 판정 ready 아님.
# 잠겼는지는 other_model_lock.locked_by_other_model 이 source_conflict 로 가른다(화면과 같은 규칙). 서빙 행은 꺼진 것(off · failed)만 허용한다.
# 성능 값(model_profile)은 막지 않는다: 엔진이 검사 성공 뒤 잠긴 판에도 스스로 쓰는 행이다(0277 3400 실물에서 확인 — 처음 판은 이 조건 때문에 409).
_LOCKED_CANDIDATE = """
SELECT mv.ai_model_version_id, s.source_conflict, mv.details #> '{_registry,overrides,outputs,value}'
FROM model_version mv JOIN serving_spec s ON s.ai_model_version_id = mv.ai_model_version_id
WHERE mv.ai_model_id = %(model)s
  AND (SELECT count(*) FROM model_version x WHERE x.ai_model_id = %(model)s) = 1
  AND s.provenance = 'real' AND s.readiness_state <> 'ready'
  AND (SELECT p.status FROM prep_job p WHERE p.ai_model_version_id = mv.ai_model_version_id
       ORDER BY p.prep_job_id DESC LIMIT 1) = 'succeeded'
""" + _NO_RECORDS
# 0254 관리자 삭제의 serving_on 과 같은 낱말(db_admin_delete._blockers). failed 는 막지 않는다
_SERVING_ON = ("waking", "on", "sleeping")


def tombstone_label(version_label: str, aas_instance_id: int) -> str:
    """대신한 옛 행의 판 이름. 행 번호를 붙여 유일 색인에서 다른 행과 겹치지 않는다."""
    return f"{version_label}~superseded-{aas_instance_id}"


def _locked_version(conn: psycopg.Connection, model_id: int) -> tuple | None:
    """다른 모델로 잠긴 판(갈래 2)이면 그 판 번호 한 칸 짜리 행, 아니면 None. 서빙이 켜져 있으면 409 serving_on."""
    row = conn.execute(_LOCKED_CANDIDATE, {"model": model_id}).fetchone()
    if row is None or not locked_by_other_model(row[1], row[2]):
        return None
    states = [r[0] for r in conn.execute("SELECT state FROM model_serving WHERE ai_model_version_id = %s", (row[0],))]
    if any(s in _SERVING_ON for s in states):
        raise RegistrationError(409, "registration.aas_already_registered",
                                "같은 AAS 의 같은 판이 이미 등록돼 있고 서빙이 켜져 있습니다. 서빙을 끈 뒤 다시 등록합니다",
                                reason="serving_on")
    return (row[0],)


def supersede_failed(conn: psycopg.Connection, *, actor_id: int, aas_identifier: str, version_label: str,
                     new_version_id: int) -> int | None:
    """같은 AAS 의 같은 판이 대신할 수 있는 실패 등록이면 그 자리를 비우고 옛 판 번호를 돌려준다. 아니면 None(바꾸는 것 없음)."""
    old = conn.execute(_LOCK_OLD, (aas_identifier, version_label)).fetchone()
    if old is None:
        return None
    instance_id, model_id = old
    row = conn.execute(_REPLACEABLE, {"model": model_id}).fetchone() or _locked_version(conn, model_id)
    if row is None:
        return None
    old_version_id = row[0]
    conn.execute("UPDATE aas_instance SET version_label = %s WHERE aas_instance_id = %s",
                 (tombstone_label(version_label, instance_id), instance_id))
    conn.execute("UPDATE ai_model SET deleted_at = now(), updated_by_app_user_id = %s WHERE ai_model_id = %s",
                 (actor_id, model_id))
    conn.execute(
        "UPDATE model_version SET details = COALESCE(details, '{}'::jsonb) || jsonb_build_object('_registry',"
        " COALESCE(details -> '_registry', '{}'::jsonb) || jsonb_build_object('superseded_by', %s::bigint))"
        " WHERE ai_model_version_id = %s",
        (new_version_id, old_version_id),
    )
    write_audit(conn, actor_id=actor_id, action="model.supersede", target_table="model_version",
                target_id=old_version_id,
                detail={"ai_model_id": model_id, "aas_instance_id": instance_id, "superseded_by": new_version_id})
    return old_version_id
