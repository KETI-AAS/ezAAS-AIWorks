# 사람이 맞추기를 누른 길(POST train-contract)만 감사 쓰기를 쓰고, 읽기 때 게으른 맞추기는 감사 없는 쓰기를 쓴다.
# 가짜 쓰기라 audit_log 행은 못 본다(그 행은 tests/integration/test_audit_db.py, pg 표시).
import pytest
from fastapi.testclient import TestClient

from app import main
from app.register import Deps
from app.settings import Settings
from tests.test_register import HEADERS, Spy
from tests.test_train_contract import Calls, _contract, _form


@pytest.fixture
def api():
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 100)
    yield
    main._state.clear()


def test_맞추기_POST는_행위자를_감사_쓰기에_넘기고_읽기_때_맞추기는_감사_없는_쓰기를_쓴다(api):
    c, audited = Calls(contract=_contract(_form())), []
    rows = [{"ai_model_version_id": 5, "dataset": {}, "has_train_contract": False}]
    spy = Spy(None)
    main._state["deps"] = Deps(
        spy, spy, spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists,
        list_registrations=lambda limit: rows,
        get_registration=lambda v: rows[0] if v == 5 else None,
        model_status=c.status_fn, read_train_contract=c.read_fn, write_train_contract=c.write_fn,
        write_train_contract_audited=lambda v, f, actor: audited.append((v, actor)) or "written")
    client = TestClient(main.app)
    assert client.get("/model-registrations", headers=HEADERS).status_code == 200
    assert audited == [] and [w[0] for w in c.writes] == [5]  # 읽기 길: 감사 없는 쓰기
    r = client.post("/model-registrations/5/train-contract", headers={**HEADERS, "X-Actor-User-Id": "42"})
    assert (r.status_code, r.json()["status"]) == (200, "written")
    assert audited == [(5, 42)] and [w[0] for w in c.writes] == [5]  # 사람 길: 감사 쓰기에 행위자, 감사 없는 쓰기는 안 부름


def test_get_deps_의_감사_쓰기_람다는_행위자를_audit_actor_로_넘긴다(api, monkeypatch):
    calls = []
    monkeypatch.setattr(main.db_contract, "write_train_contract", lambda *a, **kw: calls.append((a, kw)) or "written")
    deps = main.get_deps()
    assert deps.write_train_contract_audited(7, {"a": 1}, 42) == "written"
    deps.write_train_contract(7, {"a": 1})
    assert calls == [(("postgresql://x", 7, {"a": 1}), {"audit_actor": 42}), (("postgresql://x", 7, {"a": 1}), {})]
