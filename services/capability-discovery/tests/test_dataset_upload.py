# 데이터셋 파일 올리기(0221 A2) — 경로 · 순서 · 꼴 가름. 가짜 저장소 · 가짜 행 쓰기. 진짜 행 한 벌 시험은 tests/integration/test_dataset_file_db.py.
import hashlib
from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient

from app import main
from app.dataset_file import detect_format
from app.register import Deps
from app.settings import Settings
from app.store import StoreUnavailable

H = {"X-Actor-User-Id": "7"}


class FakeDatasetStore:
    bucket = "aas-datasets"

    def __init__(self, down: bool = False):
        self.blobs, self.uploads, self.down = {}, [], down
        self.notes = {}  # 요약 json(0234)

    def exists(self, key):
        if self.down:
            raise StoreUnavailable("EndpointConnectionError")
        return key in self.blobs

    def open_stream(self, key):
        return (len(self.notes[key]), iter([self.notes[key]])) if key in self.notes else None

    def put_bytes(self, key, data, content_type):
        self.notes[key] = data

    def upload(self, path, key, content_type):
        with open(path, "rb") as f:
            self.blobs[key] = (f.read(), content_type)
        self.uploads.append(key)


class FakeRows:
    """write_dataset_object 의 대역: (버킷, 열쇠)가 같으면 처음 행을 돌려준다."""

    def __init__(self):
        self.rows, self.calls = {}, []

    def __call__(self, ref, object_type, actor):
        self.calls.append((ref, object_type, actor))
        key = (ref.bucket, ref.key)
        self.rows.setdefault(key, {"storage_object_id": len(self.rows) + 1, "file_name": ref.file_name,
                                   "object_type": object_type, "size_bytes": ref.size_bytes})
        return self.rows[key]


@pytest.fixture
def up():
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 100,
                                       dataset_max_bytes=50)

    def build(store=None, rows=None, actors=(7,)):
        store, rows = store or FakeDatasetStore(), rows or FakeRows()
        main._state["deps"] = Deps(None, None, None, None, "postgresql://x", "bkt", lambda a: a in actors,
                                   dataset_store=store, write_dataset_object=rows)
        return TestClient(main.app), store, rows

    yield build
    main._state.clear()


def test_201_응답_다섯_칸과_저장소_열쇠와_꼴과_이름(up):
    c, store, rows = up()
    data = b"a,b\n1,2\n"
    r = c.post("/dataset-uploads", content=data, headers={**H, "X-File-Name": "train.csv", "Content-Type": "text/csv"})
    digest = hashlib.sha256(data).hexdigest()
    assert r.status_code == 201
    assert r.json() == {"sha256": digest, "size_bytes": len(data), "file_name": "train.csv", "format": "csv", "storage_object_id": 1}
    assert store.blobs[f"sha256/{digest}"] == (data, "text/csv")
    assert rows.calls[0][0].bucket == "aas-datasets" and rows.calls[0][0].key == f"sha256/{digest}"


def test_같은_파일을_두_번_올리면_저장소에_한_번만_올리고_처음_행을_돌려준다(up):
    c, store, rows = up()
    first = c.post("/dataset-uploads", content=b"x,y\n1,2\n", headers={**H, "X-File-Name": "a.csv"})
    second = c.post("/dataset-uploads", content=b"x,y\n1,2\n", headers={**H, "X-File-Name": "b.tsv"})
    assert (first.status_code, second.status_code) == (201, 201)
    assert len(store.uploads) == 1 and len(rows.rows) == 1
    assert second.json()["file_name"] == "a.csv" and second.json()["format"] == "csv"  # 처음 올린 이름 · 꼴
    assert second.json()["storage_object_id"] == first.json()["storage_object_id"]


def test_빈_파일은_400_상한을_넘으면_413이고_저장소에_아무것도_올리지_않는다(up):
    c, store, rows = up()
    r = c.post("/dataset-uploads", content=b"", headers=H)
    assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.empty")
    r = c.post("/dataset-uploads", content=b"z" * 51, headers=H)  # 상한 50(설정)
    assert (r.status_code, r.json()["error"]["code"]) == (413, "registration.too_large")
    assert "데이터셋 파일" in r.json()["error"]["message"]
    assert not store.uploads and not rows.calls
    assert c.post("/dataset-uploads", content=b"z" * 50, headers=H).status_code == 201  # 상한과 같으면 받는다


def test_없는_사용자는_403이고_본문을_읽기_전에_멈춘다(up):
    c, store, rows = up(actors=(7,))
    r = c.post("/dataset-uploads", content=b"a,b\n", headers={"X-Actor-User-Id": "9"})
    assert (r.status_code, r.json()["error"]["code"]) == (403, "registration.unknown_actor")
    assert c.post("/dataset-uploads", content=b"a", headers={}).status_code == 400  # 행위자 머리글 없음
    assert not store.uploads and not rows.calls


def test_저장소가_멈추면_503이고_행을_쓰지_않는다(up):
    c, store, rows = up(store=FakeDatasetStore(down=True))
    r = c.post("/dataset-uploads", content=b"a,b\n", headers=H)
    assert (r.status_code, r.json()["error"]["code"], r.headers["retry-after"]) == (503, "registration.store_unavailable", "5")
    assert not rows.calls


@pytest.mark.parametrize("head,name,want", [
    (b"PAR1\x15\x04", "t.csv", "parquet"),          # 첫 바이트가 확장자보다 먼저
    (b"PK\x03\x04rest", "book.xlsx", "xlsx"),
    (b"PK\x03\x04rest", "images.zip", "zip"),
    (b"PK\x05\x06", "BOOK.XLSX", "xlsx"),           # 빈 zip 머리 · 대문자 확장자
    (b"a,b\n", "x.TSV", "tsv"),
    (b"{}\n", "log.jsonl", "json"),
])
def test_꼴_가름_여섯_가지(head, name, want):
    assert detect_format(head, name) == want


def test_확장자도_머리도_모르면_other_이고_올리기_응답에_그_꼴이_실린다(up):
    assert detect_format(b"\x00\x01", "noext") == "other"
    c, _, _ = up()
    r = c.post("/dataset-uploads", content=b"PAR1....", headers={**H, "X-File-Name": "weird.dat"})
    assert r.json()["format"] == "parquet"
    r = c.post("/dataset-uploads", content=b"hello", headers=H)  # X-File-Name 없음 → dataset.bin
    assert (r.json()["file_name"], r.json()["format"]) == ("dataset.bin", "other")


def test_한글_파일_이름은_퍼센트_인코딩을_풀고_경로_글자를_지우고_Content_Type_이상하면_octet_stream(up):
    c, store, rows = up()
    r = c.post("/dataset-uploads", content=b"1,2\n", headers={**H, "X-File-Name": quote("학습/데이터\셋.csv"), "Content-Type": "not a type"})
    assert r.json()["file_name"] == "학습데이터셋.csv" and r.json()["format"] == "csv"
    assert rows.calls[0][0].content_type == "application/octet-stream"
