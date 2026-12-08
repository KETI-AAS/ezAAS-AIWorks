# 저장소 둘러보기 읽기 길(0270 · v1 화면 R13 · R14)의 SQL. 쓰기 0 — db_catalog 의 읽기 전용 연결을 쓴다.
# storage_object 행이 정본이다(객체 저장소를 훑지 않는다 — 화면 = 등록 서비스 GET = DB). 비워진(purged) 행은 없는 것으로 본다.
# 어느 행이 객체를 쓰는지(used_by)는 아래 _REFS 넷만 본다: 모델 판 · 데이터셋 판 · 학습 결과 묶음 · 학습 결과 AASX.
# 각 줄의 model_version_id 는 공개 범위를 가를 판(데이터셋 판은 그 판에 묶인 가장 이른 등록 — db_catalog._BOUND_VERSION 과 같다).
from typing import Any

from .db_catalog import _connect, _guard

_REFS = """
SELECT 'model_version' AS tbl, 'storage_object_id' AS col, v.ai_model_version_id AS ref_id, v.storage_object_id AS oid,
       v.ai_model_version_id AS model_version_id, 'model' AS kind
FROM model_version v
UNION ALL
SELECT 'dataset_version', 'storage_object_id', dv.aid_version_id, dv.storage_object_id,
       (SELECT mv.ai_model_version_id FROM model_version mv
        JOIN ai_model m ON m.ai_model_id = mv.ai_model_id AND m.deleted_at IS NULL
        WHERE mv.details -> '_registry' ->> 'dataset_version_id' = dv.aid_version_id::text
        ORDER BY mv.ai_model_version_id LIMIT 1), 'dataset'
FROM dataset_version dv WHERE dv.storage_object_id IS NOT NULL
UNION ALL
SELECT 'train_result', 'bundle_storage_object_id', t.train_result_id, t.bundle_storage_object_id, t.produced_model_version_id, 'model'
FROM train_result t WHERE t.bundle_storage_object_id IS NOT NULL
UNION ALL
SELECT 'train_result', 'aasx_storage_object_id', t.train_result_id, t.aasx_storage_object_id, t.produced_model_version_id, 'model'
FROM train_result t WHERE t.aasx_storage_object_id IS NOT NULL
"""
_COLUMNS = ("storage_object_id, bucket_name, object_key, file_name, object_type, size_bytes, content_hash, content_type,"
            " created_at, created_by_app_user_id")
# ref_table 로 고를 때: 그 행이 쓰는 객체. 모델 판이면 그 판을 만든 학습 결과의 묶음 · AASX 도(같은 판의 파일이다).
_BY_REF = f"""
SELECT oid FROM ({_REFS}) r
WHERE (r.tbl = %(table)s AND r.ref_id = %(id)s) OR (%(table)s = 'model_version' AND r.tbl = 'train_result' AND r.model_version_id = %(id)s)
"""


def _refs_of(conn, ids: list[int]) -> list[dict]:
    if not ids:
        return []
    return conn.execute(f"SELECT * FROM ({_REFS}) r WHERE r.oid = ANY(%s) ORDER BY r.tbl, r.ref_id", (ids,)).fetchall()


def list_objects(db_url: str, buckets: tuple[str, ...], *, bucket: str | None, ref: tuple[str, int] | None, limit: int) -> dict[str, Any]:
    """우리 버킷의 객체 행(새 것 먼저) + 그 행들을 쓰는 줄. 버킷 · 참조로 거른다."""
    def run():
        where, args = ["purged_at IS NULL", "bucket_name = ANY(%(buckets)s)"], {"buckets": list(buckets), "limit": limit}
        if bucket is not None:
            where.append("bucket_name = %(bucket)s")
            args["bucket"] = bucket
        if ref is not None:
            where.append(f"storage_object_id IN ({_BY_REF})")
            args.update(table=ref[0], id=ref[1])
        with _connect(db_url) as conn:
            rows = conn.execute(f"SELECT {_COLUMNS} FROM storage_object WHERE {' AND '.join(where)}"
                                " ORDER BY storage_object_id DESC LIMIT %(limit)s", args).fetchall()
            return {"objects": rows, "refs": _refs_of(conn, [r["storage_object_id"] for r in rows])}
    return _guard(run)


def get_object(db_url: str, buckets: tuple[str, ...], *, object_id: int | None = None,
               location: tuple[str, str] | None = None) -> dict[str, Any] | None:
    """번호 또는 (버킷, 열쇠)로 객체 행 하나 + 그 행을 쓰는 줄. 없거나 비워졌거나 우리 버킷이 아니면 None."""
    def run():
        if object_id is not None:
            cond, args = "storage_object_id = %s", (object_id,)
        else:
            cond, args = "bucket_name = %s AND object_key = %s", location
        with _connect(db_url) as conn:
            row = conn.execute(f"SELECT {_COLUMNS} FROM storage_object WHERE {cond} AND purged_at IS NULL"
                               " AND bucket_name = ANY(%s)", (*args, list(buckets))).fetchone()
            return None if row is None else {"object": row, "refs": _refs_of(conn, [row["storage_object_id"]])}
    return _guard(run)


def bucket_summary(db_url: str, buckets: tuple[str, ...]) -> list[dict]:
    """우리 버킷마다 객체 수 · 크기 합 · 가장 이른 때(DB 행 기준). 행이 없는 버킷도 0 으로 싣는다."""
    def run():
        with _connect(db_url) as conn:
            return conn.execute(
                "SELECT b.name, min(o.created_at) AS created_at, count(o.storage_object_id) AS object_count,"
                " COALESCE(sum(o.size_bytes), 0) AS size_bytes"
                " FROM unnest(%s::text[]) AS b(name)"
                " LEFT JOIN storage_object o ON o.bucket_name = b.name AND o.purged_at IS NULL"
                " GROUP BY b.name ORDER BY b.name", (list(buckets),)).fetchall()
    return _guard(run)


def bucket_objects(db_url: str, bucket: str, prefix: str, limit: int) -> dict[str, Any]:
    """한 버킷에서 열쇠가 prefix 로 시작하는 객체(열쇠 순) + 그 행들을 쓰는 줄(공개 범위 거르기용). limit + 1 줄을 읽어
    잘렸는지 부르는 쪽이 안다. prefix 는 글자 그대로 견준다."""
    def run():
        with _connect(db_url) as conn:
            rows = conn.execute(
                "SELECT storage_object_id, object_key, size_bytes, created_at, created_by_app_user_id FROM storage_object"
                " WHERE bucket_name = %s AND purged_at IS NULL AND left(object_key, length(%s)) = %s"
                " ORDER BY object_key LIMIT %s", (bucket, prefix, prefix, limit + 1)).fetchall()
            return {"objects": rows, "refs": _refs_of(conn, [r["storage_object_id"] for r in rows])}
    return _guard(run)
