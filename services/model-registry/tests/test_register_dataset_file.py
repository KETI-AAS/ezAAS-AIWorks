# 등록 잇기(0221 A3): 머리글 셋 → 데이터셋 파일 확인 → 행 인자. 가짜 저장소 · 가짜 행 쓰기.
# 판 다시 쓰기 · 새 판 ` (2)` · storage 칸은 진짜 DB 로 tests/integration/test_dataset_file_db.py 가 본다.
import hashlib
import io
import json
import zipfile
from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient

from app import dataset_summary, main
from app.db import DatasetFileRef
from app.register import Deps
from app.settings import Settings
from app.store import StoreUnavailable
from tests.test_register import HEADERS, Spy, _cols, _inference_header, _make_aasx

SHA = "ab" * 32
KEY = f"sha256/{SHA}"
FILE_HEADERS = {**HEADERS, "X-Dataset-Sha256": SHA, "X-Dataset-Detail-Type": "%ED%91%9C%ED%98%95", "X-Dataset-Task": "%EB%B6%88%EB%9F%89%20%ED%83%90%EC%A7%80"}


class FakeDatasetStore:
    bucket = "aas-datasets"

    def __init__(self, sizes=None, down=False, notes=None):
        self.sizes, self.down, self.stats = sizes if sizes is not None else {KEY: 10}, down, []
        self.notes = notes or {}  # 요약 json(0234)

    def open_stream(self, key):
        return (len(self.notes[key]), iter([self.notes[key]])) if key in self.notes else None

    def stat(self, key):
        self.stats.append(key)
        if self.down:
            raise StoreUnavailable("EndpointConnectionError")
        return self.sizes.get(key)


@pytest.fixture
def reg(tmp_path):
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 100_000)

    def build(store=None, objects=None, link=None, mark=None):
        spy = Spy(_make_aasx(tmp_path))
        store = store or FakeDatasetStore()
        rows = {("aas-datasets", KEY): 41} if objects is None else objects
        main._state["deps"] = Deps(
            spy, spy, spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists,
            hub_environment_columns=lambda key, include_deleted=False: _cols(spy.aasx_path),
            dataset_store=store, find_dataset_object=lambda bucket, key: rows.get((bucket, key)),
            link_training_dataset=link, mark_link_failed=mark)
        return TestClient(main.app), spy, store

    yield build
    main._state.clear()


def test_머리글_셋이_오면_행에_파일_자리가_가고_화면값은_dataset_screen_에_남고_판_metadata_에는_없다(reg):
    c, spy, _ = reg()
    r = c.post("/model-registrations", content=b"zip", headers=FILE_HEADERS)
    assert r.status_code == 201
    kw = spy.rows[0]
    assert kw["dataset_file"] == DatasetFileRef(41, "aas-datasets", KEY)
    assert kw["columns"]["details"]["_registry"]["dataset_screen"] == {"detail_type": "표형"}  # X-Dataset-Task 는 보내도 읽지 않는다
    assert "dataset_screen" not in str(kw["dataset"].metadata)  # 넣으면 판 다시 쓰기 판정이 바뀐다


def test_저장소에_없는_지문은_400_dataset_file_not_uploaded_이고_아무것도_올리지_쓰지_않는다(reg):
    c, spy, store = reg(store=FakeDatasetStore(sizes={}))
    r = c.post("/model-registrations", content=b"zip", headers=FILE_HEADERS)
    assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.dataset_file_not_uploaded")
    assert spy.untouched() and store.stats == [KEY]


def test_행이_없는_지문도_400이다_저장소에만_있고_올리기_행이_없는_경우(reg):
    c, spy, _ = reg(objects={})
    r = c.post("/model-registrations", content=b"zip", headers=FILE_HEADERS)
    assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.dataset_file_not_uploaded")
    assert spy.untouched()


def test_저장소가_멈추면_503이고_행을_쓰지_않는다(reg):
    c, spy, _ = reg(store=FakeDatasetStore(down=True))
    r = c.post("/model-registrations", content=b"zip", headers=FILE_HEADERS)
    assert (r.status_code, r.json()["error"]["code"]) == (503, "registration.store_unavailable")
    assert spy.untouched()


def test_머리글이_없으면_지금과_같다_저장소를_보지_않고_파일_자리도_dataset_screen_도_없다(reg):
    c, spy, store = reg()
    assert c.post("/model-registrations", content=b"zip", headers=HEADERS).status_code == 201
    kw = spy.rows[0]
    assert kw["dataset_file"] is None and "dataset_screen" not in kw["columns"]["details"]["_registry"] and not store.stats


def test_세부_유형만_있어도_dataset_screen_은_남고_파일_없이도_된다(reg):
    c, spy, _ = reg()
    assert c.post("/model-registrations", content=b"zip", headers={**HEADERS, "X-Dataset-Detail-Type": quote("표형")}).status_code == 201
    assert spy.rows[0]["columns"]["details"]["_registry"]["dataset_screen"] == {"detail_type": "표형"}
    assert spy.rows[0]["dataset_file"] is None


def test_X_Dataset_Task_머리글은_보내도_읽지_않는다_실패도_저장도_없다(reg):
    # 옛 화면이 아직 보내도 된다 — 데이터셋 적용 과제는 화면 A4 답(X-Inference-Fields.problem) 하나
    c, spy, _ = reg()
    assert c.post("/model-registrations", content=b"zip", headers={**HEADERS, "X-Dataset-Task": quote("분류")}).status_code == 201
    assert "dataset_screen" not in spy.rows[0]["columns"]["details"]["_registry"] and "분류" not in str(spy.rows[0])
    c, spy, _ = reg()
    both = {**HEADERS, "X-Dataset-Task": quote("분류"), "X-Dataset-Detail-Type": quote("표형")}
    assert c.post("/model-registrations", content=b"zip", headers=both).status_code == 201
    assert spy.rows[0]["columns"]["details"]["_registry"]["dataset_screen"] == {"detail_type": "표형"}


def test_지문_꼴이_틀리면_400_bad_request_이다(reg):
    c, spy, _ = reg()
    for bad in ("AB" * 32, "ab" * 31, "zz" * 32):
        r = c.post("/model-registrations", content=b"zip", headers={**HEADERS, "X-Dataset-Sha256": bad})
        assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.bad_request")
    assert spy.untouched()


# ---- 학습 데이터셋 잇기(0245): 열 대조 → 사슬 쓰기. 쓰기 SQL 은 tests/integration/test_training_dataset_db.py ----

def _note(names, fmt="csv"):
    """올리기가 남기는 요약 json(summary/<지문>.json)."""
    body = {"format": fmt, "status": "read", "rows": 7, "columns": len(names), "column_names": names, "reader": dataset_summary.READER}
    return {f"summary/{SHA}.json": json.dumps(body).encode()}


def _bundle(*features):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("reference/input.json", json.dumps([{f: 1 for f in features}]))
    return buf.getvalue()


LINK_HEADERS = {**FILE_HEADERS, "X-Inference-Fields": _inference_header()}  # 타깃 열 y


class Linker:
    def __init__(self, fail=False):
        self.calls, self.fail = [], fail

    def __call__(self, **kw):
        self.calls.append(kw)
        if self.fail:
            raise RuntimeError("SECRET-VALUE")
        return {"state": "linked", "legacy_dataset_id": 11, "dataset_build_id": 12, "ai_ready_dataset_id": 13, "storage_object_id": 41}


def test_열이_입력_칸_더하기_타깃과_같으면_사슬을_한_번_잇고_응답에_번호를_싣는다(reg):
    link = Linker()
    c, spy, _ = reg(store=FakeDatasetStore(notes=_note(["y", "x1", "x2"])), link=link)
    r = c.post("/model-registrations", content=_bundle("x1", "x2"), headers=LINK_HEADERS)
    assert r.status_code == 201
    assert r.json()["training_dataset"] == {"state": "linked", "legacy_dataset_id": 11, "dataset_build_id": 12,
                                            "ai_ready_dataset_id": 13, "storage_object_id": 41}
    assert link.calls == [{
        "version_id": 2, "storage_object_id": 41, "actor_id": 7, "name": "urn:test:dataset:1", "version_label": "1.0-abc",
        "record_count": 7, "column_count": 3, "source_uri": f"registry:dataset-upload/{SHA}"}]
    assert "training_dataset" not in spy.rows[0]["columns"]["details"]["_registry"]  # 번호는 잇고 나서 db 가 적는다


def test_잇다가_실패해도_등록은_끝나고_응답은_link_failed_이며_로그에_값이_없다(reg, caplog):
    link = Linker(fail=True)
    c, spy, _ = reg(store=FakeDatasetStore(notes=_note(["y", "x1"])), link=link)
    r = c.post("/model-registrations", content=_bundle("x1"), headers=LINK_HEADERS)
    assert r.status_code == 201 and r.json()["ai_model_version_id"] == 2
    assert r.json()["training_dataset"] == {"state": "link_failed"} and len(link.calls) == 1
    assert "RuntimeError" in caplog.text and "SECRET-VALUE" not in caplog.text


def test_잇기_실패는_판에_표시를_한_번_남기고_성공하면_남기지_않는다(reg):
    marked = []
    for fail, want in ((True, [2]), (False, [])):
        marked.clear()
        c, _, _ = reg(store=FakeDatasetStore(notes=_note(["y", "x1"])), link=Linker(fail=fail), mark=marked.append)
        assert c.post("/model-registrations", content=_bundle("x1"), headers=LINK_HEADERS).status_code == 201
        assert marked == want


def test_실패_표시_쓰기마저_실패해도_등록은_201_link_failed_이고_로그에는_종류만_남는다(reg, caplog):
    def mark(version_id):
        raise ConnectionError("SECRET-DSN")

    c, _, _ = reg(store=FakeDatasetStore(notes=_note(["y", "x1"])), link=Linker(fail=True), mark=mark)
    r = c.post("/model-registrations", content=_bundle("x1"), headers=LINK_HEADERS)
    assert r.status_code == 201 and r.json()["training_dataset"] == {"state": "link_failed"}
    assert "ConnectionError" in caplog.text and "SECRET" not in caplog.text


def test_열이_어긋나면_잇지_않고_까닭을_행과_응답에_남긴다(reg):
    link = Linker()
    c, spy, _ = reg(store=FakeDatasetStore(notes=_note(["y", "x1", "z"])), link=link)
    r = c.post("/model-registrations", content=_bundle("x1", "x2"), headers=LINK_HEADERS)
    want = {"state": "column_mismatch", "missing": ["x2"], "extra": ["z"]}
    assert r.status_code == 201 and r.json()["training_dataset"] == want and not link.calls
    assert spy.rows[0]["columns"]["details"]["_registry"]["training_dataset"] == want


def test_요약이_없으면_not_linked_summary_missing_이다(reg):
    link = Linker()
    c, spy, _ = reg(link=link)
    r = c.post("/model-registrations", content=_bundle("x1"), headers=LINK_HEADERS)
    want = {"state": "not_linked", "reason": "summary_missing"}
    assert r.json()["training_dataset"] == want and not link.calls
    assert spy.rows[0]["columns"]["details"]["_registry"]["training_dataset"] == want


def test_잇는_길이_연결돼_있지_않으면_not_wired_이고_등록은_된다(reg):
    c, spy, _ = reg(store=FakeDatasetStore(notes=_note(["y", "x1"])))
    r = c.post("/model-registrations", content=_bundle("x1"), headers=LINK_HEADERS)
    assert r.status_code == 201 and r.json()["training_dataset"] == {"state": "not_linked", "reason": "not_wired"}


def test_데이터셋_파일이_없으면_잇기를_보지_않고_training_dataset_은_None이다(reg):
    link = Linker()
    c, spy, _ = reg(store=FakeDatasetStore(notes=_note(["y", "x1"])), link=link)
    r = c.post("/model-registrations", content=_bundle("x1"), headers={**HEADERS, "X-Inference-Fields": _inference_header()})
    assert r.status_code == 201 and r.json()["training_dataset"] is None and not link.calls
    assert "training_dataset" not in spy.rows[0]["columns"]["details"]["_registry"]


def test_바탕_모델_머리글은_행의_details_에_닿고_제어_문자면_아무것도_쓰지_않고_400(reg):
    c, spy, _ = reg()
    r = c.post("/model-registrations", content=b"zip", headers={**FILE_HEADERS, "X-Base-Model": quote("바탕 모델 가")})
    assert r.status_code == 201
    assert spy.rows[0]["columns"]["details"]["_registry"]["base_model"] == {"value": "바탕 모델 가", "source": "screen"}
    c2, spy2, _ = reg()
    bad = c2.post("/model-registrations", content=b"zip", headers={**FILE_HEADERS, "X-Base-Model": quote("가\n나")})
    assert (bad.status_code, bad.json()["error"]["code"]) == (400, "registration.bad_request") and spy2.untouched()
