# 학습 데이터셋 사슬 쓰기(0245) — 엔진 GET /ai-ready-datasets?ai_model_version_id= 가 찾는 legacy_dataset → dataset_build → ai_ready_dataset 한 줄을
# 한 트랜잭션에 쓰고 model_version.details._registry.training_dataset 에 번호를 남긴다. 새 표 · 새 칸 없음(엔진 schema.sql 칸만).
# 올리기가 쓴 storage_object 행을 그대로 가리킨다 — 새 객체 · 새 storage_object 행 없음. 열 판정은 training_dataset(순수).
# 학습 결과 판은 그 학습이 쓴 데이터셋을 이어받는다(0278 · inherit_from_train_run) — 열 판정 없이(그 데이터로 이미 학습했다).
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


# 학습 결과 판의 이어받기(0278). 그 학습이 쓴 데이터는 train_run.ai_ready_dataset_id 다(Registry 는 db_catalog 에서 이미 train_run 을 읽는다).
# 거르는 셋은 엔진 training/repository.py 의 _UNUSABLE(지움 · 파일 정리 · 해시 없음)과 같다 — 엔진이 거절할 것을 linked 로 적지 않는다.
_RUN_DATASET = """
SELECT b.legacy_dataset_id, a.ai_ready_dataset_id, a.storage_object_id, a.name, a.format, a.version, a.record_count, a.column_count,
       bv.details -> '_registry' ->> 'dataset_title' AS dataset_title
FROM train_run r
JOIN ai_ready_dataset a ON a.ai_ready_dataset_id = r.ai_ready_dataset_id
JOIN dataset_build b ON b.dataset_build_id = a.dataset_build_id
LEFT JOIN model_version bv ON bv.ai_model_version_id = b.ai_model_version_id
JOIN storage_object so ON so.storage_object_id = a.storage_object_id
WHERE r.train_run_id = %s AND a.deleted_at IS NULL AND so.purged_at IS NULL AND so.content_hash IS NOT NULL
"""
# 데이터셋 제목(0296) 한 칸만 덮는다 — 학습 결과 판이 그 학습이 쓴 데이터셋의 등록 제목을 잇게(train.2 이후는 앞 결과 판에서).
_WRITE_TITLE = f"""
UPDATE model_version
SET details = jsonb_set(CASE WHEN jsonb_typeof(details) = 'object' THEN details ELSE '{{}}'::jsonb END, '{{_registry}}',
                        {_REG} || jsonb_build_object('dataset_title', %s::text))
WHERE ai_model_version_id = %s
"""
_OWN_CHAIN = """
SELECT b.legacy_dataset_id, b.dataset_build_id, a.ai_ready_dataset_id, a.storage_object_id
FROM dataset_build b JOIN ai_ready_dataset a ON a.dataset_build_id = b.dataset_build_id
WHERE b.ai_model_version_id = %s ORDER BY a.ai_ready_dataset_id DESC LIMIT 1
"""


def _linked(legacy_id: int, build_id: int, ready_id: int, storage_object_id: int) -> dict:
    return {"state": "linked", "legacy_dataset_id": legacy_id, "dataset_build_id": build_id,
            "ai_ready_dataset_id": ready_id, "storage_object_id": storage_object_id}


def inherit_from_train_run(db_url: str, train_run_id: int, version_id: int) -> dict:
    """학습이 만든 판에 그 학습이 쓴 데이터셋을 잇는다. 엔진은 dataset_build.ai_model_version_id 가 고른 판인 데이터셋만 받으므로
    새 판의 dataset_build · ai_ready_dataset 한 줄씩을 만든다. 원본 legacy_dataset · storage_object 는 그대로 가리킨다(새 파일 없음).
    그 학습이 쓴 사슬의 빌드 판에 등록 제목(details._registry.dataset_title · 0296)이 있으면 새 판에도 같은 거래에서 적는다.
    그 판에 사슬이 이미 있으면 쓰지 않고 그것을 돌려준다. 돌려주는 꼴은 link_ready_dataset 과 같다."""
    try:
        with psycopg.connect(db_url, connect_timeout=5) as conn:
            # 판 행을 잠가 같은 학습을 동시에 두 번 등록해도 사슬이 하나만 생기게 한다
            if conn.execute("SELECT 1 FROM model_version WHERE ai_model_version_id = %s FOR UPDATE",
                            (version_id,)).fetchone() is None:
                raise RegistrationError(404, "registration.not_found", "등록된 모델 판이 없다")
            own = conn.execute(_OWN_CHAIN, (version_id,)).fetchone()
            if own is not None:
                return _linked(*own)
            used = conn.execute(_RUN_DATASET, (train_run_id,)).fetchone()
            if used is None:
                raise RegistrationError(409, "registration.train_dataset_unavailable", "이 학습이 쓴 데이터셋을 이어받을 수 없다")
            legacy_id, used_ready_id, object_id, name, data_format, version_label, record_count, column_count, title = used
            build_id = conn.execute(
                "INSERT INTO dataset_build (legacy_dataset_id, ai_model_version_id, current_step, created_at, updated_at, completed_at)"
                " VALUES (%s,%s,'completed', now(), now(), now()) RETURNING dataset_build_id",
                (legacy_id, version_id)).fetchone()[0]
            ready_id = conn.execute(
                "INSERT INTO ai_ready_dataset (dataset_build_id, storage_object_id, name, format, version, record_count, column_count)"
                " VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING ai_ready_dataset_id",
                (build_id, object_id, name, data_format, version_label, record_count, column_count)).fetchone()[0]
            entry = _linked(legacy_id, build_id, ready_id, object_id)
            source = {"train_run_id": train_run_id, "ai_ready_dataset_id": used_ready_id}
            conn.execute(_WRITE_DETAILS, (Jsonb(entry | {"inherited_from": source}), version_id))
            if isinstance(title, str) and title.strip():  # 빌드 판에 등록 제목이 있을 때만(옛 판 · 제목 없는 등록은 그대로)
                conn.execute(_WRITE_TITLE, (title.strip(), version_id))
            return entry
    except psycopg.Error as exc:
        raise _db_error(exc, "학습 데이터셋 이어받기") from None


def mark_link_failed(db_url: str, version_id: int) -> None:
    """사슬 쓰기가 실패한 판의 training_dataset 칸에 {state: link_failed} 를 남긴다(0247). 다른 칸은 그대로."""
    try:
        with psycopg.connect(db_url, connect_timeout=5) as conn:
            conn.execute(_MARK_FAILED, (Jsonb({"state": "link_failed"}), version_id))
    except psycopg.Error as exc:
        raise _db_error(exc, "학습 데이터셋 잇기 실패 표시") from None
