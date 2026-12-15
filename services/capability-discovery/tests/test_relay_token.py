# 서버 사이 비밀(0279): 토큰이 켜져 있으면 화면 서버 말고 닿은 요청은 401, 꺼져 있으면(값 비움) 그대로.
# 값은 시험 글 안의 가짜 글자뿐이다. input-files/tests/test_relay_token.py 와 같은 꼴 — 같이 고친다.
import logging

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from app import main
from app.relay_token import ENV_NAME, OPEN_PATHS, is_allowed

FAKE = "fake-relay-token-for-test"
HEADER = "X-Aiworks-Relay-Token"


@pytest.fixture
def env(monkeypatch):
    monkeypatch.setenv("AIWORKS_S3_ACCESS_KEY", "ak-value-1")
    monkeypatch.setenv("AIWORKS_S3_SECRET_KEY", "sk-value-2")
    monkeypatch.setenv("AIWORKS_DATABASE_URL", "postgresql://x")
    monkeypatch.delenv("REGISTRY_HUB_URL", raising=False)
    monkeypatch.delenv("AAS_HUB_BASE_URL", raising=False)
    monkeypatch.setenv(ENV_NAME, FAKE)
    main._state.clear()
    yield monkeypatch
    main._state.clear()


def _routes():
    out = []
    for r in main.app.routes:
        for method in sorted((getattr(r, "methods", None) or set()) - {"HEAD", "OPTIONS"}):
            path = r.path
            for part in [p for p in path.split("/") if p.startswith("{")]:
                path = path.replace(part, "1")
            out.append((method, path))
    return out


def test_열린_길은_health_하나뿐이다():
    assert OPEN_PATHS == {"/health"}


def test_토큰_없는_요청은_열린_길_말고_모든_길이_401이다(env):
    routes = _routes()
    assert any(isinstance(r, APIRoute) for r in main.app.routes) and len(routes) > 10  # 길을 실제로 센다
    assert ("GET", "/catalog/models/1/superseded") in routes  # 대신된 판 길(0289)도 열쇠 검사 안에 든다
    with TestClient(main.app) as c:
        for method, path in routes:
            r = c.request(method, path)
            if path in OPEN_PATHS:
                assert r.status_code == 200, (method, path)
            else:
                assert r.status_code == 401, (method, path, r.status_code)
                assert r.json()["error"]["code"] == "relay.unauthorized"


def test_다른_토큰과_빈_토큰과_같은_이름_둘은_401이고_응답에_값이_없다(env):
    with TestClient(main.app) as c:
        wrong = c.post("/dataset-uploads", headers={HEADER: FAKE + "x", "X-Actor-User-Id": "1"})
        empty = c.post("/dataset-uploads", headers={HEADER: "", "X-Actor-User-Id": "1"})
        twice = c.post("/dataset-uploads", headers=[(HEADER, FAKE), (HEADER, FAKE), ("X-Actor-User-Id", "1")])
    for r in (wrong, empty, twice):
        assert r.status_code == 401
        assert FAKE not in r.text and FAKE not in str(r.headers)


def test_맞는_토큰이면_화면_서버로_보고_다음_검사로_넘어간다(env):
    with TestClient(main.app) as c:
        r = c.post("/dataset-uploads", headers={HEADER: FAKE})  # 행위자 머리글이 없어 400 — 401 이 아니라는 것이 요점
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "registration.bad_actor"


def test_토큰이_켜져_있어도_꾸민_행위자_머리글은_토큰_없이는_닿지_못한다(env):
    with TestClient(main.app) as c:
        r = c.post("/dataset-uploads", headers={"X-Actor-User-Id": "1"})
    assert r.status_code == 401


def test_값을_비우면_검사가_꺼진다(env):
    env.setenv(ENV_NAME, "  ")
    with TestClient(main.app) as c:
        r = c.post("/dataset-uploads")
    assert r.status_code == 400  # 토큰 없이 다음 검사(행위자)까지 간다


def test_값을_지우면_검사가_꺼진다(env):
    env.delenv(ENV_NAME)
    with TestClient(main.app) as c:
        r = c.post("/dataset-uploads")
    assert r.status_code == 400


@pytest.mark.parametrize("on,word", [(True, "켜짐"), (False, "꺼짐")])
def test_뜰_때_켜짐_꺼짐_한_줄을_남기고_값은_적지_않는다(env, caplog, on, word):
    if not on:
        env.delenv(ENV_NAME)
    with caplog.at_level(logging.INFO, logger="capability-discovery"):
        with TestClient(main.app):
            pass
    lines = [r.getMessage() for r in caplog.records if "relay token" in r.getMessage()]
    assert len(lines) == 1 and word in lines[0]
    assert FAKE not in lines[0]


def test_거절_로그에는_길과_메서드만_있고_값이_없다(env, caplog):
    with caplog.at_level(logging.WARNING, logger="relay-token"):
        with TestClient(main.app) as c:
            c.post("/dataset-uploads", headers={HEADER: "guess-123"})
    text = " ".join(r.getMessage() for r in caplog.records)
    assert "relay_token_rejected" in text and "/dataset-uploads" in text
    assert "guess-123" not in text and FAKE not in text


def test_비교는_바이트로_한다_한글_값도_예외_없이_거절한다():
    assert is_allowed([(b"x-aiworks-relay-token", "한글".encode("utf-8"))], FAKE) is False
    assert is_allowed([(b"x-aiworks-relay-token", FAKE.encode())], FAKE) is True
    assert is_allowed([(b"X-Aiworks-Relay-Token", FAKE.encode())], FAKE) is True  # 이름 대소문자 무관
    assert is_allowed([], FAKE) is False
