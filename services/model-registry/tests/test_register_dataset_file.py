# 등록 잇기(0221 A3): 머리글 셋 → 데이터셋 파일 확인 → 행 인자. 가짜 저장소 · 가짜 행 쓰기.
# 판 다시 쓰기 · 새 판 ` (2)` · storage 칸은 진짜 DB 로 tests/integration/test_dataset_file_db.py 가 본다.
import hashlib

from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient

from app import main
from app.db import DatasetFileRef
from app.register import Deps
from app.settings import Settings
from app.store import StoreUnavailable
from tests.test_register import HEADERS, Spy, _cols, _make_aasx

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
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 100)

    def build(store=None, objects=None):
        spy = Spy(_make_aasx(tmp_path))
        store = store or FakeDatasetStore()
        rows = {("aas-datasets", KEY): 41} if objects is None else objects
        main._state["deps"] = Deps(
            spy, spy, spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists,
            hub_environment_columns=lambda key, include_deleted=False: _cols(spy.aasx_path),
            dataset_store=store, find_dataset_object=lambda bucket, key: rows.get((bucket, key)))
        return TestClient(main.app), spy, store

    yield build
    main._state.clear()


def test_머리글_셋이_오면_행에_파일_자리가_가고_화면값은_dataset_screen_에_남고_판_metadata_에는_없다(reg):
    c, spy, _ = reg()
    r = c.post("/model-registrations", content=b"zip", headers=FILE_HEADERS)
    assert r.status_code == 201
    kw = spy.rows[0]
    assert kw["dataset_file"] == DatasetFileRef(41, "aas-datasets", KEY)
    assert kw["columns"]["details"]["_registry"]["dataset_screen"] == {"detail_type": "표형", "task": "불량 탐지"}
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


@pytest.mark.parametrize("only", [("X-Dataset-Detail-Type", "표형", {"detail_type": "표형", "task": None}),
                                  ("X-Dataset-Task", "분류", {"detail_type": None, "task": "분류"})])
def test_세부_유형이나_적용_과제_하나만_있어도_dataset_screen_은_남고_파일_없이도_된다(reg, only):
    c, spy, _ = reg()
    assert c.post("/model-registrations", content=b"zip", headers={**HEADERS, only[0]: quote(only[1])}).status_code == 201
    assert spy.rows[0]["columns"]["details"]["_registry"]["dataset_screen"] == only[2]
    assert spy.rows[0]["dataset_file"] is None


def test_지문_꼴이_틀리면_400_bad_request_이다(reg):
    c, spy, _ = reg()
    for bad in ("AB" * 32, "ab" * 31, "zz" * 32):
        r = c.post("/model-registrations", content=b"zip", headers={**HEADERS, "X-Dataset-Sha256": bad})
        assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.bad_request")
    assert spy.untouched()
