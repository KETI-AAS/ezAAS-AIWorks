# 이 시험은 진짜 S3 · PG · DE · Hub 를 보지 못한다. 설정 · 응답 모양 · Hub 미설정 실패만 본다.
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import main
from app.errors import RegistrationError
from app.hub import make_hub
from app.settings import MissingSetting, load_settings


@pytest.fixture
def env(monkeypatch):
    monkeypatch.setenv("REGISTRY_S3_ACCESS_KEY", "ak-value-1")
    monkeypatch.setenv("REGISTRY_S3_SECRET_KEY", "sk-value-2")
    monkeypatch.setenv("REGISTRY_DB_URL", "postgresql://x")
    monkeypatch.delenv("REGISTRY_HUB_URL", raising=False)
    monkeypatch.delenv("AAS_HUB_BASE_URL", raising=False)
    monkeypatch.delenv("AAS_HUB_LOGIN_ID", raising=False)
    monkeypatch.delenv("AAS_HUB_LOGIN_PW", raising=False)
    main._state.clear()
    yield monkeypatch
    main._state.clear()


def test_필수_환경변수가_없으면_변수_이름만_대고_멈춘다(env):
    env.delenv("REGISTRY_DB_URL")
    with pytest.raises(MissingSetting) as ei:
        load_settings()
    msg = str(ei.value)
    assert "REGISTRY_DB_URL" in msg
    assert "ak-value-1" not in msg and "sk-value-2" not in msg


def test_health_는_서비스_이름을_돌려준다(env):
    with TestClient(main.app) as c:
        r = c.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "service": "model-registry"}


def test_Hub_미설정이면_성공하지_않고_503_hub_not_configured(env, tmp_path):
    hub = make_hub(load_settings())
    with pytest.raises(RegistrationError) as ei:
        hub.fetch_aasx("k", str(tmp_path))
    e = ei.value
    assert (e.status, e.code, e.retryable) == (503, "registration.hub_not_configured", False)

    # 공용 main.app 에 경로를 붙이지 않는다. 시험 전용 앱에 같은 오류 처리기만 단다.
    probe = FastAPI()
    probe.add_exception_handler(RegistrationError, main.registration_error_handler)

    @probe.get("/hub")
    def _t():
        hub.fetch_aasx("k", str(tmp_path))

    with TestClient(probe) as c:
        r = c.get("/hub")
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "registration.hub_not_configured"
    assert r.json()["error"]["retryable"] is False
    assert "retry-after" not in r.headers
