# 업로드 검사가 실패한 등록을 같은 AAS 다시 등록이 대신한다(registry 0262) — 일회용 PG 에서 엔진 schema.sql 그대로.
# 못 보는 것: 두 다시 등록이 동시에 들어올 때의 잠금(한 연결씩만 돈다) · 화면 글.
import psycopg
import pytest
from psycopg.types.json import Jsonb

from app import db_admin_delete, db_catalog
from app.db import register_rows
from app.db_read import find_by_aas, get_registration, list_registrations
from app.db_supersede import tombstone_label
from app.errors import RegistrationError
from tests.integration.test_db import AAS_JSON, COLUMNS, _dataset, _ref

pytestmark = pytest.mark.pg
AAS = "urn:test:aas:retry"


def _register(db_url: str, actor_id: int, *, bundle_char="a", supersede_failed=True, dataset=None):
    return register_rows(
        db_url, actor_id=actor_id, bundle=_ref(f"m/{bundle_char}.zip", "b.zip", bundle_char),
        aasx=_ref("m/m.aasx", "m.aasx", "b"), name="모델", task_type="regression",
        product_aas_identifier="urn:test:model:1", columns=COLUMNS, aas_identifier=AAS,
        aas_version_label="1.0", aas_json=AAS_JSON, supersede_failed=supersede_failed, dataset=dataset,
    )


def _prep(conn: psycopg.Connection, version_id: int, actor_id: int, status: str) -> None:
    """엔진 제약을 맞춘 업로드 검사 한 줄. status: queued · failed · succeeded · review_pending · review_approved · review_rejected
    (확인 필요 셋은 error_code prep.needs_review 인 failed 잡 · 결정은 gate_issues.review)."""
    review = status.removeprefix("review_") if status.startswith("review_") else None
    state = "failed" if review else status
    done = state != "queued"
    issues = None if review in (None, "pending") else Jsonb({"review": {"decision": review}})
    error = "prep.needs_review" if review else ("prep.output_mismatch" if state == "failed" else None)
    conn.execute(
        "INSERT INTO prep_job (ai_model_version_id, status, claimed_at, finished_at, error_code, scan_verdict,"
        " target_file_hash, gate_issues, trace_id, global_trace_id, created_by_app_user_id)"
        " VALUES (%s,%s,%s,%s,%s,%s,%s,%s,'t','g',%s)",
        (version_id, state, "now" if done else None, "now" if done else None, error,
         "clean" if state == "succeeded" else None, "f" * 64 if state == "succeeded" else None, issues, actor_id),
    )


def _label(conn: psycopg.Connection, instance_id: int) -> str:
    return conn.execute("SELECT version_label FROM aas_instance WHERE aas_instance_id=%s", (instance_id,)).fetchone()[0]


def test_검사_실패_기록_없는_판은_다시_등록이_대신하고_옛_판은_숨되_지우지_않는다(db_url, conn, actor_id):
    old = _register(db_url, actor_id)
    _prep(conn, old.ai_model_version_id, actor_id, "failed")
    _prep(conn, old.ai_model_version_id, actor_id, "failed")  # 다시 시도도 실패
    new = _register(db_url, actor_id, bundle_char="c")
    assert new.superseded_version_id == old.ai_model_version_id
    assert _label(conn, old.aas_instance_id) == tombstone_label("1.0", old.aas_instance_id)
    assert _label(conn, new.aas_instance_id) == "1.0"
    deleted, by = conn.execute(
        "SELECT m.deleted_at IS NOT NULL, v.details -> '_registry' ->> 'superseded_by' FROM ai_model m"
        " JOIN model_version v ON v.ai_model_id = m.ai_model_id WHERE v.ai_model_version_id=%s",
        (old.ai_model_version_id,)).fetchone()
    assert (deleted, by) == (True, str(new.ai_model_version_id))
    assert conn.execute("SELECT count(*) FROM prep_job WHERE ai_model_version_id=%s",
                        (old.ai_model_version_id,)).fetchone()[0] == 2  # 검사 기록은 그대로
    audit = conn.execute("SELECT target_id, detail ->> 'superseded_by' FROM audit_log WHERE action='model.supersede'"
                         " ORDER BY audit_log_id DESC LIMIT 1").fetchone()
    assert audit == (old.ai_model_version_id, str(new.ai_model_version_id))
    # 목록 · 한 건 · 이어하기 찾기는 새 판만 본다
    assert [r["ai_model_version_id"] for r in list_registrations(db_url, 10)] == [new.ai_model_version_id]
    assert get_registration(db_url, old.ai_model_version_id) is None
    assert find_by_aas(db_url, AAS, "1.0")["ai_model_version_id"] == new.ai_model_version_id


def test_확인_필요를_관리자가_거절한_판도_대신한다(db_url, conn, actor_id):
    old = _register(db_url, actor_id)
    _prep(conn, old.ai_model_version_id, actor_id, "review_rejected")
    assert _register(db_url, actor_id, bundle_char="c").superseded_version_id == old.ai_model_version_id


@pytest.mark.parametrize("last", ["succeeded", "queued", None, "review_pending", "review_approved"])
def test_검사_성공_검사_중_검사_없음_확인_대기_승인은_지금처럼_409(db_url, conn, actor_id, last):
    old = _register(db_url, actor_id)
    if last is not None:
        _prep(conn, old.ai_model_version_id, actor_id, "failed")
        _prep(conn, old.ai_model_version_id, actor_id, last)
    with pytest.raises(RegistrationError) as err:
        _register(db_url, actor_id, bundle_char="c")
    assert (err.value.status, err.value.code) == (409, "registration.aas_already_registered")
    assert _label(conn, old.aas_instance_id) == "1.0"
    assert conn.execute("SELECT count(*) FROM ai_model WHERE deleted_at IS NULL").fetchone()[0] == 1


def test_추론_기록이_붙은_실패_판은_409_이고_거래가_되돌아_아무것도_바뀌지_않는다(db_url, conn, actor_id):
    old = _register(db_url, actor_id, dataset=_dataset())
    _prep(conn, old.ai_model_version_id, actor_id, "failed")
    env_id = conn.execute("INSERT INTO env_profile (framework, framework_version, python_version)"
                          " VALUES ('catboost','1','3.12') RETURNING env_profile_id").fetchone()[0]
    try:
        conn.execute(
            "INSERT INTO inference_job (aas_composition_id, ai_model_version_id, env_profile_id, input_kind,"
            " aid_version_id, input_hash, serving_manifest_hash, trace_id, global_trace_id, created_by_app_user_id)"
            " VALUES (%s,%s,%s,'uploaded_file',%s,%s,%s,'t','g',%s)",
            (old.aas_composition_id, old.ai_model_version_id, env_id, old.aid_version_id, "0" * 64, "0" * 64, actor_id))
        before = conn.execute("SELECT count(*) FROM model_version").fetchone()[0]
        audits = conn.execute("SELECT count(*) FROM audit_log WHERE action='model.supersede'").fetchone()[0]  # 표는 시험마다 비우지 않는다
        with pytest.raises(RegistrationError) as err:
            _register(db_url, actor_id, bundle_char="c", dataset=_dataset())
        assert err.value.status == 409
        assert _label(conn, old.aas_instance_id) == "1.0"
        assert conn.execute("SELECT count(*) FROM model_version").fetchone()[0] == before
        assert conn.execute("SELECT count(*) FROM audit_log WHERE action='model.supersede'").fetchone()[0] == audits
    finally:
        conn.execute("DELETE FROM inference_job")
        conn.execute("DELETE FROM env_profile WHERE env_profile_id=%s", (env_id,))


def test_대신하기를_켜지_않은_등록_길은_실패_판이라도_409(db_url, conn, actor_id):
    old = _register(db_url, actor_id)
    _prep(conn, old.ai_model_version_id, actor_id, "failed")
    with pytest.raises(RegistrationError) as err:
        _register(db_url, actor_id, bundle_char="c", supersede_failed=False)  # 학습 등록 길(이어하기)
    assert err.value.status == 409
    assert _label(conn, old.aas_instance_id) == "1.0"


# ── 다른 모델로 잠긴 판(registry 0277) ──
# 엔진 판정(real)의 출력 이름이 모델이 낸 키와 하나도 안 맞아 화면이 「올바른 파일로 다시 등록」 만 권하는 판. 검사 잡은 succeeded 다.
LOCKED = {"output_names": {"declared": ["target_value"], "answer_keys": ["machine_failure"], "absent": ["target_value"]}}


def _spec(conn: psycopg.Connection, version_id: int, conflicts, *, state="risk", provenance="real") -> None:
    conn.execute(
        "INSERT INTO serving_spec (ai_model_version_id, modality, readiness_state, source_conflict, provenance)"
        " VALUES (%s,'tabular',%s,%s,%s)", (version_id, state, Jsonb(conflicts), provenance))


def _locked(db_url, conn, actor_id, conflicts=LOCKED, *, profile=True, **spec):
    """엔진이 실제로 남기는 꼴: 검사 성공 · 서빙 명세 · 성능 값 한 줄(model_profile — 3400 실물에서 잠긴 판에도 있었다)."""
    old = _register(db_url, actor_id)
    _prep(conn, old.ai_model_version_id, actor_id, "succeeded")
    _spec(conn, old.ai_model_version_id, conflicts, **spec)
    if profile:
        conn.execute("INSERT INTO model_profile (ai_model_version_id, online_fixed_ms) VALUES (%s, 1.5)", (old.ai_model_version_id,))
    return old


def _refuse(db_url, actor_id, old, conn) -> RegistrationError:
    with pytest.raises(RegistrationError) as err:
        _register(db_url, actor_id, bundle_char="c")
    assert (err.value.status, err.value.code) == (409, "registration.aas_already_registered")
    assert _label(conn, old.aas_instance_id) == "1.0"  # 거래가 되돌아 아무것도 안 바뀜
    assert conn.execute("SELECT count(*) FROM ai_model WHERE deleted_at IS NULL").fetchone()[0] == 1
    return err.value


def test_다른_모델로_잠긴_판은_다시_등록이_대신하고_같은_흔적을_남긴다(db_url, conn, actor_id):
    old = _locked(db_url, conn, actor_id)
    conn.execute("INSERT INTO model_serving (ai_model_version_id) VALUES (%s)", (old.ai_model_version_id,))  # 꺼진 서빙 행
    new = _register(db_url, actor_id, bundle_char="c")
    assert new.superseded_version_id == old.ai_model_version_id
    assert _label(conn, old.aas_instance_id) == tombstone_label("1.0", old.aas_instance_id)
    assert _label(conn, new.aas_instance_id) == "1.0"
    deleted, by = conn.execute(
        "SELECT m.deleted_at IS NOT NULL, v.details -> '_registry' ->> 'superseded_by' FROM ai_model m"
        " JOIN model_version v ON v.ai_model_id = m.ai_model_id WHERE v.ai_model_version_id=%s",
        (old.ai_model_version_id,)).fetchone()
    assert (deleted, by) == (True, str(new.ai_model_version_id))
    for table in ("prep_job", "serving_spec", "model_serving", "model_profile"):  # 옛 행은 지우지 않는다
        assert conn.execute(f"SELECT count(*) FROM {table} WHERE ai_model_version_id=%s",
                            (old.ai_model_version_id,)).fetchone()[0] == 1
    audit = conn.execute("SELECT target_id, detail ->> 'superseded_by' FROM audit_log WHERE action='model.supersede'"
                         " ORDER BY audit_log_id DESC LIMIT 1").fetchone()
    assert audit == (old.ai_model_version_id, str(new.ai_model_version_id))
    assert [r["ai_model_version_id"] for r in list_registrations(db_url, 10)] == [new.ai_model_version_id]
    assert find_by_aas(db_url, AAS, "1.0")["ai_model_version_id"] == new.ai_model_version_id


def test_확장자가_다른_잠김도_대신한다(db_url, conn, actor_id):
    old = _locked(db_url, conn, actor_id, {"file_extension": {"aas": ".cbm", "file": ".pkl", "chosen": "file"}})
    assert _register(db_url, actor_id, bundle_char="c").superseded_version_id == old.ai_model_version_id


@pytest.mark.parametrize("name, conflicts", [
    ("도구 이름만 다름", {"ai_framework": {"aas": "scikit-learn 1.7", "file": "catboost", "chosen": "file"}}),
    ("출력 이름 하나는 맞음", {"output_names": {"declared": ["a", "b"], "answer_keys": ["b"], "absent": ["a"]}}),
    ("어긋남 없음", {}),
])
def test_잠기지_않은_정상_판은_검사가_성공했어도_지금처럼_409(db_url, conn, actor_id, name, conflicts):
    old = _locked(db_url, conn, actor_id, conflicts, state="degraded")
    _refuse(db_url, actor_id, old, conn)


def test_판정이_real_이_아니면_409(db_url, conn, actor_id):  # simulated 는 실제 표시 DB 가 거절하므로 unknown 으로
    old = _locked(db_url, conn, actor_id, provenance="unknown")
    _refuse(db_url, actor_id, old, conn)


def test_다시_준비가_대기_중이면_409(db_url, conn, actor_id):
    old = _locked(db_url, conn, actor_id)
    _prep(conn, old.ai_model_version_id, actor_id, "queued")  # 고쳐 저장한 뒤 다시 준비가 도는 중
    _refuse(db_url, actor_id, old, conn)


def test_사람이_출력_이름을_고쳐_저장한_판은_잠김이_아니라_409(db_url, conn, actor_id):
    old = _locked(db_url, conn, actor_id)
    conn.execute(
        "UPDATE model_version SET details = COALESCE(details,'{}'::jsonb) || %s WHERE ai_model_version_id=%s",
        (Jsonb({"_registry": {"overrides": {"outputs": {"value": [{"name": "target_value", "meaning": ""}], "source": "user"}}}}),
         old.ai_model_version_id))
    _refuse(db_url, actor_id, old, conn)


def test_성능_값이_없는_잠긴_판도_대신한다(db_url, conn, actor_id):  # 보조 사례 — 기본 사례(_locked)는 엔진이 쓴 성능 값 한 줄이 있다
    old = _locked(db_url, conn, actor_id, profile=False)
    assert _register(db_url, actor_id, bundle_char="c").superseded_version_id == old.ai_model_version_id


def test_성능_값이_붙은_검사_실패_판은_지금처럼_409(db_url, conn, actor_id):  # 0262 갈래는 그대로
    old = _register(db_url, actor_id)
    _prep(conn, old.ai_model_version_id, actor_id, "failed")
    conn.execute("INSERT INTO model_profile (ai_model_version_id, online_fixed_ms) VALUES (%s, 1.5)", (old.ai_model_version_id,))
    _refuse(db_url, actor_id, old, conn)


@pytest.mark.parametrize("state", ["waking", "on", "sleeping"])
def test_서빙이_켜진_잠긴_판은_409_이고_서빙을_끄라고_알린다(db_url, conn, actor_id, state):
    old = _locked(db_url, conn, actor_id)
    conn.execute("INSERT INTO model_serving (ai_model_version_id, desired_state, state, endpoint) VALUES (%s,'on',%s,'http://x')",
                 (old.ai_model_version_id, state))
    err = _refuse(db_url, actor_id, old, conn)
    assert err.reason == "serving_on" and "서빙을 끈 뒤" in err.message


def test_서빙이_failed_로_멈춘_잠긴_판은_대신한다(db_url, conn, actor_id):
    old = _locked(db_url, conn, actor_id)
    conn.execute("INSERT INTO model_serving (ai_model_version_id, state, error_code) VALUES (%s,'failed','e')", (old.ai_model_version_id,))
    assert _register(db_url, actor_id, bundle_char="c").superseded_version_id == old.ai_model_version_id


def test_잠긴_판_추론_기록이_붙으면_409(db_url, conn, actor_id):
    old = _register(db_url, actor_id, dataset=_dataset())
    _prep(conn, old.ai_model_version_id, actor_id, "succeeded")
    _spec(conn, old.ai_model_version_id, LOCKED)
    env_id = conn.execute("INSERT INTO env_profile (framework, framework_version, python_version)"
                          " VALUES ('catboost','1','3.12') RETURNING env_profile_id").fetchone()[0]
    try:
        conn.execute(
            "INSERT INTO inference_job (aas_composition_id, ai_model_version_id, env_profile_id, input_kind,"
            " aid_version_id, input_hash, serving_manifest_hash, trace_id, global_trace_id, created_by_app_user_id)"
            " VALUES (%s,%s,%s,'uploaded_file',%s,%s,%s,'t','g',%s)",
            (old.aas_composition_id, old.ai_model_version_id, env_id, old.aid_version_id, "0" * 64, "0" * 64, actor_id))
        with pytest.raises(RegistrationError) as err:
            _register(db_url, actor_id, bundle_char="c", dataset=_dataset())
        assert err.value.status == 409
        assert _label(conn, old.aas_instance_id) == "1.0"
    finally:
        conn.execute("DELETE FROM inference_job")
        conn.execute("DELETE FROM env_profile WHERE env_profile_id=%s", (env_id,))


def test_대신하기를_켜지_않은_길은_잠긴_판도_409(db_url, conn, actor_id):
    old = _locked(db_url, conn, actor_id)
    with pytest.raises(RegistrationError) as err:
        _register(db_url, actor_id, bundle_char="c", supersede_failed=False)
    assert err.value.status == 409
    assert _label(conn, old.aas_instance_id) == "1.0"


# ── 대신된 판 읽기(0289) — 화면이 옛 판 주소를 열면 새 판으로 안내한다. 못 보는 것: 화면 글 · 동시 접속 ──
def _two(db_url, conn, actor_id, old_char="a", new_char="c"):
    """옛 판(검사 실패)을 새 등록이 대신한 한 쌍을 만든다."""
    old = _register(db_url, actor_id, bundle_char=old_char)
    _prep(conn, old.ai_model_version_id, actor_id, "failed")
    new = _register(db_url, actor_id, bundle_char=new_char)
    assert new.superseded_version_id == old.ai_model_version_id
    return old.ai_model_version_id, new.ai_model_version_id


def test_대신된_판은_새_판_번호를_주고_새_판_없는_번호는_안내할_것이_없다(db_url, conn, actor_id):
    old, new = _two(db_url, conn, actor_id)
    assert db_catalog.get_superseded_by(db_url, old) == new
    assert db_catalog.get_superseded_by(db_url, new) is None  # 살아 있는 판
    assert db_catalog.get_superseded_by(db_url, new + 1000) is None  # 없는 번호


def test_새_판이_또_대신되면_끝까지_따라가고_걸음_상한을_넘으면_안내하지_않는다(db_url, conn, actor_id, monkeypatch):
    a, b = _two(db_url, conn, actor_id)
    _prep(conn, b, actor_id, "failed")
    c = _register(db_url, actor_id, bundle_char="e").ai_model_version_id
    assert (db_catalog.get_superseded_by(db_url, a), db_catalog.get_superseded_by(db_url, b), db_catalog.get_superseded_by(db_url, c)) == (c, c, None)
    monkeypatch.setattr(db_catalog, "SUPERSEDED_MAX_HOPS", 1)
    assert (db_catalog.get_superseded_by(db_url, a), db_catalog.get_superseded_by(db_url, b)) == (None, c)  # a 는 두 걸음이 필요하다


def test_판이_이어지지_않거나_고리면_안내하지_않는다(db_url, conn, actor_id):
    a, b = _two(db_url, conn, actor_id)
    conn.execute("UPDATE model_version SET details = details #- '{_registry,superseded_by}' WHERE ai_model_version_id = %s", (a,))
    assert db_catalog.get_superseded_by(db_url, a) is None  # 숨겨졌지만 새 판 번호가 없다(다른 까닭으로 숨김)
    conn.execute("UPDATE model_version SET details = jsonb_set(details, '{_registry,superseded_by}', to_jsonb(%s::bigint)) WHERE ai_model_version_id = %s", (a, a))
    assert db_catalog.get_superseded_by(db_url, a) is None  # 자기를 가리킴
    conn.execute("UPDATE ai_model SET deleted_at = now() WHERE ai_model_id = (SELECT ai_model_id FROM model_version WHERE ai_model_version_id = %s)", (b,))
    conn.execute("UPDATE model_version SET details = jsonb_set(details, '{_registry,superseded_by}', to_jsonb(%s::bigint)) WHERE ai_model_version_id = %s", (b, a))
    conn.execute("UPDATE model_version SET details = jsonb_set(COALESCE(details, '{}'::jsonb), '{_registry}', jsonb_build_object('superseded_by', %s::bigint)) WHERE ai_model_version_id = %s", (a, b))
    assert db_catalog.get_superseded_by(db_url, a) is None  # a → b → a


def test_관리자가_지운_판은_행이_없어_안내하지_않는다(db_url, conn, actor_id, tmp_path):
    old, new = _two(db_url, conn, actor_id)
    conn.execute("UPDATE app_user SET role = 'Admin' WHERE app_user_id = %s", (actor_id,))
    try:
        plan = db_admin_delete.delete_plan(db_url, new, actor_id)
        db_admin_delete.delete_pair(db_url, new, plan["fingerprint"], actor_id, str(tmp_path))
    finally:
        conn.execute("UPDATE app_user SET role = 'User' WHERE app_user_id = %s", (actor_id,))
    assert db_catalog.get_superseded_by(db_url, new) is None
    assert db_catalog.get_superseded_by(db_url, old) is None  # 새 판이 지워졌다 — 옛 주소는 그냥 없는 판이다


def test_대신된_판은_엔진이_읽는_다른_읽기_길에_영향이_없다(db_url, conn, actor_id):
    old, new = _two(db_url, conn, actor_id)
    assert db_catalog.get_model(db_url, old) is None  # 기존 상세 읽기는 그대로 404 길(deleted_at IS NULL 만 본다)
    assert db_catalog.get_model(db_url, new)["model"]["latest_version_id"] == new
