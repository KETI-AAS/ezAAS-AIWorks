# 엔진이 어긋남을 찾은 칸만 고쳐 적는 길(POST /model-registrations/{id}/overrides) — 가짜 엔진 · 가짜 DB 라서 순서와 응답 꼴만 본다.
# 실제 쓰기(AAS 값 · 기존 _registry 안 바뀜)는 tests/integration/test_overrides_db.py.
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app import main
from app.de import EngineRead
from app.register import Deps
from app.settings import Settings
from tests.test_register import HEADERS, Spy

REAL = {"provenance": "real"}
CONFLICTS = {
    "output_target": {"target": "Torque", "source": "aas", "answer_keys": ["label"]},
    "output_names": {"declared": ["Torque"], "answer_keys": ["label", "prob_P"], "absent": ["Torque"]},
    "output_labels": {"target": "label", "labels": ["a", "b"]},
    "ai_framework": {"aas": "torch", "file": "sklearn", "chosen": "file"},
}
NOW = datetime(2026, 11, 25, 17, 0, tzinfo=timezone.utc)


def _verdict(conflicts, provenance=REAL):
    return EngineRead(True, 200, {"prepare": provenance, "readiness": {"state": "risk", "missing": None, "conflicts": conflicts}}, None)


class World:
    def __init__(self, conflicts=CONFLICTS, owner=7, provenance=REAL):
        self.status = _verdict(conflicts, provenance)
        self.owner = owner
        self.written = []

    def write(self, vid, entries, actor):
        self.written.append((vid, entries, actor))
        return "written"


@pytest.fixture
def client():
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 100)
    yield lambda w: _build(w)
    main._state.clear()


def _build(w: World) -> TestClient:
    spy = Spy()
    main._state["deps"] = Deps(
        spy, spy, spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists,
        get_registration=lambda v: {"ai_model_version_id": v} if v == 5 else None,
        model_status=lambda v: w.status, registration_owner=lambda v: w.owner, write_overrides=w.write)
    return TestClient(main.app)


def _post(c, fields, vid=5):
    return c.post(f"/model-registrations/{vid}/overrides", headers=HEADERS, json={"fields": fields})


def test_그_모델을_등록한_사람이_아니면_403이고_쓰지_않는다(client):
    w = World(owner=8)
    r = _post(client(w), {"output_target": "label"})
    assert (r.status_code, r.json()["error"]["code"]) == (403, "registration.not_owner")
    assert w.written == []
    assert _post(client(World()), {"output_target": "label"}, vid=9).status_code == 404


def test_엔진이_어긋남을_찾지_않은_칸_파일_쪽만_있는_판정_real_아닌_판정은_409이고_하나도_쓰지_않는다(client):
    w = World()
    r = _post(client(w), {"output_target": "label", "modality": "tabular"})  # 앞 칸은 어긋남이 있어도 한 칸이 안 되면 모두 안 씀
    assert (r.status_code, r.json()["error"]["code"]) == (409, "registration.override_not_conflicted")
    assert "modality" in r.json()["error"]["message"] and w.written == []
    file_only = World(conflicts={"ai_framework": CONFLICTS["ai_framework"]})
    assert _post(client(file_only), {"modality": "tabular"}).status_code == 409
    assert _post(client(file_only), {"ai_framework": "torch"}).status_code == 400  # 도구 칸은 이제 받지만 "torch" 는 엔진 낱말 여덟에 없다
    sim = World(provenance={"provenance": "simulated"})
    assert _post(client(sim), {"output_target": "label"}).json()["error"]["code"] == "registration.override_no_conflict"
    assert file_only.written == [] and sim.written == []


@pytest.mark.parametrize("fields", [
    {"outputs": [{"name": "ZZQ"}, {"name": "ZZQ"}]},      # 이름 겹침
    {"outputs": [{"name": "ZZQ;1"}]},                     # ; 금지
    {"outputs": [{"name": "ZZQ", "size": 0}]},            # 크기는 1 이상
    {"output_target": " "},                               # 빈 이름
    {"output_target": "ZZQ:x"},                           # 엔진 출력 이름 꼴: : ; ： 없음
    {"outputs": [{"name": "ZZQ：1"}]},                    # 전각 쌍점도 막는다
    {"class_labels": ["ZZQ", "ZZQ"]},                     # 겹침
    {"class_labels": []},                                 # classification 은 1개 이상
    {"modality": "ZZQ"},                                  # 엔진이 받지 않는 낱말
    {"ai_framework": "ZZQ"},                              # 도구 낱말 여덟에 없다
])
def test_꼴이_틀린_값은_400이고_오류_글에_넣은_값을_싣지_않는다(client, fields):
    w = World(conflicts={**CONFLICTS, "modality": {"aas": "image", "registry": "tabular", "chosen": "aas"}})
    r = _post(client(w), fields)
    assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.bad_request")
    assert "ZZQ" not in r.json()["error"]["message"]
    assert w.written == []


def test_저장_꼴은_value_source_aas_value_conflict_actor_at이고_칸마다_엔진의_어긋남_키를_적는다(client, monkeypatch):
    w = World()
    monkeypatch.setattr("app.overrides.datetime", type("D", (), {"now": staticmethod(lambda tz=None: NOW)}))
    r = _post(client(w), {
        "output_target": " label ",
        "outputs": [{"name": "label", "size": 1, "meaning": "예측"}, {"name": "prob_P"}],
        "class_labels": ["a", "b"],
    })
    assert r.status_code == 200
    assert r.json() == {"ai_model_version_id": 5, "fields": ["class_labels", "output_target", "outputs"], "status": "written"}
    [(vid, entries, actor)] = w.written
    assert (vid, actor) == (5, 7)
    at = "2026-11-25T17:00:00+00:00"
    assert entries == {
        "output_target": {"value": "label", "source": "user", "aas_value": "Torque", "conflict": "output_target", "actor": 7, "at": at},
        "outputs": {"value": [{"name": "label", "size": 1, "meaning": "예측"}, {"name": "prob_P"}],
                    "source": "user", "aas_value": ["Torque"], "conflict": "output_names", "actor": 7, "at": at},
        "class_labels": {"value": ["a", "b"], "source": "user", "aas_value": ["a", "b"], "conflict": "output_labels", "actor": 7, "at": at},
    }


def test_쓰기에는_overrides_항목만_넘어간다(client):
    """AAS 원본 · 기존 _registry 값을 건드릴 길이 없다 — 쓰기 함수가 받는 것은 고친 칸 항목뿐이고, 합치기는 db_overrides 의 SQL 이 한다(통합 시험)."""
    w = World()
    assert _post(client(w), {"modality": "tabular"}).status_code == 409  # 어긋남 목록에 없으니 안 감
    w = World(conflicts={**CONFLICTS, "modality": {"aas": "image", "registry": "tabular", "chosen": "aas"}})
    assert _post(client(w), {"modality": "tabular"}).status_code == 200
    [(_, entries, _)] = w.written
    assert set(entries) == {"modality"} and entries["modality"]["aas_value"] == "image"
    # 엔진의 실제 꼴 {aas, registry, chosen}: AAS 값은 aas, 어긋남 키는 엔진 키 그대로
    w2 = World(conflicts={"output_dimensions": {"aas": ["Torque"], "registry": ["label"], "chosen": "aas"}})
    assert _post(client(w2), {"outputs": [{"name": "label"}]}).status_code == 200
    assert (w2.written[0][1]["outputs"]["aas_value"], w2.written[0][1]["outputs"]["conflict"]) == (["Torque"], "output_dimensions")


def test_도구_칸은_엔진_어긋남의_aas_값과_함께_저장_꼴로_쓴다(client, monkeypatch):
    """244 꼴 판정: AAS 는 scikit-learn 1.7 이라 적었으나 실제 파일은 catboost — 고른 낱말이 value, AAS 글이 aas_value 로 남는다(엔진 0197)."""
    w = World(conflicts={"ai_framework": {"aas": "scikit-learn 1.7", "file": "catboost", "chosen": "file"}})
    monkeypatch.setattr("app.overrides.datetime", type("D", (), {"now": staticmethod(lambda tz=None: NOW)}))
    r = _post(client(w), {"ai_framework": "catboost"})
    assert r.status_code == 200
    [(_, entries, _)] = w.written
    assert entries == {"ai_framework": {"value": "catboost", "source": "user", "aas_value": "scikit-learn 1.7",
                                        "conflict": "ai_framework", "actor": 7, "at": "2026-11-25T17:00:00+00:00"}}


@pytest.mark.parametrize("value", ["CatBoost", " catboost", "catboost 1.2", "", None, 3])
def test_도구_칸은_여덟_낱말과_글자까지_같아야_하고_별칭_버전_공백_대소문자는_400이다(client, value):
    w = World(conflicts={"ai_framework": {"aas": "scikit-learn 1.7", "file": "catboost", "chosen": "file"}})
    r = _post(client(w), {"ai_framework": value})
    assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.bad_request")
    assert w.written == []
