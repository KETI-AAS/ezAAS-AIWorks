# 학습 데이터셋 사슬 쓰기(0245) — 엔진 GET /ai-ready-datasets?ai_model_version_id= 가 찾는 legacy_dataset → dataset_build → ai_ready_dataset 한 줄을
# 한 트랜잭션에 쓰고 model_version.details._registry.training_dataset 에 번호를 남긴다. 새 표 · 새 칸 없음(엔진 schema.sql 칸만).
# 올리기가 쓴 storage_object 행을 그대로 가리킨다 — 새 객체 · 새 storage_object 행 없음. 열 판정은 training_dataset(순수).
# psycopg 는 db.py · db_read.py · db_contract.py · db_hub.py · db_catalog.py · db_overrides.py · db_dataset_card.py · db_dataset_file.py 와 이 파일에만.
# 메시지 · 로그에 접속 문자열도 값도 싣지 않는다.
import psycopg
from psycopg.types.json import Jsonb

from .db_overrides import _REG, _db_error
from .errors import RegistrationError

# 다른 _registry 값 · 다른 details 칸은 그대로 두고 training_dataset 한 칸만 덮는다. 두 번 불러도 같은 결과.
_WRITE_DETAILS = f"""
UPDATE model_version
SET details = jsonb_set(CASE WHEN jsonb_typeof(details) = 'object' THEN details ELSE '{{}}'::jsonb END, '{{_registry}}',
                        {_REG} || jsonb_build_object('training_dataset', %s::jsonb))
WHERE ai_model_version_id = %s
"""
# 잇기 실패 표시는 linked 를 덮지 않는다 — 거래는 끝났는데 답만 끊긴 경우에 사슬이 있는 판을 「실패」로 적지 않게(0247)
_MARK_FAILED = _WRITE_DETAILS + "  AND details -> '_registry' -> 'training_dataset' ->> 'state' IS DISTINCT FROM 'linked'"


def link_ready_dataset(
    db_url: str, *, version_id: int, storage_object_id: int, actor_id: int, name: str, version_label: str | None,
    record_count: int | None, column_count: int, source_uri: str,
) -> dict:
    """그 판의 학습 데이터셋 사슬을 만든다. 돌려주는 값은 details 에 적은 칸과 같다:
    {state: linked, legacy_dataset_id, dataset_build_id, ai_ready_dataset_id, storage_object_id}. 하나라도 실패하면 아무 행도 남지 않는다."""
    try:
        with psycopg.connect(db_url, connect_timeout=5) as conn:
            legacy_id = conn.execute(
                "INSERT INTO legacy_dataset (app_user_id, storage_object_id, name, source_uri, record_count, column_count, status, created_at)"
                " VALUES (%s,%s,%s,%s,%s,%s,'ready', now()) RETURNING legacy_dataset_id",
                (actor_id, storage_object_id, name, source_uri, record_count, column_count)).fetchone()[0]
            build_id = conn.execute(
                "INSERT INTO dataset_build (legacy_dataset_id, ai_model_version_id, current_step, created_at, updated_at, completed_at)"
                " VALUES (%s,%s,'completed', now(), now(), now()) RETURNING dataset_build_id",
                (legacy_id, version_id)).fetchone()[0]
            ready_id = conn.execute(
                "INSERT INTO ai_ready_dataset (dataset_build_id, storage_object_id, name, format, version, record_count, column_count)"
                " VALUES (%s,%s,%s,'csv',%s,%s,%s) RETURNING ai_ready_dataset_id",
                (build_id, storage_object_id, name, version_label, record_count, column_count)).fetchone()[0]
            entry = {"state": "linked", "legacy_dataset_id": legacy_id, "dataset_build_id": build_id,
                     "ai_ready_dataset_id": ready_id, "storage_object_id": storage_object_id}
            if conn.execute(_WRITE_DETAILS, (Jsonb(entry), version_id)).rowcount != 1:
                raise RegistrationError(404, "registration.not_found", "등록된 모델 판이 없다")  # 거래가 되돌려진다
            return entry
    except psycopg.Error as exc:
        raise _db_error(exc, "학습 데이터셋 사슬 쓰기") from None


def mark_link_failed(db_url: str, version_id: int) -> None:
    """사슬 쓰기가 실패한 판의 training_dataset 칸에 {state: link_failed} 를 남긴다(0247). 다른 칸은 그대로."""
    try:
        with psycopg.connect(db_url, connect_timeout=5) as conn:
            conn.execute(_MARK_FAILED, (Jsonb({"state": "link_failed"}), version_id))
    except psycopg.Error as exc:
        raise _db_error(exc, "학습 데이터셋 잇기 실패 표시") from None
