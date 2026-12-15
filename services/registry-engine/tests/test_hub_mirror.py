# 허브 읽기 둘만 서버2 거울 DSN(AAS_HUB_MIRROR_DSN)으로 읽는지 · 거울에 못 닿을 때 DSN 이 새지 않고 사본으로 돌아가지 않는지.
# 가짜로 본 것: DSN 값은 전부 가짜 · 거울은 없는 포트(127.0.0.1:1)나 가짜 connect — 진짜 서버2에는 닿지 않는다.
# 못 보는 것: 진짜 거울 표 읽기(검증 세션이 터널 뒤 8102 에서 본다).
import logging

import psycopg
import pytest

from app import db, db_catalog, db_contract, db_hub, db_read, deploy_engine, main
from app.errors import RegistrationError
from app.settings import Settings, load_settings

DB_URL = "postgresql://pc-user@pc-host/pc-db"
MIRROR = "postgresql://fake-ro:FAKE-MIRROR-SECRET-7@mirror-host:55452/fake-db"
SECRET = "FAKE-MIRROR-SECRET-7"

_OTHER_READS = {
    deploy_engine: ("prepare", "model_version_status", "train_contract", "fetch_artifact", "link_produced_version"),
    db: ("actor_exists",),
    db_read: ("list_registrations", "get_registration", "bundle_ref", "find_by_aas"),
    db_contract: ("write_train_contract", "clear_train_contract"),
    db_catalog: ("list_models", "get_model", "list_datasets", "get_dataset", "list_pairs", "get_pair", "count_rows"),
}


def _wire(monkeypatch, mirror):
    calls: list[tuple[str, tuple]] = []
    for module, names in {**_OTHER_READS, db_hub: ("list_instances", "get_environment_columns")}.items():
        for name in names:
            monkeypatch.setattr(module, name, lambda *a, _n=name, **kw: calls.append((_n, a)))
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", DB_URL, "http://de", "", 1, hub_mirror_dsn=mirror)
    return main.get_deps(), calls


@pytest.fixture(autouse=True)
def _clean_state():
    yield
    main._state.clear()


def test_거울_설정이_있으면_허브_읽기_둘이_거울_DSN_을_쓴다(monkeypatch):
    deps, calls = _wire(monkeypatch, MIRROR)
    deps.list_hub_instances(q="", include_deleted=False, limit=20, offset=0)
    deps.hub_environment_columns(5)
    assert calls == [("list_instances", (MIRROR,)), ("get_environment_columns", (MIRROR, 5))]


def test_거울_설정이_없으면_허브_읽기도_db_url(monkeypatch):
    deps, calls = _wire(monkeypatch, None)
    deps.list_hub_instances(q="", include_deleted=False, limit=20, offset=0)
    deps.hub_environment_columns(5)
    assert [a[0] for _, a in calls] == [DB_URL, DB_URL]


def test_거울_설정이_있어도_다른_읽기_쓰기는_늘_db_url(monkeypatch):
    deps, calls = _wire(monkeypatch, MIRROR)
    deps.actor_exists(1)
    deps.list_registrations(5)
    deps.get_registration(7)
    deps.write_train_contract(7, {"a": 1})
    deps.clear_train_contract(7)
    deps.bundle_ref(7)
    deps.find_registration_by_aas("shell", "1.0")
    deps.catalog_models(5)
    deps.catalog_model(7)
    deps.catalog_datasets(5)
    deps.catalog_dataset(3)
    deps.catalog_pairs(5)
    deps.catalog_pair(44)
    deps.catalog_counts()
    assert len(calls) == 14
    assert all(a[0] == DB_URL for _, a in calls), calls
    assert deps.db_url == DB_URL


def test_거울에_못_닿으면_사본_db_url_로_돌아가지_않고_그대로_실패(monkeypatch):
    seen: list[str] = []

    def boom(dsn, **kw):
        seen.append(dsn)
        raise RegistrationError(503, "registration.db_unavailable", "DB 에 연결하지 못했습니다", retryable=True)

    deps, _ = _wire(monkeypatch, MIRROR)
    monkeypatch.setattr(db_hub, "list_instances", boom)
    monkeypatch.setattr(db_hub, "get_environment_columns", lambda dsn, key, **kw: boom(dsn))
    with pytest.raises(RegistrationError) as e1:
        deps.list_hub_instances(q="", include_deleted=False, limit=20, offset=0)
    with pytest.raises(RegistrationError) as e2:
        deps.hub_environment_columns(5)
    assert seen == [MIRROR, MIRROR]  # db_url 로 두 번째 시도 없음
    assert e1.value.status == e2.value.status == 503


def test_load_settings_거울_DSN_있음_없음_빈값(monkeypatch):
    for name, val in {"AIWORKS_S3_ACCESS_KEY": "ak", "AIWORKS_S3_SECRET_KEY": "sk", "AIWORKS_DATABASE_URL": DB_URL}.items():
        monkeypatch.setenv(name, val)
    monkeypatch.delenv("AAS_HUB_MIRROR_DSN", raising=False)
    assert load_settings().hub_mirror_dsn is None
    monkeypatch.setenv("AAS_HUB_MIRROR_DSN", "   ")
    assert load_settings().hub_mirror_dsn is None
    monkeypatch.setenv("AAS_HUB_MIRROR_DSN", MIRROR)
    s = load_settings()
    assert s.hub_mirror_dsn == MIRROR
    assert SECRET not in repr(s) and SECRET not in str(s)


def test_거울_연결도_읽기_전용으로_연다(monkeypatch):
    got: dict = {}

    def fake_connect(dsn, **kw):
        got.update(dsn=dsn, **kw)
        raise psycopg.OperationalError("fake")

    monkeypatch.setattr(psycopg, "connect", fake_connect)
    with pytest.raises(RegistrationError):
        db_hub.list_instances(MIRROR, q="", include_deleted=False, limit=1, offset=0)
    assert got["dsn"] == MIRROR
    assert "default_transaction_read_only=on" in got["options"]


@pytest.mark.parametrize("kind", ["connect_error_with_dsn_in_text", "malformed_dsn"])
def test_거울에_못_닿는_오류_글_로그에_DSN_비밀번호가_없다(kind, monkeypatch, caplog):
    caplog.set_level(logging.DEBUG)
    if kind == "malformed_dsn":  # 진짜 psycopg 가 파싱에서 거절(닿지 않으니 빠르다)
        dsn = "postgresql://fake-ro:FAKE-MIRROR-SECRET-7@[bad-host/fake-db"
    else:  # 최악: 예외 글에 DSN 이 섞여 온다(진짜 연결은 윈도에서 거절 대신 5초 시간 초과라 느리다)
        dsn = MIRROR

        def fake_connect(d, **kw):
            raise psycopg.OperationalError(f"connection failed: {d}")

        monkeypatch.setattr(psycopg, "connect", fake_connect)
    with pytest.raises(RegistrationError) as e:
        db_hub.list_instances(dsn, q="", include_deleted=False, limit=1, offset=0)
    with pytest.raises(RegistrationError) as e2:
        db_hub.get_environment_columns(dsn, 5)
    for err in (e.value, e2.value):
        assert err.status in (500, 503)  # 지금 허브 읽기 오류와 같은 꼴(db_unavailable · db_error)
        assert err.code in ("registration.db_unavailable", "registration.db_error")
        assert SECRET not in f"{err} {err.message} {err.args} {err.code} {err.reason}"
    assert SECRET not in caplog.text and "fake-ro" not in caplog.text
