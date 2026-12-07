# 학습 데이터셋 파일(0221) 쓰기 · 읽기 SQL. storage_object 한 행이 파일 하나 — 이름 · 자리(버킷 + 열쇠) · 지문 · 꼴(object_type) · 크기.
# psycopg 는 db.py · db_read.py · db_contract.py · db_hub.py · db_catalog.py · db_overrides.py · db_dataset_card.py 와 이 파일에만. 메시지 · 로그에 접속 문자열도 값도 싣지 않는다.
# 새 표 · 새 칸 없음 — 엔진 schema.sql 에 있는 칸만 쓴다.
import logging
from typing import Any

import psycopg

from .db import ObjectRef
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
