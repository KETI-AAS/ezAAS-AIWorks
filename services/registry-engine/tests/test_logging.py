# 로그 꼴 · 요청 ID · 엔진에 넘기기 · 감사 허용 목록. 가짜 엔진(httpx MockTransport)이라 실제 엔진이 머리글을 읽는지는 못 본다.
import io
import json
import logging
import uuid

import httpx
import pytest
from fastapi.testclient import TestClient

from app import audit, deploy_engine, main
from app.logsetup import _JsonFormatter, request_id_var
from app.register import Deps
from app.request_id import RequestIdApp
from app.settings import Settings

KEYS = ["ts", "level", "service", "logger", "trace_id", "job", "event", "msg"]
ACTOR = {"X-Actor-User-Id": "42"}


def _capture(name: str) -> tuple[logging.Logger, io.StringIO]:
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(_JsonFormatter("registry-engine"))
    lg = logging.getLogger(name)
    lg.handlers, lg.propagate = [handler], False
    lg.setLevel(logging.INFO)
    return lg, stream


def test_한_레코드는_JSON_한_줄이고_아홉_키가_순서대로_나가며_줄바꿈이_줄을_쪼개지_못한다():
    lg, stream = _capture("model-registry.t1")
    lg.info("reg_done version=7\r\n가짜줄" + chr(0x2028) + "또" + chr(0x85))
    try:
        raise ValueError("값 든 글\n둘째 줄")
    except ValueError:
        lg.exception("save_failed code=x")
    lines = stream.getvalue().splitlines()  # splitlines 는 U+0085 · U+2028 에서도 나눈다 — 한 줄로 나가야 한다
    assert len(lines) == 2
    first, second = (json.loads(line) for line in lines)
    assert list(first) == KEYS and list(second) == KEYS + ["exc"]
    assert (first["service"], first["job"], first["trace_id"], first["level"]) == ("registry-engine", "-", "-", "INFO")
    assert first["event"] == "reg_done" and first["msg"].startswith("reg_done version=7\r\n")
    assert second["event"] == "save_failed" and second["level"] == "ERROR"
    assert "Traceback" in second["exc"] and "ValueError" in second["exc"]
    assert first["ts"].endswith("Z") and "." in first["ts"]


def test_요청_ID는_맞는_UUID면_소문자로_받고_틀리면_새로_만들며_응답_머리글과_로그_trace_id가_같다():
    lg, stream = _capture("model-registry.t2")
    probe = RequestIdApp()

    @probe.get("/p")
    def _p():
        lg.info("probe_seen")
        return {"rid": request_id_var.get()}

    @probe.get("/boom")
    def _boom():
        raise RuntimeError("x")

    good = str(uuid.uuid4())
    with TestClient(probe, raise_server_exceptions=False) as c:
        r = c.get("/p", headers={"X-Request-ID": good.upper()})
        assert r.headers["x-request-id"] == good and r.json()["rid"] == good
        assert json.loads(stream.getvalue().splitlines()[-1])["trace_id"] == good
        legacy = c.get("/p", headers={"X-Trace-Id": good})
        assert legacy.headers["x-request-id"] == good
        for bad in ("abc", good + "\n", "{" + good[:-1] + "}", good.replace("-", "_", 1), good[:-1] + "٣"):
            r = c.get("/p", headers={"X-Request-ID": bad.encode("utf-8")})
            new = r.headers["x-request-id"]
            assert new != good and str(uuid.UUID(new)) == new == r.json()["rid"], bad
        boom = c.get("/boom", headers={"X-Request-ID": good})  # 처리 못 한 예외의 500 에도 머리글이 붙는다
        assert boom.status_code == 500 and boom.headers["x-request-id"] == good
    assert request_id_var.get() == "-"  # 요청이 끝나면 풀린다


def test_엔진_부름마다_지금_요청의_X_Request_ID와_행위자가_붙고_요청_밖이면_붙지_않는다(monkeypatch):
    seen: list[httpx.Request] = []
    real = httpx.Client

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(202, json={"job_id": 9, "status": "queued"})

    monkeypatch.setattr(deploy_engine.httpx, "Client", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 100)
    main._state["deps"] = Deps(None, None, None, lambda v, a: deploy_engine.prepare("http://de", v, a), "postgresql://x", "bkt",
                               lambda a: True)
    rid = str(uuid.uuid4())
    try:
        with TestClient(main.app) as c:  # 라우트 → 스레드풀 → 엔진 부름까지 번호가 따라간다
            r = c.post("/model-registrations/5/prepare", headers={**ACTOR, "X-Request-ID": rid})
    finally:
        main._state.clear()
    assert r.status_code == 202 and r.headers["x-request-id"] == rid
    (req,) = seen
    assert (req.headers["x-request-id"], req.headers["x-actor-user-id"]) == (rid, "42")
    deploy_engine.prepare("http://de", 5, 42)  # 요청 밖(번호 `-`)
    assert "x-request-id" not in seen[-1].headers and seen[-1].headers["x-actor-user-id"] == "42"
    deploy_engine.model_version_status("http://de", 5, 2.0)
    assert "x-request-id" not in seen[-1].headers


def test_감사_detail은_허용_낱말만_받고_밖의_키_값은_ValueError():
    audit._checked({"ai_model_id": 1, "dataset_reused": None, "aid_version_id": 3, "status": "written"})
    for bad in ({"file_name": "a.zip"}, {"status": "파일 이름.zip"}, {"status": "A" * 41}, {"ai_model_id": [1]},
                {"status": "x\ny"}):
        with pytest.raises(ValueError):
            audit._checked(bad)
