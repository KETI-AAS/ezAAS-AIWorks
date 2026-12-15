"""저장소 둘러보기 SQL(0270 · db_storage) · 목록 줄의 모델 묶음 자리(db_catalog) 통합 시험 — 실제 PostgreSQL 17 (pg 표시).
등록(register_rows)이 쓴 행 그대로 읽는다: 모델 묶음(aas-models) · AASX(aas-models · 어느 판도 쓰지 않음) · 데이터셋 파일(aas-datasets)."""
import pytest

from app import catalog_view, db_dataset_file, db_overrides, storage_browse
from app.db_catalog import list_models
from app.db_storage import bucket_objects, bucket_summary, get_object, list_objects
from app.register import Deps
from tests.integration.test_dataset_file_db import _file
from tests.integration.test_db import _dataset, _register

pytestmark = pytest.mark.pg
OURS = ("aas-models", "aas-datasets")


@pytest.fixture
def registered(db_url, conn, actor_id):
    f = _file(db_url, actor_id, "e")
    ids = _register(db_url, actor_id, dataset=_dataset(), dataset_file=f)
    # 우리 버킷이 아닌 행 · 비워진 행 — 어느 길에도 나오지 않아야 한다
    conn.execute("INSERT INTO storage_object (bucket_name, object_key, file_name, size_bytes, created_at)"
                 " VALUES ('engine-results', 'r/1.json', 'r.json', 3, now()), ('aas-models', 'gone/x', 'x', 1, now())")
    conn.execute("UPDATE storage_object SET purged_at = now() WHERE object_key = 'gone/x'")
    return ids, f


def test_판으로_거르면_그_판이_쓰는_객체만_쓰는_줄과_함께(db_url, registered):
    ids, f = registered
    found = list_objects(db_url, OURS, bucket=None, ref=("model_version", ids.ai_model_version_id), limit=100)
    assert [o["storage_object_id"] for o in found["objects"]] == [ids.bundle_storage_object_id]
    assert [(r["tbl"], r["col"], r["ref_id"], r["model_version_id"], r["kind"]) for r in found["refs"]] == [
        ("model_version", "storage_object_id", ids.ai_model_version_id, ids.ai_model_version_id, "model")]
    found = list_objects(db_url, OURS, bucket=None, ref=("dataset_version", ids.aid_version_id), limit=100)
    assert [o["storage_object_id"] for o in found["objects"]] == [f.storage_object_id]
    # 데이터셋 판의 공개 범위는 그 판에 묶인 가장 이른 등록이 정한다
    assert [(r["tbl"], r["model_version_id"], r["kind"]) for r in found["refs"]] == [("dataset_version", ids.ai_model_version_id, "dataset")]


def test_전체_목록은_우리_버킷의_살아_있는_행만_새_것_먼저(db_url, registered):
    ids, f = registered
    found = list_objects(db_url, OURS, bucket=None, ref=None, limit=100)
    keys = [o["object_key"] for o in found["objects"]]
    assert "r/1.json" not in keys and "gone/x" not in keys and len(keys) == 3  # 데이터셋 파일 · 모델 묶음 · AASX
    assert [o["storage_object_id"] for o in found["objects"]] == sorted((o["storage_object_id"] for o in found["objects"]), reverse=True)
    assert [o["bucket_name"] for o in list_objects(db_url, OURS, bucket="aas-datasets", ref=None, limit=100)["objects"]] == ["aas-datasets"]
    assert len(list_objects(db_url, OURS, bucket=None, ref=None, limit=1)["objects"]) == 1


def test_한_객체는_번호나_자리로_읽고_남의_버킷_비워진_행은_없다(db_url, conn, registered):
    ids, f = registered
    one = get_object(db_url, OURS, object_id=ids.bundle_storage_object_id)
    assert one["object"]["bucket_name"] == "aas-models" and one["refs"][0]["ref_id"] == ids.ai_model_version_id
    assert get_object(db_url, OURS, location=("aas-datasets", f.key))["object"]["storage_object_id"] == f.storage_object_id
    other = conn.execute("SELECT storage_object_id FROM storage_object WHERE bucket_name = 'engine-results'").fetchone()[0]
    assert get_object(db_url, OURS, object_id=other) is None
    assert get_object(db_url, OURS, location=("aas-models", "gone/x")) is None
    aasx = get_object(db_url, OURS, object_id=ids.aasx_storage_object_id)
    assert aasx["refs"] == []  # 등록 AASX 는 어느 판 칸도 가리키지 않는다 — 받기는 올린 사람만


def test_버킷_요약과_앞머리_목록(db_url, registered):
    summary = {r["name"]: (r["object_count"], r["size_bytes"]) for r in bucket_summary(db_url, OURS + ("empty-bucket",))}
    assert summary == {"aas-models": (2, 20), "aas-datasets": (1, 10), "empty-bucket": (0, 0)}
    rows = bucket_objects(db_url, "aas-datasets", "sha256/", 5)["objects"]
    assert [r["object_key"] for r in rows] == ["sha256/" + "e" * 64]
    assert bucket_objects(db_url, "aas-datasets", "sha256/%", 5)["objects"] == []  # 앞머리는 글자 그대로(LIKE 아님)
    assert len(bucket_objects(db_url, "aas-models", "", 1)["objects"]) == 2  # limit + 1 줄로 잘림을 알린다


def test_목록_줄의_모델_묶음_자리는_마지막_판의_객체다(db_url, registered):
    ids, _ = registered
    (row,) = list_models(db_url, 10)
    assert catalog_view.model_file_of(row) == {"bucket": "aas-models", "key": "m/b.zip", "file_name": "b.zip", "size_bytes": 10}


# ── 목록도 공개 범위로(a8 12-08): 진짜 SQL(주인 · 첫 판 details · 쓰는 줄) + storage_browse 거르기 ──
def _real_deps(db_url):
    return Deps(None, None, None, None, db_url, "aas-models", lambda a: True,
                registration_owner=lambda v: db_overrides.registration_owner(db_url, v),
                download_target=lambda v, k: db_dataset_file.read_download_target(db_url, v, k))


def _private(conn, version_id):
    conn.execute("UPDATE model_version SET details = jsonb_set(details, '{_registry,visibility}', '{\"value\": \"private\"}', true)"
                 " WHERE ai_model_version_id = %s", (version_id,))


def test_비공개_등록의_파일은_다른_사용자_목록에서_안_보이고_주인에게는_보인다(db_url, conn, registered, actor_id):
    ids, f = registered
    other = conn.execute("INSERT INTO app_user (email, created_at) VALUES ('other@example.test', now()) RETURNING app_user_id").fetchone()[0]
    deps = _real_deps(db_url)
    found = list_objects(db_url, OURS, bucket=None, ref=None, limit=100)
    # 공개(값 없음) — 남도 모델 묶음 · 데이터셋 파일을 본다. 등록 AASX(쓰는 판 없음)는 올린 사람만
    seen = {x["storage_object_id"] for x in storage_browse.list_body(deps, found, other)["items"]}
    assert seen == {ids.bundle_storage_object_id, f.storage_object_id}
    owner_seen = {x["storage_object_id"] for x in storage_browse.list_body(deps, found, actor_id)["items"]}
    assert owner_seen == {ids.bundle_storage_object_id, f.storage_object_id, ids.aasx_storage_object_id}

    _private(conn, ids.ai_model_version_id)
    found = list_objects(db_url, OURS, bucket=None, ref=None, limit=100)
    assert storage_browse.list_body(deps, found, other)["items"] == []
    assert {x["storage_object_id"] for x in storage_browse.list_body(deps, found, actor_id)["items"]} == owner_seen
    listing = storage_browse.bucket_listing(deps, "aas-datasets", "", bucket_objects(db_url, "aas-datasets", "", 50), 50, other)
    assert listing["items"] == []
    one = get_object(db_url, OURS, object_id=ids.bundle_storage_object_id)
    with pytest.raises(Exception) as e:
        storage_browse.visible_one(deps, one, other)
    assert e.value.status == 404
    assert storage_browse.visible_one(deps, one, actor_id) is one
