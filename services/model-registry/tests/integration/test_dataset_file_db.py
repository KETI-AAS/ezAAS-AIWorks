"""데이터셋 파일 행 쓰기 통합 시험 — 실제 PostgreSQL 17 (pg 표시). 새 표 · 칸 없이 엔진 schema.sql 의 storage_object 만 쓴다."""
import pytest

from app.db import ObjectRef
from app.db_dataset_file import upsert_dataset_object

pytestmark = pytest.mark.pg


def _ref(file_name: str, size: int = 10) -> ObjectRef:
    return ObjectRef("aas-datasets", "sha256/" + "c" * 64, "c" * 64, size, file_name, "text/csv")


def test_같은_파일을_두_번_쓰면_행은_하나이고_처음_이름과_꼴을_돌려준다(db_url, conn, actor_id):
    first = upsert_dataset_object(db_url, _ref("처음.csv"), "csv", actor_id)
    second = upsert_dataset_object(db_url, _ref("둘째.tsv"), "tsv", actor_id)
    assert first == {"storage_object_id": 1, "file_name": "처음.csv", "object_type": "csv", "size_bytes": 10}
    assert second == first
    assert conn.execute("SELECT count(*) FROM storage_object").fetchone()[0] == 1
    row = conn.execute("SELECT bucket_name, object_key, content_hash, content_type, created_by_app_user_id,"
                       " purged_at FROM storage_object").fetchone()
    assert row == ("aas-datasets", "sha256/" + "c" * 64, "c" * 64, "text/csv", actor_id, None)


def test_비워진_행이면_되살리고_다른_파일은_다른_행이다(db_url, conn, actor_id):
    upsert_dataset_object(db_url, _ref("a.csv"), "csv", actor_id)
    conn.execute("UPDATE storage_object SET purged_at = now()")
    again = upsert_dataset_object(db_url, _ref("a.csv"), "csv", actor_id)
    assert conn.execute("SELECT purged_at FROM storage_object").fetchone()[0] is None
    other = upsert_dataset_object(db_url, ObjectRef("aas-datasets", "sha256/" + "d" * 64, "d" * 64, 5, "b.parquet",
                                                    "application/octet-stream"), "parquet", actor_id)
    # 번호는 건너뛸 수 있다(충돌한 INSERT 도 번호를 하나 쓴다) — 같은 파일 = 같은 번호, 다른 파일 = 다른 번호만 본다
    assert again["storage_object_id"] == 1 and other["storage_object_id"] != 1 and other["object_type"] == "parquet"
    assert conn.execute("SELECT count(*) FROM storage_object").fetchone()[0] == 2
