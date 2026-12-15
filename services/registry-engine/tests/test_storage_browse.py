# 저장소 둘러보기(0270 · v1 R13 · R14) — 경로 · 거르기 검사 · 모양 · 공개 범위. 가짜 저장소 · 가짜 DB 읽기. 진짜 SQL 은
# tests/integration/test_storage_db.py 가 본다. 버킷은 우리 둘(bkt · aas-datasets)만, 다른 이름은 404.
import hashlib
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app import main
from app.register import Deps
from app.settings import Settings
from tests.test_download import FakeStore

H = {"X-Actor-User-Id": "7"}
T = datetime(2026, 12, 8, 12, 0, tzinfo=timezone.utc)
BYTES = b"Z" * 1500


def _row(oid=11, bucket="bkt", key="sha256/m", name="model.zip", creator=3):
    return {"storage_object_id": oid, "bucket_name": bucket, "object_key": key, "file_name": name, "object_type": "zip",
            "size_bytes": len(BYTES), "content_hash": hashlib.sha256(BYTES).hexdigest() + " ", "content_type": "application/zip",
            "created_at": T, "created_by_app_user_id": creator}


def _ref(oid=11, tbl="model_version", col="storage_object_id", ref_id=5, mv=5, kind="model"):
    return {"tbl": tbl, "col": col, "ref_id": ref_id, "oid": oid, "model_version_id": mv, "kind": kind}


def _vis(value):
    return {"_registry": {"visibility": {"value": value}}} if value else {}


@pytest.fixture
def sb():
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 100)
    calls: list = []

    def build(objects=None, refs=None, details=None, owner=3):
        objects = [_row()] if objects is None else objects
        refs = [_ref()] if refs is None else refs
        details = details or {}

        def get_object(buckets, object_id=None, location=None):
            calls.append(("get", buckets, object_id, location))
            hit = [o for o in objects if (o["storage_object_id"] == object_id if object_id is not None
                                          else (o["bucket_name"], o["object_key"]) == location)]
            return {"object": hit[0], "refs": [r for r in refs if r["oid"] == hit[0]["storage_object_id"]]} if hit else None

        def list_objects(buckets, bucket=None, ref=None, limit=100):
            calls.append(("list", buckets, bucket, ref, limit))
            return {"objects": objects, "refs": refs}

        main._state["deps"] = Deps(
            FakeStore("bkt", {"sha256/m": BYTES}), None, None, None, "postgresql://x", "bkt", lambda a: True,
            dataset_store=FakeStore("aas-datasets", {"sha256/d": BYTES}),
            registration_owner=lambda vid: owner,
            download_target=lambda vid, kind: {"first_details": details.get(vid, {}), "object": None, "annotation": None},
            storage_objects=list_objects, storage_object=get_object,
            storage_buckets=lambda buckets: [{"name": b, "created_at": T if b == "bkt" else None, "object_count": 1 if b == "bkt" else 0,
                                              "size_bytes": len(BYTES) if b == "bkt" else 0} for b in buckets],
            storage_bucket_objects=lambda bucket, prefix, limit: {
                "objects": [{"storage_object_id": i, "object_key": f"{prefix}k{i}", "size_bytes": i, "created_at": T,
                             "created_by_app_user_id": 3} for i in range(1, 4)],
                "refs": [_ref(oid=i, ref_id=5, mv=5) for i in range(1, 4)]},
        )
        return TestClient(main.app)

    yield build, calls
    main._state.clear()


def test_목록은_우리_두_버킷만_묻고_한_줄_모양이_v1_꼴이다(sb):
    build, calls = sb
    r = build().get("/storage-objects?ref_table=model_version&ref_id=5", headers=H)
    assert r.status_code == 200
    assert calls[-1] == ("list", ("bkt", "aas-datasets"), None, ("model_version", 5), 100)
    (item,) = r.json()["items"]
    assert item == {"storage_object_id": 11, "bucket_name": "bkt", "object_key": "sha256/m", "file_name": "model.zip", "object_type": "zip",
                    "size_bytes": 1500, "content_hash": hashlib.sha256(BYTES).hexdigest(), "content_type": "application/zip",
                    "created_at": "2026-12-08T12:00:00+00:00", "created_by_app_user_id": None,
                    "used_by": [{"table": "model_version", "column": "storage_object_id", "id": 5, "label": "모델 판 5 모델 묶음"}]}


def test_쓰는_줄_이름표는_한글이다():
    from app.storage_browse import used_by
    labels = [x["label"] for x in used_by([_ref(tbl="dataset_version", ref_id=3), _ref(tbl="train_result", col="bundle_storage_object_id", ref_id=2),
                                           _ref(tbl="train_result", col="aasx_storage_object_id", ref_id=2)])]
    assert labels == ["데이터셋 판 3 파일", "학습 결과 2 모델 묶음", "학습 결과 2 AASX"]


@pytest.mark.parametrize("query", ["ref_table=ai_model&ref_id=1", "ref_table=model_version", "ref_id=3", "ref_table=model_version&ref_id=0",
                                   "ref_table=model_version&ref_id=x", "limit=0", "limit=501", "limit=a"])
def test_거르기_값이_틀리면_400(sb, query):
    build, _ = sb
    r = build().get(f"/storage-objects?{query}", headers=H)
    assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.bad_request")


def test_남의_버킷_이름은_404이고_행위자_없으면_400(sb):
    build, _ = sb
    c = build()
    for path in ("/storage-objects?bucket=engine-results", "/storage/buckets/engine-results/objects", "/storage/buckets/engine-results/object?key=a"):
        assert c.get(path, headers=H).status_code == 404
    assert c.get("/storage-objects").status_code == 400
    assert c.get("/storage/buckets").status_code == 400


def test_한_객체와_내용은_200이고_지문_머리글이_맞다(sb):
    build, _ = sb
    c = build()
    assert c.get("/storage-objects/11", headers=H).json()["file_name"] == "model.zip"
    r = c.get("/storage-objects/11/content", headers=H)
    assert r.status_code == 200 and r.content == BYTES and r.headers["x-content-sha256"] == hashlib.sha256(BYTES).hexdigest()
    assert c.get("/storage-objects/12", headers=H).status_code == 404
    assert c.get("/storage-objects/12/content", headers=H).status_code == 404
    assert c.get("/storage-objects/0", headers=H).status_code == 400


def test_비공개_판의_파일은_주인이_아니면_403_주인이면_200(sb):
    build, _ = sb
    private = {5: _vis("private")}
    r = build(details=private, owner=3).get("/storage-objects/11/content", headers=H)
    assert (r.status_code, r.json()["error"]["code"]) == (403, "registration.not_owner")
    assert build(details=private, owner=7).get("/storage-objects/11/content", headers=H).status_code == 200
    # 버킷 · 열쇠로 받기도 같은 규칙
    assert build(details=private, owner=3).get("/storage/buckets/bkt/object?key=sha256/m", headers=H).status_code == 403
    assert build(details=private, owner=7).get("/storage/buckets/bkt/object?key=sha256/m", headers=H).status_code == 200


def test_같은_객체를_쓰는_판_중_하나라도_공개면_받는다(sb):
    build, _ = sb
    refs = [_ref(ref_id=5, mv=5), _ref(tbl="dataset_version", ref_id=8, mv=6, kind="dataset")]
    c = build(refs=refs, details={5: _vis("private"), 6: _vis("public")}, owner=3)
    assert c.get("/storage-objects/11/content", headers=H).status_code == 200


def test_어느_판도_쓰지_않는_객체는_올린_사람만(sb):
    build, _ = sb
    assert build(objects=[_row(creator=3)], refs=[]).get("/storage-objects/11/content", headers=H).status_code == 403
    assert build(objects=[_row(creator=7)], refs=[]).get("/storage-objects/11/content", headers=H).status_code == 200
    # 데이터셋 판이 어느 등록에도 묶이지 않은 것(model_version_id 없음)도 같다
    assert build(objects=[_row(creator=3)], refs=[_ref(tbl="dataset_version", mv=None, kind="dataset")]).get(
        "/storage-objects/11/content", headers=H).status_code == 403


def test_DB_행이_없는_열쇠는_받지_않는다(sb):
    build, _ = sb
    r = build().get("/storage/buckets/bkt/object?key=sha256/none", headers=H)
    assert (r.status_code, r.json()["error"]["code"]) == (404, "storage.not_found")
    assert build().get("/storage/buckets/bkt/object", headers=H).status_code == 400


def test_버킷_목록과_버킷_안_객체_목록(sb):
    build, _ = sb
    c = build()
    body = c.get("/storage/buckets", headers=H).json()
    assert body["items"] == [
        {"name": "bkt", "created_at": "2026-12-08T12:00:00+00:00", "object_count": 1, "size_bytes": 1500, "truncated": False},
        {"name": "aas-datasets", "created_at": None, "object_count": 0, "size_bytes": 0, "truncated": False}]
    listing = c.get("/storage/buckets/bkt/objects?prefix=sha256/&limit=2", headers=H).json()
    assert listing["bucket"] == "bkt" and listing["prefix"] == "sha256/" and listing["truncated"] is True
    assert listing["items"] == [{"key": "sha256/k1", "size_bytes": 1, "last_modified": "2026-12-08T12:00:00+00:00", "storage_object_id": 1},
                                {"key": "sha256/k2", "size_bytes": 2, "last_modified": "2026-12-08T12:00:00+00:00", "storage_object_id": 2}]


# ── 목록도 공개 범위로 거른다(a8 12-08) ──
def test_비공개_판의_객체는_다른_사람_목록에서_빠지고_주인에게는_보인다(sb):
    build, _ = sb
    private = {5: _vis("private")}
    assert build(details=private, owner=3).get("/storage-objects", headers=H).json()["items"] == []
    assert [x["storage_object_id"] for x in build(details=private, owner=7).get("/storage-objects", headers=H).json()["items"]] == [11]
    # 한 객체 읽기도 — 볼 수 없으면 있는지도 알리지 않는다(404)
    r = build(details=private, owner=3).get("/storage-objects/11", headers=H)
    assert (r.status_code, r.json()["error"]["code"]) == (404, "storage.not_found")
    assert build(details=private, owner=7).get("/storage-objects/11", headers=H).status_code == 200


def test_쓰는_판이_없는_객체는_올린_사람_목록에만(sb):
    build, _ = sb
    objects = [_row(oid=11, creator=3), _row(oid=12, key="sha256/x", creator=7)]
    items = build(objects=objects, refs=[]).get("/storage-objects", headers=H).json()["items"]
    assert [x["storage_object_id"] for x in items] == [12]


def test_버킷_안_목록도_거르고_잘림은_거르기_전_셈이다(sb):
    build, _ = sb
    listing = build(details={5: _vis("private")}, owner=3).get("/storage/buckets/bkt/objects?limit=2", headers=H).json()
    assert listing["items"] == [] and listing["truncated"] is True
    assert len(build(details={5: _vis("private")}, owner=7).get("/storage/buckets/bkt/objects?limit=2", headers=H).json()["items"]) == 2


def test_같은_판은_한_요청에서_한_번만_판정한다(sb):
    build, _ = sb
    asked = []
    c = build(objects=[_row(oid=i, key=f"k{i}") for i in range(1, 6)], refs=[_ref(oid=i) for i in range(1, 6)])
    deps = main._state["deps"]
    original = deps.download_target
    main._state["deps"] = __import__("dataclasses").replace(deps, download_target=lambda v, k: asked.append(v) or original(v, k))
    assert len(c.get("/storage-objects", headers=H).json()["items"]) == 5
    assert asked == [5]
