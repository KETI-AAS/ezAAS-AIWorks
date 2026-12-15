# 학습으로 생긴 뒤 판의 읽기(0171). 뒤 판 번호로 한 건을 읽으면 그 모델의 첫 판 등록 행이 뒤 판 번호로 나온다 — 읽기만.
# 가짜 Deps 로 경로를 본다(SQL 은 tests/integration/test_db.py 의 pg 시험). 목록은 첫 판 행만, 고치기 · 맞추기는 등록한 판 몫이라 뒤 판은 그대로 404.
# 기준 입력은 뒤 판도 읽힌다(0269 R10 — v1 추론 화면이 학습 판에서 부른다). 그 길은 tests/test_reference_route.py.
import pytest
from fastapi.testclient import TestClient

from app import db_read, main
from app.register import Deps
from app.settings import Settings
from tests.test_register import HEADERS, Spy

FIRST, LATER, OTHER_FIRST = 47, 57, 60


def _row(version: int) -> dict:
    return {"ai_model_version_id": version, "ai_model_id": 9, "name": "모델", "dataset": {"undecided": False},
            "has_train_contract": True, "registered_version_id": version, "later_version": False,
            "later_versions": [LATER] if version == FIRST else []}


@pytest.fixture
def client():
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 100)
    spy, asked = Spy(None), []
    rows = {FIRST: _row(FIRST)}

    def registered_version_of(v):
        asked.append(v)
        return FIRST if v == LATER else None

    main._state["deps"] = Deps(
        spy, spy, spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists,
        list_registrations=lambda limit: [rows[FIRST]],
        get_registration=lambda v: rows.get(v),
        registered_version_of=registered_version_of)
    yield TestClient(main.app), asked
    main._state.clear()


def test_첫_판은_그대로_나오고_뒤_판_번호를_묻지_않는다(client):
    c, asked = client
    body = c.get(f"/model-registrations/{FIRST}", headers=HEADERS).json()
    assert (body["ai_model_version_id"], body["registered_version_id"], body["later_version"]) == (FIRST, FIRST, False)
    assert body["later_versions"] == [LATER] and "has_train_contract" not in body
    assert asked == []


def test_뒤_판_번호는_모델의_첫_판_행을_뒤_판_번호로_준다(client):
    c, _ = client
    r = c.get(f"/model-registrations/{LATER}", headers=HEADERS)
    assert r.status_code == 200
    body = r.json()
    assert (body["ai_model_version_id"], body["registered_version_id"], body["later_version"]) == (LATER, FIRST, True)
    assert body["name"] == "모델" and body["ai_model_id"] == 9 and body["later_versions"] == []


def test_없는_판은_전처럼_404(client):
    c, _ = client
    r = c.get("/model-registrations/99999", headers=HEADERS)
    assert (r.status_code, r.json()["error"]["code"]) == (404, "registration.not_found")


def test_목록은_첫_판_행_하나뿐이고_뒤_판은_번호만_알린다(client):
    c, _ = client
    items = c.get("/model-registrations", headers=HEADERS).json()["items"]
    assert [i["ai_model_version_id"] for i in items] == [FIRST] and items[0]["later_versions"] == [LATER]


def test_뒤_판에_고치기_맞추기는_열리지_않는다(client):  # 기준 입력은 0269 에서 열림 — tests/test_reference_route.py
    c, _ = client
    assert c.post(f"/model-registrations/{LATER}/train-contract", headers=HEADERS).status_code == 404
    r = c.post(f"/model-registrations/{LATER}/overrides", headers=HEADERS, json={"fields": {"a": 1}})
    assert r.status_code == 404


def test_뒤_판의_첫_판_행이_없으면_404(client):  # 지운 모델 · 짝 없는 모델: 첫 판 번호는 나오는데 등록 행이 없다
    c, _ = client
    main._state["deps"] = Deps(**{**main._state["deps"].__dict__, "get_registration": lambda v: None})
    assert c.get(f"/model-registrations/{LATER}", headers=HEADERS).status_code == 404


def test_as_later_version_은_번호_셋만_바꾼다():
    first = _row(FIRST)
    assert db_read.as_later_version(first, FIRST) is first
    later = db_read.as_later_version(first, LATER)
    assert {k: v for k, v in later.items() if k not in ("ai_model_version_id", "registered_version_id", "later_version", "later_versions")} == {
        k: v for k, v in first.items() if k not in ("ai_model_version_id", "registered_version_id", "later_version", "later_versions")}
    assert first["ai_model_version_id"] == FIRST and first["later_version"] is False  # 원본은 안 바뀐다
