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


# 0269 R10 — 학습으로 생긴 뒤 판(LATER)은 제 묶음의 기준 입력을 먼저, 없으면 그 모델 첫 판(FIRST)의 것을 준다.
FIRST, LATER = 47, 57


def _later(bundles: dict[int, bytes | None]):
    """판마다 묶음 바이트(None 이면 묶음 행 없음). 등록 행은 FIRST 에만 있다."""
    main._state.clear()
    keys = {v: f"sha256/{v}" for v, b in bundles.items() if b is not None}
    objs = {keys[v]: b for v, b in bundles.items() if b is not None}
    asked: list[int] = []

    class Store:
        def open_ranged(self, key):
            return io.BytesIO(objs[key]) if key in objs else None

    def bundle_ref(v):
        asked.append(v)
        return ("bkt", keys[v]) if v in keys else None

    main._state["deps"] = Deps(
        Store(), None, None, None, "postgresql://x", "bkt", None,
        get_registration=lambda v: {"ai_model_version_id": v} if v == FIRST else None,
        registered_version_of=lambda v: FIRST if v == LATER else None,
        bundle_ref=bundle_ref,
    )
    return TestClient(main.app), asked


def _ref(rows) -> bytes:
    return _zip({"reference/input.json": json.dumps(rows).encode()})


def test_뒤_판은_제_묶음의_기준_입력을_먼저_준다():
    c, asked = _later({FIRST: _ref([{"a": 1}]), LATER: _ref([{"a": 2}])})
    r = c.get(f"/model-registrations/{LATER}/reference-input", headers=H)
    main._state.clear()
    assert r.status_code == 200
    assert r.json() == {"ai_model_version_id": LATER, "state": "ready", "file": "reference/input.json", "rows": [{"a": 2}]}
    assert asked == [LATER]


def test_뒤_판_묶음에_기준_입력이_없으면_첫_판의_것을_준다():
    c, asked = _later({FIRST: _ref([{"a": 1}]), LATER: _zip({"model/m.bin": b"1"})})
    r = c.get(f"/model-registrations/{LATER}/reference-input", headers=H)
    main._state.clear()
    assert r.status_code == 200
    assert r.json() == {"ai_model_version_id": LATER, "state": "ready", "file": "reference/input.json",
                        "rows": [{"a": 1}], "read_from_version_id": FIRST}
    assert asked == [LATER, FIRST]


def test_뒤_판_묶음_행이_없어도_첫_판의_것을_준다():
    c, asked = _later({FIRST: _ref([{"a": 1}]), LATER: None})
    r = c.get(f"/model-registrations/{LATER}/reference-input", headers=H)
    main._state.clear()
    assert r.json()["state"] == "ready" and r.json()["read_from_version_id"] == FIRST
    assert asked == [LATER, FIRST]


def test_뒤_판_기준_입력이_못_읽히면_첫_판으로_가리지_않는다():  # 묶음에 있는데 깨진 것은 그 판의 상태 그대로
    c, asked = _later({FIRST: _ref([{"a": 1}]), LATER: _zip({"reference/input.json": b"{}"})})
    r = c.get(f"/model-registrations/{LATER}/reference-input", headers=H)
    main._state.clear()
    assert r.json()["state"] == "unreadable" and r.json()["reason"] == "reference_not_list"
    assert "read_from_version_id" not in r.json() and asked == [LATER]


def test_첫_판은_전처럼_제_것만_읽는다():
    c, asked = _later({FIRST: _zip({"model/m.bin": b"1"})})
    r = c.get(f"/model-registrations/{FIRST}/reference-input", headers=H)
    main._state.clear()
    assert r.json()["state"] == "missing" and "read_from_version_id" not in r.json()
    assert asked == [FIRST]


def test_등록_행도_뒤_판도_아닌_판은_404():
    c, asked = _later({FIRST: _ref([{"a": 1}])})
    r = c.get("/model-registrations/99/reference-input", headers=H)
    main._state.clear()
    assert (r.status_code, r.json()["error"]["code"]) == (404, "registration.not_found") and asked == []
