# 카드 0161: AASX 출처 셋(aasx_source · aasx_sha256 · hub_attachments)을 등록 행(details._registry)에 남기고, 한 건 읽기가 돌려준다.
# 가짜 deps 로 행 쓰기 인자를 본다. 진짜 DB 의 jsonb 읽기(SQL)는 통합 시험 몫(AAS_TEST_DATABASE_URL 이 있어야 돈다).
import dataclasses
import hashlib
import json

from fastapi.testclient import TestClient

from app import main
from app.db_read import _source_fields
from app.register import AasxRef, BundleInfo, Deps, register_model
from tests.test_hub_attachments import CSV
from tests.test_register import HEADERS, Spy, _aasx_with_dataset, _cols, _make_aasx, api  # noqa: F401  (api: 픽스처)


def _register(spy: Spy, cols, tmp_path, ref: AasxRef) -> dict:
    bundle_path = tmp_path / "bundle.zip"
    bundle_path.write_bytes(b"zipbytes")
    deps = Deps(spy, spy, spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists,
                hub_environment_columns=lambda key, include_deleted=False: cols)
    bundle = BundleInfo(str(bundle_path), hashlib.sha256(b"zipbytes").hexdigest(), 8, "model.zip")
    return register_model(deps, bundle, actor_id=7, aasx_ref=ref, name="모델", task_type="classification", python_version=None)


def _stored(spy: Spy) -> dict:
    return spy.rows[0]["columns"]["details"]["_registry"]


def test_거울만_한_등록은_출처_mirror_와_포장_해시를_남기고_첨부_셈은_None(tmp_path):
    spy = Spy()
    res = _register(spy, _cols(_make_aasx(tmp_path)), tmp_path, AasxRef("mirror", "42"))
    assert _stored(spy) == {"aasx_source": "mirror", "aasx_sha256": spy.rows[0]["aasx"].content_hash, "hub_attachments": None}
    assert (res["aasx_source"], res["aasx_sha256"], res["hub_attachments"]) == (
        _stored(spy)["aasx_source"], _stored(spy)["aasx_sha256"], None)


def test_거울과_Hub_첨부를_합친_등록은_mirror_hub_와_셈과_까닭_낱말만_남긴다(tmp_path):
    src = _aasx_with_dataset(tmp_path, CSV)
    spy = Spy(src)
    res = _register(spy, _cols(src), tmp_path, AasxRef("hub", "42"))
    stored = _stored(spy)
    assert stored["aasx_source"] == "mirror+hub" and stored["aasx_sha256"] == spy.rows[0]["aasx"].content_hash
    assert stored["hub_attachments"] == res["hub_attachments"] == {"packed": 1, "unmatched": 0, "unmatched_reasons": {}}
    assert set(stored["hub_attachments"]) == {"packed", "unmatched", "unmatched_reasons"}  # 이름 · 셸 id 칸이 없다


def test_올린_AASX_등록은_출처_upload_와_올린_파일_해시를_남긴다(tmp_path):
    src = _make_aasx(tmp_path)
    data = open(src, "rb").read()
    digest = hashlib.sha256(data).hexdigest()
    spy = Spy()
    spy.blobs[f"sha256/{digest}"] = data
    _register(spy, None, tmp_path, AasxRef("upload", digest))
    assert _stored(spy) == {"aasx_source": "upload", "aasx_sha256": digest, "hub_attachments": None}


def test_행에는_담은_첨부의_파일_이름만_남고_경로도_셸_id도_들어가지_않는다(tmp_path):
    # 0258 에서 바뀜(전: 이름도 남기지 않음) — 등록 결과 화면이 담은 첨부 이름을 보인다. 셈 칸(hub_attachments)에는 여전히 셈뿐
    src = _aasx_with_dataset(tmp_path, CSV)
    spy = Spy(src)
    res = _register(spy, _cols(src), tmp_path, AasxRef("hub", "42"))
    stored = _stored(spy)
    assert stored["hub_attachment_names"] == res["hub_attachment_names"] == ["a.csv"]
    text = json.dumps({k: v for k, v in stored.items() if k != "hub_attachment_names"}, ensure_ascii=False)
    assert "a.csv" not in text and "urn:test:shell" not in json.dumps(stored, ensure_ascii=False)
    assert "/aasx/" not in json.dumps(stored["hub_attachment_names"])  # 경로 없이 이름만


def test_화면값이_있어도_기존_registry_칸을_지우지_않고_셋을_더한다(tmp_path):
    spy = Spy()
    bundle_path = tmp_path / "bundle.zip"
    bundle_path.write_bytes(b"zipbytes")
    deps = Deps(spy, spy, spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists,
                hub_environment_columns=lambda key, include_deleted=False: _cols(_make_aasx(tmp_path)))
    bundle = BundleInfo(str(bundle_path), hashlib.sha256(b"zipbytes").hexdigest(), 8, "model.zip")
    register_model(deps, bundle, actor_id=7, aasx_ref=AasxRef("mirror", "42"), name="모델", task_type="classification", python_version="3.12")
    reg = _stored(spy)
    assert reg["python_version"] == {"value": "3.12", "source": "screen"} and reg["aasx_source"] == "mirror"


# ---- 읽기 ----

def test_행에서_셋을_꺼내고_옛_행_모르는_꼴은_모두_None(tmp_path):
    full = {"aasx_source": "mirror+hub", "aasx_sha256": "a" * 64,
            "hub_attachments": {"packed": 2, "unmatched": 1, "unmatched_reasons": {"not_in_hub_aasx": 1}},
            "hub_attachment_names": ["logo.png", "주석.xlsx"]}
    assert _source_fields(full) == full
    assert _source_fields({**full, "hub_attachment_names": ["a", 3, None]})["hub_attachment_names"] == ["a"]  # 글만
    none = {"aasx_source": None, "aasx_sha256": None, "hub_attachments": None, "hub_attachment_names": None}
    for old in (None, {}, {"python_version": {"value": "3.12"}}, "x", [], 3):
        assert _source_fields(old) == none
    only = _source_fields({"aasx_source": "mirror", "aasx_sha256": "b" * 64, "hub_attachments": None})
    assert only == {"aasx_source": "mirror", "aasx_sha256": "b" * 64, "hub_attachments": None, "hub_attachment_names": None}


def test_읽을_때_첨부_셈은_정수와_낱말만_다시_만들어_낸다():
    dirty = {"aasx_source": "mirror+hub", "aasx_sha256": "c" * 64,
             "hub_attachments": {"packed": 1, "unmatched": 2, "unmatched_reasons": {"ambiguous_name": 2, "x": "문자열"}, "names": ["a.csv"]}}
    assert _source_fields(dirty)["hub_attachments"] == {"packed": 1, "unmatched": 2, "unmatched_reasons": {"ambiguous_name": 2}}
    assert _source_fields({"hub_attachments": {"packed": "1", "unmatched": 0}})["hub_attachments"] is None


def test_한_건_응답은_행이_가진_셋을_그대로_돌려준다(api):
    build, _ = api
    build(Spy())
    row = {"ai_model_version_id": 5, "aasx_source": "mirror+hub", "aasx_sha256": "d" * 64,
           "hub_attachments": {"packed": 1, "unmatched": 0, "unmatched_reasons": {}}}
    old = {"ai_model_version_id": 6, "aasx_source": None, "aasx_sha256": None, "hub_attachments": None}
    deps = main._state["deps"]
    main._state["deps"] = dataclasses.replace(deps, get_registration=lambda v: {5: row, 6: old}.get(v))
    client = TestClient(main.app)
    assert client.get("/model-registrations/5", headers=HEADERS).json() == row
    r = client.get("/model-registrations/6", headers=HEADERS)
    assert r.status_code == 200 and r.json() == old
