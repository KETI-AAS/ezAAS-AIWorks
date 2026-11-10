# 가짜로 본 것 · 못 보는 것: 가짜 Deps 로 경로의 상태 · 오류 꼴만 본다. 실제 DB · 저장소 · 묶음 zip 은 끝 시험이 본다.
import io
import json
import zipfile

import pytest
from fastapi.testclient import TestClient

from app import main
from app.register import Deps
from app.store import StoreUnavailable

H = {"X-Actor-User-Id": "1"}


class _Store:
    def __init__(self, obj):
        self.obj = obj  # bytes · None · Exception

    def open_ranged(self, _key):
        if isinstance(self.obj, Exception):
            raise self.obj
        return None if self.obj is None else io.BytesIO(self.obj)


def _zip(files: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name, data in files.items():
            zf.writestr(name, data)
    return buf.getvalue()


@pytest.fixture
def put():
    main._state.clear()

    def _put(obj, known=True):
        main._state["deps"] = Deps(
            _Store(obj), None, None, None, "postgresql://x", "bkt", None,
            get_registration=lambda vid: {"ai_model_version_id": vid} if known else None,
            bundle_ref=lambda _vid: ("bkt", "sha256/k"),
        )
        return TestClient(main.app)

    yield _put
    main._state.clear()


def test_기준_입력_경로가_상태와_오류를_답한다(put):
    url = "/model-registrations/5/reference-input"
    r = put(b"", known=False).get(url, headers=H)
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "registration.not_found"

    r = put(_zip({"reference/input.json": json.dumps([{"a": 1}]).encode()})).get(url, headers=H)
    assert r.status_code == 200
    assert r.json() == {"ai_model_version_id": 5, "state": "ready", "file": "reference/input.json", "rows": [{"a": 1}]}

    r = put(_zip({"model/m.bin": b"1"})).get(url, headers=H)
    assert r.status_code == 200 and r.json()["state"] == "missing" and "rows" not in r.json()

    r = put(_zip({"reference/input.json": b"{}"})).get(url, headers=H)
    assert r.json()["state"] == "unreadable" and r.json()["reason"] == "reference_not_list"

    r = put(StoreUnavailable("EndpointConnectionError")).get(url, headers=H)
    assert r.status_code == 503 and r.headers["retry-after"] == "5"
    assert r.json()["error"]["code"] == "registration.store_unavailable"

    assert put(b"").get(url, headers={"X-Actor-User-Id": "abc"}).status_code == 400
