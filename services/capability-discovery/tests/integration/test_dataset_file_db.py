"""데이터셋 파일 행 쓰기 통합 시험 — 실제 PostgreSQL 17 (pg 표시). 새 표 · 칸 없이 엔진 schema.sql 의 storage_object 만 쓴다."""
import pytest

from app.db import DatasetFileRef, ObjectRef
from app.db_dataset_file import find_dataset_object, upsert_dataset_object
from tests.integration.test_db import COLUMNS, _dataset, _register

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


# ---- 등록 잇기(0221 A3): 판 다시 쓰기 조건 · 새 판의 storage 칸 ----

def _file(db_url, actor_id, char: str) -> DatasetFileRef:
    """올리기가 하는 일: storage_object 행 하나 → 등록이 받는 파일 자리."""
    key = "sha256/" + char * 64
    row = upsert_dataset_object(db_url, ObjectRef("aas-datasets", key, char * 64, 10, f"{char}.csv", "text/csv"), "csv", actor_id)
    return DatasetFileRef(row["storage_object_id"], "aas-datasets", key)


def _versions(conn):
    return conn.execute("SELECT version, storage, storage_object_id FROM dataset_version ORDER BY aid_version_id").fetchall()


def test_파일을_실은_등록은_새_판에_storage_와_storage_object_id_를_적고_같은_파일이면_그_판을_다시_쓴다(db_url, conn, actor_id):
    f = _file(db_url, actor_id, "e")
    first = _register(db_url, actor_id, version_label="1.0", dataset=_dataset(), dataset_file=f)
    assert first.dataset_reused is False
    assert _versions(conn) == [("1.0", f"s3://aas-datasets/{f.key}", f.storage_object_id)]
    again = _register(db_url, actor_id, version_label="2.0", dataset=_dataset(), dataset_file=f)  # 같은 파일 · 같은 내용
    assert (again.aid_version_id, again.dataset_reused) == (first.aid_version_id, True)
    assert len(_versions(conn)) == 1


def test_다른_파일이면_같은_내용이어도_새_판_이름_2_이고_옛_판은_그대로다(db_url, conn, actor_id):
    f1, f2 = _file(db_url, actor_id, "e"), _file(db_url, actor_id, "f")
    first = _register(db_url, actor_id, version_label="1.0", dataset=_dataset(), dataset_file=f1)
    other = _register(db_url, actor_id, version_label="2.0", dataset=_dataset(), dataset_file=f2)
    assert other.dataset_reused is False and other.aid_version_label == "1.0 (2)" and other.aid_version_id != first.aid_version_id
    assert _versions(conn) == [("1.0", f"s3://aas-datasets/{f1.key}", f1.storage_object_id),
                               ("1.0 (2)", f"s3://aas-datasets/{f2.key}", f2.storage_object_id)]
    # 모델은 등록 때 본 판에 묶인다 — 두 번째 모델은 새 판
    pins = [r[0] for r in conn.execute("SELECT (details -> '_registry' ->> 'dataset_version_id')::bigint FROM model_version ORDER BY 1")]
    assert pins == [first.aid_version_id, other.aid_version_id]


def test_파일_없는_옛_판은_파일을_실은_등록이_고치지_않고_파일_없는_등록은_그_판을_그대로_다시_쓴다(db_url, conn, actor_id):
    old = _register(db_url, actor_id, version_label="1.0", dataset=_dataset())  # 지금까지의 등록(파일 없음)
    f = _file(db_url, actor_id, "e")
    withfile = _register(db_url, actor_id, version_label="2.0", dataset=_dataset(), dataset_file=f)
    assert withfile.dataset_reused is False and withfile.aid_version_id != old.aid_version_id
    assert _versions(conn)[0] == ("1.0", "", None)  # 옛 행은 그대로
    plain = _register(db_url, actor_id, version_label="3.0", dataset=_dataset())  # 파일 없는 등록은 지금과 같다 — 파일 없는 옛 판 재사용
    assert (plain.aid_version_id, plain.dataset_reused) == (old.aid_version_id, True)
    assert len(_versions(conn)) == 2


def test_파일_없는_등록이_파일_있는_판과_내용이_같아도_그_판을_쓰지_않는다(db_url, conn, actor_id):
    f = _file(db_url, actor_id, "e")
    withfile = _register(db_url, actor_id, version_label="1.0", dataset=_dataset(), dataset_file=f)
    plain = _register(db_url, actor_id, version_label="2.0", dataset=_dataset())
    assert plain.dataset_reused is False and plain.aid_version_id != withfile.aid_version_id and plain.aid_version_label == "1.0 (2)"
    assert _versions(conn)[1] == ("1.0 (2)", "", None)


def test_find_dataset_object_는_행_번호를_주고_없거나_비워진_행이면_None(db_url, conn, actor_id):
    f = _file(db_url, actor_id, "e")
    assert find_dataset_object(db_url, "aas-datasets", f.key) == f.storage_object_id
    assert find_dataset_object(db_url, "aas-datasets", "sha256/" + "0" * 64) is None
    conn.execute("UPDATE storage_object SET purged_at = now()")
    assert find_dataset_object(db_url, "aas-datasets", f.key) is None


# ---- 내려받기 읽기(0221 A4): 대상 객체 · 첫 판 details · 상세 files ----
def test_내려받기_대상은_모델_zip_과_묶인_데이터셋_파일이고_파일_없는_옛_등록은_데이터셋이_None(db_url, conn, actor_id):
    from app.db_catalog import get_model
    from app.db_dataset_file import read_download_target
    f = _file(db_url, actor_id, "e")
    new = _register(db_url, actor_id, version_label="1.0", dataset=_dataset(), dataset_file=f)
    old = _register(db_url, actor_id, aas_identifier="urn:test:aas:2", version_label="2.0", bundle_key="m/b2.zip", aasx_key="m/m2.aasx",
                    dataset=_dataset("d" * 64, product="urn:test:dataset:2"))
    vid = new.ai_model_version_id
    model = read_download_target(db_url, vid, "model")["object"]
    assert (model["bucket_name"], model["object_key"], model["file_name"]) == ("aas-models", "m/b.zip", "b.zip")
    assert model["content_hash"] == "a" * 64 and model["size_bytes"] == 10
    ds = read_download_target(db_url, vid, "dataset")["object"]
    assert (ds["storage_object_id"], ds["bucket_name"], ds["object_key"], ds["file_name"]) == (f.storage_object_id, "aas-datasets", f.key, "e.csv")
    assert ds["content_hash"] == "e" * 64 and ds["content_type"] == "text/csv"
    assert read_download_target(db_url, old.ai_model_version_id, "dataset")["object"] is None  # 파일 없는 옛 등록
    assert read_download_target(db_url, old.ai_model_version_id, "model")["object"] is not None
    assert read_download_target(db_url, 99999, "model") is None
    assert read_download_target(db_url, vid, "model")["first_details"] is not None
    conn.execute("UPDATE ai_model SET deleted_at = now() WHERE ai_model_id = %s", (new.ai_model_id,))
    assert read_download_target(db_url, vid, "model") is None  # 지운 모델은 없는 것으로

    # 상세 판 목록의 files 도 같은 자리에서 읽힌다(두 파일 · 없으면 None)
    both = get_model(db_url, old.ai_model_version_id)["versions"][0]
    assert both["model_file_name"] == "b.zip" and both["dataset_file_name"] is None


def test_첫_판_details_가_공개_범위를_가진다_모델_판이_둘이어도_첫_판을_읽는다(db_url, conn, actor_id):
    from app.db_dataset_file import read_download_target
    first = _register(db_url, actor_id, version_label="1.0", dataset=_dataset())
    conn.execute("UPDATE model_version SET details = '{\"_registry\": {\"visibility\": {\"value\": \"private\"}}}'")
    conn.execute("INSERT INTO model_version (ai_model_id, version, storage_object_id, storage, content_hash, kind_of_learning, inputs, outputs,"
                 " training_results, details, ai_type_specific_information, contact_information)"
                 " SELECT ai_model_id, '2.0', storage_object_id, 'x', 'z', '{}', '{}', '{}', '{}', '{}', '{}', '{}' FROM model_version LIMIT 1")
    later = conn.execute("SELECT max(ai_model_version_id) FROM model_version").fetchone()[0]
    got = read_download_target(db_url, later, "model")
    assert got["first_details"]["_registry"]["visibility"]["value"] == "private" and got["object"] is not None


def test_데이터셋_상세는_묶인_등록의_파일_요약을_읽고_요약_없는_데이터셋은_None(db_url, conn, actor_id):
    from app.db_catalog import get_dataset
    f = _file(db_url, actor_id, "e")
    with_file = _register(db_url, actor_id, version_label="1.0", dataset=_dataset(), dataset_file=f)
    assert get_dataset(db_url, with_file.ai_dataset_id)["dataset_file"] is None  # 요약 없는 등록
    conn.execute("UPDATE model_version SET details = jsonb_set(details, '{_registry,dataset_file}', '{\"rows\": 3}'::jsonb)"
                 " WHERE ai_model_version_id = %s", (with_file.ai_model_version_id,))
    assert get_dataset(db_url, with_file.ai_dataset_id)["dataset_file"] == {"rows": 3}


def test_새_데이터셋_판은_파일_요약을_갖고_같은_파일을_다시_등록해도_판은_늘지_않는다(db_url, conn, actor_id, monkeypatch):
    from app.db_catalog import get_dataset
    f = _file(db_url, actor_id, "e")
    monkeypatch.setitem(COLUMNS, "details", {"_registry": {"dataset_file": {"rows": 3}}})
    first = _register(db_url, actor_id, version_label="1.0", dataset=_dataset(), dataset_file=f)
    assert conn.execute("SELECT metadata -> '_registry' -> 'dataset_file' FROM dataset_version").fetchone()[0] == {"rows": 3}
    again = _register(db_url, actor_id, version_label="2.0", dataset=_dataset(), dataset_file=f)
    assert (again.aid_version_id, again.dataset_reused) == (first.aid_version_id, True)
    got = get_dataset(db_url, first.ai_dataset_id)
    assert got["dataset_file"] == {"rows": 3}
    stored = got["stored_file"]
    assert (stored["file_name"], stored["size_bytes"], stored["object_type"], stored["uri"]) == ("e.csv", 10, "csv", f"s3://aas-datasets/{f.key}")
    assert stored["created_at"] and sorted(stored) == ["created_at", "file_name", "object_type", "size_bytes", "uri"]  # 올린 사용자는 없다
    assert (got["versions"][0]["file_name"], got["versions"][0]["file_size_bytes"]) == ("e.csv", 10)
    from app.db_catalog import list_datasets
    assert list_datasets(db_url, 10)[0]["file_summary"] == {"rows": 3}  # 목록 줄도 읽는다


# ---- 주석 파일(0258): 받기 자리는 묶인 데이터셋 판의 labeled._registry.annotation · 상세는 대표 판에 묶인 가장 새 등록 ----
def test_주석_파일_받기_자리와_데이터셋_상세의_묶인_등록_판(db_url, conn, actor_id):
    import dataclasses

    from app.db_catalog import get_dataset
    from app.db_dataset_file import read_download_target
    note = {"file": "/aasx/files/t.xlsx", "name": "t.xlsx", "format": "xlsx", "size_bytes": 9, "sha256": "f" * 64}
    ds = dataclasses.replace(_dataset(), labeled={"Classification": {}, "_registry": {"annotation": note}})
    first = _register(db_url, actor_id, version_label="1.0", dataset=ds)
    got = read_download_target(db_url, first.ai_model_version_id, "annotation")
    assert got["annotation"] == note and got["first_details"] is not None
    again = _register(db_url, actor_id, version_label="2.0", dataset=ds)  # 같은 데이터셋 판을 다시 씀
    assert again.aid_version_id == first.aid_version_id
    assert get_dataset(db_url, first.ai_dataset_id)["bound_version_id"] == first.ai_model_version_id  # 가장 이른 등록(공개 범위와 같은 등록)
    plain = _register(db_url, actor_id, aas_identifier="urn:test:aas:2", version_label="3.0", bundle_key="m/b2.zip",
                      aasx_key="m/m2.aasx", dataset=_dataset("d" * 64, product="urn:test:dataset:2"))
    assert read_download_target(db_url, plain.ai_model_version_id, "annotation")["annotation"] == {"file": "a.csv"}
    assert read_download_target(db_url, 99999, "annotation") is None
    conn.execute("UPDATE ai_model SET deleted_at = now() WHERE ai_model_id = %s", (first.ai_model_id,))
    assert read_download_target(db_url, first.ai_model_version_id, "annotation") is None  # 지운 모델은 없는 것으로
    # 지운 모델의 판은 건너뛴다 — 두 등록이 같은 모델의 판이면 묶인 등록이 남지 않는다
    expected = None if again.ai_model_id == first.ai_model_id else again.ai_model_version_id
    assert get_dataset(db_url, first.ai_dataset_id)["bound_version_id"] == expected
