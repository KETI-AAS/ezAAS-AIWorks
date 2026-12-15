# 가짜 엔진 · 가짜 DB 라서 실제 엔진 꼴 · 실제 쓰기는 못 본다 - 순서와 응답 꼴만 본다.
import dataclasses

import pytest
from fastapi.testclient import TestClient

from app import main, train_contract as tc
from app.deploy_engine import EngineRead, PrepareResult
from app.register import Deps
from app.settings import Settings
from tests.test_register import HEADERS, Spy

JUDGED = EngineRead(True, 200, {"prepare": {"status": "succeeded"}}, None)
DOWN = EngineRead(False, None, None, "train_contract.engine_unreachable")


def _form(vid=5, **extra):
    return {"ai_model_version_id": vid, "algorithm": "xgboost", **extra}


def _contract(form, provenance="real"):
    body = {"provenance": provenance}
    if form is not None:
        body["metadata_form"] = form
    return EngineRead(True, 200, body, None)


class Calls:
    def __init__(self, status=JUDGED, contract=None, write="written"):
        self.status, self.contract, self.write_result = status, contract, write
        self.reads, self.writes = [], []

    def status_fn(self, vid):
        return self.status

    def read_fn(self, vid):
        self.reads.append(vid)
        return self.contract

    def write_fn(self, vid, form):
        self.writes.append((vid, form))
        return self.write_result

    def sync(self, vid):
        return tc.sync_one(vid, model_status=self.status_fn, read_contract=self.read_fn, write=self.write_fn)


def test_판정이_끝나고_real이며_칸이_맞으면_그대로_쓰고_같은_값이면_unchanged():
    form = _form()
    c = Calls(contract=_contract(form))
    assert c.sync(5) == tc.SyncOutcome("written", None) and c.writes == [(5, form)]
    c.write_result = "unchanged"
    assert c.sync(5).status == "unchanged"


def test_판정_전이면_계약을_읽지도_쓰지도_않는다():
    c = Calls(status=EngineRead(True, 200, {"prepare": {"status": "running"}}, None), contract=_contract(_form()))
    assert c.sync(5) == tc.SyncOutcome("not_judged", None)
    assert c.reads == [] and c.writes == []


@pytest.mark.parametrize("contract,notice", [
    (_contract(_form(), "simulated"), tc.NOT_REAL),
    (_contract(None), tc.ENGINE_NO_FORM),
    (_contract(_form(params={"a": 1})), tc.FORM_INVALID),
    (_contract(_form(vid=6)), tc.FORM_INVALID),
    (_contract(_form(meta={"deep": [{"Target_Variable": "y"}]})), tc.FORM_INVALID),
])
def test_쓰지_않는_경우는_알림_낱말을_주고_쓰기를_부르지_않는다(contract, notice):
    c = Calls(contract=contract)
    assert c.sync(5) == tc.SyncOutcome("skipped", notice) and c.writes == []


def test_엔진에_닿지_못해도_행은_그대로이고_계약이_있는_행과_미정_행은_엔진을_부르지_않는다():
    c = Calls(status=DOWN)
    calls = []
    rows = [{"ai_model_version_id": 1, "dataset": {}}, {"ai_model_version_id": 2, "has_train_contract": True},
            {"ai_model_version_id": 3, "dataset": {"undecided": True}}]
    out = tc.fill_missing(rows, lambda v: calls.append(v) or c.sync(v))
    assert calls == [1]
    assert [r["train_contract"] for r in out] == [
        {"present": False, "notice": tc.ENGINE_UNREACHABLE}, {"present": True, "notice": None},
        {"present": False, "notice": tc.NO_DATASET}]
    assert all("has_train_contract" not in r for r in out) and out[0]["ai_model_version_id"] == 1


def test_시간_상한을_넘으면_남은_행은_엔진을_부르지_않고_deferred():
    ticks = iter([0.0, 0.5, 3.0, 4.0])
    calls = []
    rows = [{"ai_model_version_id": i, "dataset": {}} for i in (1, 2)]
    out = tc.fill_missing(rows, lambda v: calls.append(v) or tc.SyncOutcome("written", None), 2.0, lambda: next(ticks))
    assert calls == [1]
    assert out[0]["train_contract"]["present"] is True
    assert out[1]["train_contract"] == {"present": False, "notice": tc.DEFERRED}


@pytest.fixture
def api():
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 100)
    yield
    main._state.clear()


def _client(c: Calls, rows, cleared, prepare_ok=True):
    spy = Spy(prepare=PrepareResult(prepare_ok, 202 if prepare_ok else None, {"job_id": 1} if prepare_ok else None,
                                    None if prepare_ok else "registration.deploy_engine_unreachable"))
    main._state["deps"] = Deps(
        spy, spy, spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists,
        list_registrations=lambda limit: rows, get_registration=lambda v: next((r for r in rows if r["ai_model_version_id"] == v), None),
        model_status=c.status_fn, read_train_contract=c.read_fn, write_train_contract=c.write_fn,
        clear_train_contract=lambda v: cleared.append(v) or True)
    return TestClient(main.app)


def test_HTTP_엔진이_닿지_않아도_읽기는_200이고_맞추기_호출은_status를_주며_다시_준비는_지우기를_부른다(api):
    rows = [{"ai_model_version_id": 5, "dataset": {}, "has_train_contract": False}]
    cleared = []
    client = _client(Calls(status=DOWN), rows, cleared)
    r = client.get("/model-registrations", headers=HEADERS)
    assert r.status_code == 200
    assert r.json()["items"] == [{"ai_model_version_id": 5, "dataset": {},
                                  "train_contract": {"present": False, "notice": tc.ENGINE_UNREACHABLE}}]
    client = _client(Calls(contract=_contract(_form())), rows, cleared)
    r = client.post("/model-registrations/5/train-contract", headers=HEADERS)
    assert (r.status_code, r.json()) == (200, {"ai_model_version_id": 5, "status": "written", "notice": None})
    assert client.post("/model-registrations/9/train-contract", headers=HEADERS).status_code == 404
    assert client.post("/model-registrations/5/prepare", headers=HEADERS).status_code == 202
    assert cleared == [5]
    client = _client(Calls(), rows, cleared, prepare_ok=False)
    assert client.post("/model-registrations/5/prepare", headers=HEADERS).status_code == 503
    assert cleared == [5]
