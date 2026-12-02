# storage_object 행 쓰기. 같은 (bucket, key) 는 첫 행을 재사용한다.
import psycopg

from .audit import write_audit


def _audit(conn: psycopg.Connection, actor_id: int, storage_object_id: int, *, reused: bool, size_bytes: int) -> None:
    write_audit(conn, actor_id=actor_id, action="input.upload", target_table="storage_object",
                target_id=storage_object_id, detail={"reused": reused, "size_bytes": size_bytes})


def upsert_input_object(
    db_url: str,
    *,
    bucket: str,
    key: str,
    content_hash: str,
    size_bytes: int,
    file_name: str,
    content_type: str,
    actor_id: int,
) -> tuple[int, bool]:
    """(storage_object_id, reused) 를 돌려준다. 객체 PUT 이 끝난 뒤에만 부른다.

    같은 트랜잭션에서 audit_log 한 행(행위자 = actor_id, 요청 ID = 지금 요청). 같은 내용을 다시 올려 행이 그대로여도 올린 행위로 남긴다.
    """
    with psycopg.connect(db_url, connect_timeout=5) as conn:
        row = conn.execute(
            "INSERT INTO storage_object (bucket_name, object_key, file_name, size_bytes, content_hash,"
            " content_type, created_by_app_user_id, created_at)"
            " VALUES (%s,%s,%s,%s,%s,%s,%s, now())"
            " ON CONFLICT (bucket_name, object_key) DO NOTHING RETURNING storage_object_id",
            (bucket, key, file_name, size_bytes, content_hash, content_type, actor_id),
        ).fetchone()
        if row:
            _audit(conn, actor_id, row[0], reused=False, size_bytes=size_bytes)
            return row[0], False
        # 이미 있던 행. 지워진 표시가 있으면 PUT 이 끝난 지금 되살린다.
        row = conn.execute(
            "SELECT storage_object_id FROM storage_object WHERE bucket_name=%s AND object_key=%s",
            (bucket, key),
        ).fetchone()
        conn.execute(
            "UPDATE storage_object SET purged_at=NULL, purged_by_app_user_id=NULL"
            " WHERE storage_object_id=%s AND purged_at IS NOT NULL",
            (row[0],),
        )
        # 옛 행에는 보낸 쪽이 적은 값이 남아 있을 수 있다. 같은 바이트는 서버 값이 늘 같으므로 다를 때만 맞춘다.
        conn.execute(
            "UPDATE storage_object SET content_type=%s"
            " WHERE storage_object_id=%s AND content_type IS DISTINCT FROM %s",
            (content_type, row[0], content_type),
        )
        _audit(conn, actor_id, row[0], reused=True, size_bytes=size_bytes)
        return row[0], True
