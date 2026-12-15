# connect-de input-files 의 시험을 capability-discovery 로 옮겼다(라우터 app/inputs).
import hashlib
import os

import psycopg
import pytest
from botocore.exceptions import EndpointConnectionError
from fastapi.testclient import TestClient

from app.inputs import routes as main
from app.main import app as service_app
from app.inputs.settings import MissingSetting, load_settings
from tests.inputs import media


class FakeStore:
    def __init__(self, present=False, down=False):
        self.present, self.down, self.uploaded, self.touched = present, down, [], 0

    def exists(self, key):
        self.touched += 1
        if self.down:
            raise EndpointConnectionError(endpoint_url="http://x")
        return self.present

    def upload(self, path, key, ctype):
        with open(path, "rb") as f:
            self.uploaded.append((key, f.read(), ctype))


@pytest.fixture
def env(monkeypatch):
    monkeypatch.setenv("AIWORKS_S3_ENDPOINT", "http://s3.test")
    monkeypatch.setenv("AIWORKS_S3_ACCESS_KEY", "a")
    monkeypatch.setenv("AIWORKS_S3_SECRET_KEY", "b")
    monkeypatch.setenv("AIWORKS_DATABASE_URL", "postgresql://x")
    monkeypatch.setenv("REGISTRY_INPUT_MAX_BYTES", "100")
    main._state.clear()
    yield
    main._state.clear()


def setup(monkeypatch, store, rows=None, db_down=False):
    calls = []

    def fake_upsert(url, **kw):
        if db_down:
            raise psycopg.OperationalError("secret-conn-string")
        calls.append(kw)
        return 7, False

    monkeypatch.setattr(main.db, "upsert_input_object", fake_upsert)
    main._state["store"] = store
    return calls


H = {"X-Actor-User-Id": "42", "Content-Type": "image/png", "X-File-Name": "%EA%B0%80%2F..%5Ca%0A.png"}


def test_성공은_해시키로_올리고_행에_실제_값을_넘긴다(env, monkeypatch):
    store, data = FakeStore(), media.png()
    calls = setup(monkeypatch, store)
    r = TestClient(service_app).post("/inference-inputs", content=data, headers=H)
    d = hashlib.sha256(data).hexdigest()
    assert r.status_code == 201
    assert r.json() == {"storage_object_id": 7, "content_hash": d, "size_bytes": len(data), "reused": False}
    assert store.uploaded == [(f"sha256/{d}", data, "image/png")]
    assert calls[0]["file_name"] == "가..a.png" and calls[0]["actor_id"] == 42
    assert calls[0]["key"] == f"sha256/{d}" and calls[0]["bucket"] == "aas-inputs"


def test_객체가_이미_있으면_다시_올리지_않는다(env, monkeypatch):
    store = FakeStore(present=True)
    setup(monkeypatch, store)
    r = TestClient(service_app).post("/inference-inputs", content=media.png(), headers=H)
    assert r.status_code == 201 and store.uploaded == []


def test_빈_본문은_400_상한_초과는_413이고_저장_안_한다(env, monkeypatch):
    store = FakeStore()
    calls = setup(monkeypatch, store)
    c = TestClient(service_app)
    assert c.post("/inference-inputs", content=b"", headers=H).json()["error"]["code"] == "input.empty"
    r = c.post("/inference-inputs", content=b"y" * 101, headers=H)
    assert r.status_code == 413 and r.json()["error"]["code"] == "input.too_large"
    assert store.uploaded == [] and calls == []


def test_스트림_도중_상한을_넘어도_413(env, monkeypatch):
    store = FakeStore()
    calls = setup(monkeypatch, store)

    def gen():
        for _ in range(5):
            yield b"z" * 30

    r = TestClient(service_app).post("/inference-inputs", content=gen(), headers=H)
    assert r.status_code == 413 and store.uploaded == [] and calls == []


def test_사용자_번호가_틀리면_400(env, monkeypatch):
    setup(monkeypatch, FakeStore())
    c = TestClient(service_app)
    for actor in (None, "abc", "0", "-3"):
        h = {k: v for k, v in H.items() if k != "X-Actor-User-Id"}
        if actor is not None:
            h["X-Actor-User-Id"] = actor
        r = c.post("/inference-inputs", content=b"a", headers=h)
        assert r.status_code == 400 and r.json()["error"]["code"] == "input.bad_actor", actor


def test_저장소가_죽으면_503이고_행을_쓰지_않는다(env, monkeypatch):
    calls = setup(monkeypatch, FakeStore(down=True))
    r = TestClient(service_app).post("/inference-inputs", content=media.png(), headers=H)
    assert r.status_code == 503 and r.headers["retry-after"] == "5"
    assert r.json()["error"] == {"code": "input.store_unavailable", "message": "객체 저장소에 닿지 못했다", "retryable": True}
    assert calls == []


def test_DB가_죽으면_503이고_연결_문자열을_내지_않는다(env, monkeypatch):
    setup(monkeypatch, FakeStore(), db_down=True)
    r = TestClient(service_app).post("/inference-inputs", content=media.png(), headers=H)
    assert r.status_code == 503 and r.json()["error"]["code"] == "input.db_unavailable"
    assert "secret" not in r.text


def test_필수_환경변수가_없으면_변수_이름만_대고_멈춘다(monkeypatch):
    for n in ("AIWORKS_S3_ACCESS_KEY", "AIWORKS_S3_SECRET_KEY", "AIWORKS_DATABASE_URL"):
        monkeypatch.delenv(n, raising=False)
    monkeypatch.setenv("AIWORKS_S3_ENDPOINT", "http://s3.test")
    monkeypatch.setenv("AIWORKS_S3_ACCESS_KEY", "VALUE-SHOULD-NOT-SHOW")
    with pytest.raises(MissingSetting) as e:
        load_settings()
    assert "AIWORKS_S3_SECRET_KEY" in str(e.value) and "VALUE-SHOULD-NOT-SHOW" not in str(e.value)
