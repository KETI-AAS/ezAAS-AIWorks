# 학습 데이터셋 파일(0221) 쓰기 · 읽기 SQL. storage_object 한 행이 파일 하나 — 이름 · 자리(버킷 + 열쇠) · 지문 · 꼴(object_type) · 크기.
# psycopg 는 db.py · db_read.py · db_contract.py · db_hub.py · db_catalog.py · db_overrides.py · db_dataset_card.py · db_training_dataset.py 와 이 파일에만. 메시지 · 로그에 접속 문자열도 값도 싣지 않는다.
# 새 표 · 새 칸 없음 — 엔진 schema.sql 에 있는 칸만 쓴다.
import logging
from typing import Any

import psycopg

from .db import ObjectRef
from .db_catalog import _connect, _guard  # 읽기 전용 연결(시간 초과 한 번 다시 붙음) · DB 오류 → RegistrationError
from .errors import RegistrationError

log = logging.getLogger("model-registry")
_READ_ONLY = "-c default_transaction_read_only=on"


def _db_error(exc: psycopg.Error, what: str) -> RegistrationError:
    if isinstance(exc, psycopg.OperationalError):
        log.error("%s DB 연결 실패: %s", what, type(exc).__name__)
        return RegistrationError(503, "registration.db_unavailable", "DB 에 닿지 못했다", retryable=True)
    log.error("%s DB 오류: %s", what, type(exc).__name__)
    return RegistrationError(500, "registration.db_error", "DB 쓰기에 실패했다")


def upsert_dataset_object(db_url: str, ref: ObjectRef, object_type: str, actor_id: int) -> dict[str, Any]:
    """파일 한 개의 storage_object 행을 쓴다. (버킷, 열쇠)가 이미 있으면 그 행을 그대로 돌려준다(처음 이름 · 처음 꼴).
    비워진(purged) 행이면 되살린다(db._upsert_object 와 같다). 돌려주는 값: storage_object_id · file_name · object_type · size_bytes."""
    try:
        with psycopg.connect(db_url, connect_timeout=5) as conn:
            row = conn.execute(
                "INSERT INTO storage_object (bucket_name, object_key, file_name, object_type, size_bytes, content_hash,"
                " content_type, created_by_app_user_id, created_at)"
                " VALUES (%s,%s,%s,%s,%s,%s,%s,%s, now())"
                " ON CONFLICT (bucket_name, object_key) DO NOTHING"
                " RETURNING storage_object_id, file_name, object_type, size_bytes",
                (ref.bucket, ref.key, ref.file_name, object_type, ref.size_bytes, ref.content_hash, ref.content_type, actor_id),
            ).fetchone()
            if row is None:
                row = conn.execute(
                    "SELECT storage_object_id, file_name, object_type, size_bytes FROM storage_object"
                    " WHERE bucket_name=%s AND object_key=%s", (ref.bucket, ref.key)).fetchone()
                conn.execute(
                    "UPDATE storage_object SET purged_at=NULL, purged_by_app_user_id=NULL"
                    " WHERE storage_object_id=%s AND purged_at IS NOT NULL", (row[0],))
            return {"storage_object_id": row[0], "file_name": row[1], "object_type": row[2], "size_bytes": row[3]}
    except psycopg.Error as exc:
        raise _db_error(exc, "데이터셋 파일 행 쓰기") from None


def find_dataset_object(db_url: str, bucket: str, key: str) -> int | None:
    """(버킷, 열쇠)의 storage_object 행 번호. 없거나 비워진(purged) 행이면 None — 등록이 파일을 올렸는지 보는 데 쓴다."""
    try:
        with psycopg.connect(db_url, connect_timeout=5, options=_READ_ONLY) as conn:
            row = conn.execute(
                "SELECT storage_object_id FROM storage_object WHERE bucket_name=%s AND object_key=%s AND purged_at IS NULL",
                (bucket, key)).fetchone()
            return row[0] if row else None
    except psycopg.Error as exc:
        raise _db_error(exc, "데이터셋 파일 행 읽기") from None


# 내려받기 대상(0221): 그 판 · 그 판이 속한 모델의 첫 판 details(공개 범위가 거기 있다) · 대상 storage_object.
# 지운 모델의 판은 없는 것으로 본다(목록 · 상세와 같다). 데이터셋은 판이 등록 때 묶은 dataset_version(details._registry.dataset_version_id)의 파일 —
# 글로 견줘 jsonb 값이 숫자가 아닌 행이 있어도 깨지지 않는다(db_catalog._REGISTRATIONS_OF_DATASET 과 같은 꼴).
_TARGET = """
SELECT (SELECT f.details FROM model_version f WHERE f.ai_model_id = mv.ai_model_id ORDER BY f.ai_model_version_id LIMIT 1) AS first_details,
       o.storage_object_id, o.bucket_name, o.object_key, o.file_name, o.content_type, o.content_hash, o.size_bytes
FROM model_version mv
JOIN ai_model m ON m.ai_model_id = mv.ai_model_id AND m.deleted_at IS NULL
{join}
WHERE mv.ai_model_version_id = %s
"""
_TARGET_JOIN = {
    "model": "LEFT JOIN storage_object o ON o.storage_object_id = mv.storage_object_id",
    "dataset": "LEFT JOIN dataset_version dv ON dv.aid_version_id::text = mv.details -> '_registry' ->> 'dataset_version_id'"
               " LEFT JOIN storage_object o ON o.storage_object_id = dv.storage_object_id",
}


# 주석 파일(0258): 판이 묶은 데이터셋 판의 labeled._registry.annotation(등록이 적은 이름 · 꼴 · 크기 · sha256). 파일은 모델 저장소 sha256/<해시>.
_ANNOTATION = """
SELECT (SELECT f.details FROM model_version f WHERE f.ai_model_id = mv.ai_model_id ORDER BY f.ai_model_version_id LIMIT 1) AS first_details,
       dv.labeled -> '_registry' -> 'annotation' AS annotation
FROM model_version mv
JOIN ai_model m ON m.ai_model_id = mv.ai_model_id AND m.deleted_at IS NULL
LEFT JOIN dataset_version dv ON dv.aid_version_id::text = mv.details -> '_registry' ->> 'dataset_version_id'
WHERE mv.ai_model_version_id = %s
"""


def read_annotation_target(db_url: str, version_id: int) -> dict[str, Any] | None:
    """주석 파일 내려받기 자리. 판이 없으면 None. 있으면 {first_details, annotation} — annotation 은 알림 칸 그대로(없으면 None)."""

    def _read():
        with _connect(db_url) as conn:
            row = conn.execute(_ANNOTATION, (version_id,)).fetchone()
            return None if row is None else {"first_details": row["first_details"], "annotation": row["annotation"]}

    return _guard(_read)


def read_download_target(db_url: str, version_id: int, kind: str) -> dict[str, Any] | None:
    """내려받을 파일의 자리. 판이 없으면 None. 있으면 {first_details, object} — 파일이 없으면 object 는 None,
    있으면 {storage_object_id, bucket_name, object_key, file_name, content_type, content_hash, size_bytes}. kind 는 model | dataset."""
    if kind == "annotation":
        return read_annotation_target(db_url, version_id)

    def _read():
        with _connect(db_url) as conn:
            row = conn.execute(_TARGET.format(join=_TARGET_JOIN[kind]), (version_id,)).fetchone()
            if row is None:
                return None
            obj = {k: row[k] for k in ("storage_object_id", "bucket_name", "object_key", "file_name", "content_type",
                                       "content_hash", "size_bytes")} if row["storage_object_id"] is not None else None
            return {"first_details": row["first_details"], "object": obj}

    return _guard(_read)
