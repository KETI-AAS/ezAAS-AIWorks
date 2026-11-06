# storage_object 행 쓰기. 같은 (bucket, key) 는 첫 행을 재사용한다.
import psycopg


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
    """(storage_object_id, reused) 를 돌려준다. 객체 PUT 이 끝난 뒤에만 부른다."""
    with psycopg.connect(db_url, connect_timeout=5) as conn:
        row = conn.execute(
            "INSERT INTO storage_object (bucket_name, object_key, file_name, size_bytes, content_hash,"
            " content_type, created_by_app_user_id, created_at)"
            " VALUES (%s,%s,%s,%s,%s,%s,%s, now())"
            " ON CONFLICT (bucket_name, object_key) DO NOTHING RETURNING storage_object_id",
            (bucket, key, file_name, size_bytes, content_hash, content_type, actor_id),
        ).fetchone()
        if row:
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
        return row[0], True
