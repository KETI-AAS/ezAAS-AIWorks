# 가짜로 본 것 · 못 보는 것: 메모리 zip 과 가짜 S3 클라이언트로 규칙 · 범위 요청 횟수만 본다. 실제 MinIO 의 범위 GET 동작은 끝 시험이 본다.
import io
import json
import os
import warnings
import zipfile

import pytest
from botocore.exceptions import ClientError

from app import reference_input as ri
from app.settings import Settings
from app.store import ObjectStore, StoreUnavailable


def _zip(files: list[tuple[str, bytes]], stored: bool = False) -> io.BytesIO:
    buf = io.BytesIO()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # 같은 이름 항목을 일부러 만든다
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED) as zf:
            for name, data in files:
                zf.writestr(name, data)
    buf.seek(0)
    return buf


def test_기준_입력을_엔진과_같은_규칙으로_거른다():
    rows = [{"a": 1.5, "b": "x"}, {"a": 2, "b": None}]
    ok = ri.read_from_zip(_zip([("model/m.bin", b"1"), (ri.INPUT_FILE, json.dumps(rows).encode())]))
    assert (ok.state, ok.rows) == (ri.READY, rows), "ready"
    assert ri.read_from_zip(_zip([("model/m.bin", b"1")])).state == ri.MISSING, "missing"

    big = b"[" + b"1," * 32_767 + b"1]"
    assert len(big) == 65_537
    cases = {
        "65,537 바이트": (_zip([(ri.INPUT_FILE, big)]), ri.TOO_LARGE),
        "NaN": (_zip([(ri.INPUT_FILE, b"[NaN]")]), ri.BAD_JSON),
        "중복 열쇠": (_zip([(ri.INPUT_FILE, b'[{"a":1,"a":2}]')]), ri.BAD_JSON),
        "객체": (_zip([(ri.INPUT_FILE, b"{}")]), ri.NOT_LIST),
        "빈 목록": (_zip([(ri.INPUT_FILE, b"[]")]), ri.NO_ROWS),
        "zip 아님": (io.BytesIO(b"zip \xec\x95\x84\xeb\x8b\x98"), ri.BUNDLE_UNREADABLE),
        "같은 이름 둘": (_zip([(ri.INPUT_FILE, b"[1]"), (ri.INPUT_FILE, b"[2]")]), ri.DUPLICATE),
    }
    for name, (fileobj, reason) in cases.items():
        got = ri.read_from_zip(fileobj)
        assert (got.state, got.reason, got.rows) == (ri.UNREADABLE, reason, None), name


def test_기준_답은_줄_수가_같고_읽힐_때만_곁들인다():
    rows, answers = [{"a": 1}, {"a": 2}], [0.5, 1.5]
    both = ri.read_from_zip(_zip([(ri.INPUT_FILE, json.dumps(rows).encode()), (ri.OUTPUT_FILE, json.dumps(answers).encode())]))
    assert (both.state, both.rows, both.expected) == (ri.READY, rows, answers)
    cases = {
        "답 없음": [(ri.INPUT_FILE, json.dumps(rows).encode())],
        "줄 수 다름": [(ri.INPUT_FILE, json.dumps(rows).encode()), (ri.OUTPUT_FILE, b"[1]")],
        "답이 JSON 아님": [(ri.INPUT_FILE, json.dumps(rows).encode()), (ri.OUTPUT_FILE, b"nope")],
        "답 같은 이름 둘": [(ri.INPUT_FILE, json.dumps(rows).encode()), (ri.OUTPUT_FILE, b"[1,2]"), (ri.OUTPUT_FILE, b"[1,2]")],
    }
    for name, files in cases.items():
        got = ri.read_from_zip(_zip(files))
        assert (got.state, got.rows, got.expected) == (ri.READY, rows, None), name  # 상태는 그대로 ready
    only_answer = ri.read_from_zip(_zip([(ri.OUTPUT_FILE, b"[1]")]))
    assert (only_answer.state, only_answer.expected) == (ri.MISSING, None)


class _Body:
    def __init__(self, data: bytes) -> None:
        self._d = data

    def read(self) -> bytes:
        return self._d


class _FakeS3:
    def __init__(self, data: bytes | None, fail_get: bool = False) -> None:
        self.data, self.fail_get = data, fail_get
        self.received, self.unranged = 0, 0

    def head_bucket(self, **_kw):
        return {}

    def head_object(self, Bucket, Key):
        if self.data is None:
            raise ClientError({"Error": {"Code": "404"}}, "HeadObject")
        return {"ContentLength": len(self.data)}

    def get_object(self, Bucket, Key, Range=None):
        if Range is None:
            self.unranged += 1
            return {"Body": _Body(self.data)}
        if self.fail_get:
            raise ClientError({"Error": {"Code": "500"}}, "GetObject")
        lo, hi = (int(x) for x in Range.removeprefix("bytes=").split("-"))
        chunk = self.data[lo : hi + 1]
        self.received += len(chunk)
        return {"Body": _Body(chunk)}


def _store(client: _FakeS3) -> ObjectStore:
    s = Settings("http://x", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 1)
    return ObjectStore(s, client=client)


def _read(client: _FakeS3) -> ri.ReferenceInput:
    return ri.read_for_version(
        7, bundle_ref=lambda _v: ("bkt", "sha256/k"), open_object=_store(client).open_ranged, bucket="bkt"
    )


def test_범위_읽기로_큰_묶음에서_기준_입력만_받는다():
    rows = [{"x": i} for i in range(3)]
    data = _zip(
        [("model/model.bin", os.urandom(2_000_000)), (ri.INPUT_FILE, json.dumps(rows).encode())], stored=True
    ).getvalue()
    fake = _FakeS3(data)
    got = _read(fake)
    assert (got.state, got.rows) == (ri.READY, rows)
    assert fake.received < 200_000, f"받은 바이트 {fake.received}"
    assert fake.unranged == 0

    missing = _read(_FakeS3(None))
    assert (missing.state, missing.reason) == (ri.UNREADABLE, ri.BUNDLE_NOT_STORED), "객체 없음"
    with pytest.raises(StoreUnavailable):
        _read(_FakeS3(data, fail_get=True))
