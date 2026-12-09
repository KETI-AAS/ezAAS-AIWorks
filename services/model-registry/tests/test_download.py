# 파일 내려받기(0221 A4) — 경로 · 순서 · 공개 범위 규칙 · 머리글. 가짜 저장소 · 가짜 읽기. 진짜 SQL 은 tests/integration/test_dataset_file_db.py 가 본다.
import hashlib
from urllib.parse import unquote

import pytest
from fastapi.testclient import TestClient

from app import catalog_view as cv
from app import main
from app.download import content_disposition
from app.register import Deps
from app.settings import Settings
from app.store import StoreUnavailable

H = {"X-Actor-User-Id": "7"}
MODEL_BYTES = b"M" * 2500
DATASET_BYTES = "열,값\n1,2\n".encode() * 100

ANN_BYTES = b"PK" + b"A" * 700  # 주석 파일(0258) — 저장소는 내용을 보지 않는다
ANN_SHA = hashlib.sha256(ANN_BYTES).hexdigest()
ANN_NOTE = {"file": "/aasx/files/tmp-ann.xlsx", "name": "tmp-ann.xlsx", "format": "xlsx", "size_bytes": len(ANN_BYTES), "sha256": ANN_SHA}

class FakeStore:
    def __init__(self, bucket, blobs, down=False):
        self.bucket, self.blobs, self.down = bucket, blobs, down

    def open_stream(self, key):
        if self.down:
            raise StoreUnavailable("EndpointConnectionError")
        data = self.blobs.get(key)
        if data is None:
            return None
        return len(data), (data[i:i + 1000] for i in range(0, len(data), 1000))  # 덩어리로 흘린다


def _obj(bucket, key, name, data, ctype):
    return {"storage_object_id": 1, "bucket_name": bucket, "object_key": key, "file_name": name, "content_type": ctype,
            "content_hash": hashlib.sha256(data).hexdigest(), "size_bytes": len(data)}


def _details(model_vis=None, card_vis=None):
    reg = {}
    if model_vis:
        reg["visibility"] = {"value": model_vis, "source": "user", "actor": 7}
    if card_vis:
        reg["dataset_card"] = {"visibility": card_vis}
    return {"_registry": reg}


@pytest.fixture
def dl():
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 100)

    def build(details=None, owner=7, model_obj="default", dataset_obj="default", down=None, known=(5,), annotation="default"):
        model_store = FakeStore("bkt", {"sha256/m": MODEL_BYTES, f"sha256/{ANN_SHA}": ANN_BYTES}, down=down == "model")
        dataset_store = FakeStore("aas-datasets", {"sha256/d": DATASET_BYTES}, down=down == "dataset")
        objects = {"model": _obj("bkt", "sha256/m", "model.zip", MODEL_BYTES, "application/zip") if model_obj == "default" else model_obj,
                   "dataset": _obj("aas-datasets", "sha256/d", "학습 데이터셋.csv", DATASET_BYTES, "text/csv") if dataset_obj == "default" else dataset_obj}
        main._state["deps"] = Deps(
            model_store, None, None, None, "postgresql://x", "bkt", lambda a: True, dataset_store=dataset_store,
            registration_owner=lambda vid: owner,
            download_target=lambda vid, kind: {"first_details": details if details is not None else _details(), "object": objects.get(kind),
                                               "annotation": ANN_NOTE if annotation == "default" else annotation} if vid in known else None)
        return TestClient(main.app)

    yield build
    main._state.clear()


def test_모델_파일은_200으로_흘려_받고_지문_크기_종류_머리글이_맞다(dl):
    r = dl().get("/model-registrations/5/files/model", headers=H)
    assert r.status_code == 200 and r.content == MODEL_BYTES
    assert hashlib.sha256(r.content).hexdigest() == r.headers["x-content-sha256"]
    assert (r.headers["content-length"], r.headers["content-type"]) == (str(len(MODEL_BYTES)), "application/zip")
    assert r.headers["content-disposition"] == "attachment; filename=\"model.zip\"; filename*=UTF-8''model.zip"


def test_데이터셋_파일은_200이고_한글_파일_이름은_filename_별표_퍼센트_인코딩과_ASCII_대체가_함께_간다(dl):
    r = dl().get("/model-registrations/5/files/dataset", headers=H)
    assert r.status_code == 200 and r.content == DATASET_BYTES and r.headers["content-type"].startswith("text/csv")
    assert hashlib.sha256(r.content).hexdigest() == r.headers["x-content-sha256"]
    cd = r.headers["content-disposition"]
    assert cd.startswith('attachment; filename="')  and "filename*=UTF-8''" in cd and cd.isascii()
    assert unquote(cd.split("filename*=UTF-8''")[1], encoding="utf-8") == "학습 데이터셋.csv"
    assert 'filename="download.csv"' in cd  # 한글 · 빈칸은 밑줄, 영숫자가 하나도 안 남으면 download + 확장자
    assert content_disposition('a"b c.csv') == "attachment; filename=\"a_b_c.csv\"; filename*=UTF-8''a%22b%20c.csv"


def test_없는_것들은_404다_판_없음_데이터셋_파일_없음_저장소에_객체_없음(dl):
    c = dl(dataset_obj=None)
    r = c.get("/model-registrations/99/files/model", headers=H)
    assert (r.status_code, r.json()["error"]["code"]) == (404, "registration.not_found")
    r = c.get("/model-registrations/5/files/dataset", headers=H)
    assert (r.status_code, r.json()["error"]["code"]) == (404, "registration.no_dataset_file")
    r = dl(model_obj=_obj("bkt", "sha256/없음", "m.zip", b"x", "application/zip")).get("/model-registrations/5/files/model", headers=H)
    assert (r.status_code, r.json()["error"]["code"]) == (404, "registration.file_missing")
    r = dl(model_obj=_obj("다른-버킷", "sha256/m", "m.zip", b"x", None)).get("/model-registrations/5/files/model", headers=H)
    assert (r.status_code, r.json()["error"]["code"]) == (404, "registration.file_missing")  # 우리 버킷이 아니면 열지 않는다


def test_비공개는_등록한_사람이_아니면_403이고_주인이면_200이다(dl):
    private = _details(model_vis="private")
    r = dl(details=private, owner=3).get("/model-registrations/5/files/model", headers=H)  # 요청자 7, 주인 3
    assert (r.status_code, r.json()["error"]["code"]) == (403, "registration.not_owner")
    assert dl(details=private, owner=3).get("/model-registrations/5/files/dataset", headers=H).status_code == 403  # 데이터셋은 모델 값을 따른다
    assert dl(details=private, owner=7).get("/model-registrations/5/files/model", headers=H).status_code == 200
    assert dl(details=private, owner=None).get("/model-registrations/5/files/model", headers=H).status_code == 403  # 주인을 알 수 없으면 막는다
    for d in (_details(model_vis="public"), {}, None):  # 공개 · 값 없는 옛 등록은 누구나
        assert dl(details=d if d is not None else {}, owner=3).get("/model-registrations/5/files/model", headers=H).status_code == 200


def test_데이터셋_파일은_dataset_card_공개_범위를_먼저_따르고_없으면_모델_값을_쓴다(dl):
    c = dl(details=_details(model_vis="private", card_vis="public"), owner=3)
    assert c.get("/model-registrations/5/files/dataset", headers=H).status_code == 200  # 카드가 공개
    assert c.get("/model-registrations/5/files/model", headers=H).status_code == 403  # 모델은 비공개
    c = dl(details=_details(model_vis="public", card_vis="private"), owner=3)
    assert c.get("/model-registrations/5/files/dataset", headers=H).status_code == 403
    assert c.get("/model-registrations/5/files/model", headers=H).status_code == 200


def test_저장소가_멈추면_503이고_다시_해_볼_수_있다(dl):
    r = dl(down="model").get("/model-registrations/5/files/model", headers=H)
    assert (r.status_code, r.json()["error"]["code"], r.headers["retry-after"]) == (503, "registration.store_unavailable", "5")
    assert dl(down="dataset").get("/model-registrations/5/files/dataset", headers=H).status_code == 503


def test_종류_판_번호_행위자가_틀리면_400이고_저장소를_부르지_않는다(dl):
    c = dl()
    for path in ("/model-registrations/5/files/zip", "/model-registrations/0/files/model", "/model-registrations/x/files/model"):
        r = c.get(path, headers=H)
        assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.bad_request"), path
    assert c.get("/model-registrations/5/files/model").status_code == 400  # 행위자 머리글 없음


def test_상세의_판마다_files_블록에_두_파일_정보가_있고_없으면_None이다():
    T = None
    both = {"ai_model_version_id": 2, "version": "1", "created_at": T, "details": {}, "model_file_name": "model.zip",
            "model_file_size": 10, "model_file_sha256": "a" * 64, "dataset_file_name": "d.parquet", "dataset_file_size": 20,
            "dataset_file_sha256": "b" * 64, "dataset_file_format": "parquet"}
    old = {"ai_model_version_id": 1, "version": "0", "created_at": T, "details": {}, "model_file_name": "model.zip",
           "model_file_size": 5, "model_file_sha256": "c" * 64, "dataset_file_name": None, "dataset_file_size": None,
           "dataset_file_sha256": None, "dataset_file_format": None}
    assert cv._version_brief(both)["files"] == {"model": {"name": "model.zip", "size_bytes": 10, "sha256": "a" * 64},
                                                "dataset": {"name": "d.parquet", "size_bytes": 20, "sha256": "b" * 64, "format": "parquet"}}
    assert cv._version_brief(old)["files"]["dataset"] is None
    odd = {**both, "dataset_file_format": None}  # object_type 이 비면 other
    assert cv._version_brief(odd)["files"]["dataset"]["format"] == "other"
    assert cv._version_brief({"ai_model_version_id": 3, "version": "1", "created_at": T})["files"] == {"model": None, "dataset": None}


def test_주석_파일은_가린_꼴의_형식으로_흘려_받고_nosniff_다(dl):
    # 0258: AAS 의 형식 표시(text/plain)가 아니라 등록이 내용으로 가린 꼴(xlsx)의 형식으로 낸다
    r = dl().get("/model-registrations/5/files/annotation", headers=H)
    assert r.status_code == 200 and r.content == ANN_BYTES
    assert r.headers["content-type"] == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    assert (r.headers["x-content-sha256"], r.headers["x-content-type-options"]) == (ANN_SHA, "nosniff")
    assert r.headers["content-disposition"] == "attachment; filename=\"tmp-ann.xlsx\"; filename*=UTF-8''tmp-ann.xlsx"
    r = dl(annotation={**ANN_NOTE, "format": None}).get("/model-registrations/5/files/annotation", headers=H)
    assert r.status_code == 200 and r.headers["content-type"] == "application/octet-stream"  # 못 가린 꼴


def test_주석_파일이_없으면_404_no_annotation_file_이고_공개_범위는_데이터셋_카드를_따른다(dl):
    for note in (None, {"file": "/a.xlsx", "issue": "annotation_file_missing"}, {**ANN_NOTE, "sha256": "../x"},
                 {**ANN_NOTE, "name": ""}, "글"):
        r = dl(annotation=note).get("/model-registrations/5/files/annotation", headers=H)
        assert (r.status_code, r.json()["error"]["code"]) == (404, "registration.no_annotation_file"), note
    r = dl(annotation={**ANN_NOTE, "sha256": "0" * 64}).get("/model-registrations/5/files/annotation", headers=H)
    assert (r.status_code, r.json()["error"]["code"]) == (404, "registration.file_missing")  # 저장소에 없음
    c = dl(details=_details(model_vis="private", card_vis="public"), owner=3)
    assert c.get("/model-registrations/5/files/annotation", headers=H).status_code == 200
    c = dl(details=_details(model_vis="public", card_vis="private"), owner=3)
    assert c.get("/model-registrations/5/files/annotation", headers=H).status_code == 403
    r = dl().get("/model-registrations/5/files/aasx", headers=H)
    assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.bad_request")
