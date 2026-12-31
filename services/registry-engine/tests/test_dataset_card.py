"""등록 뒤 데이터셋 개요 · 키워드 · 공개 범위 저장(POST /model-registrations/{id}/dataset-card) — 가짜 DB 라서 검사 · 순서 · 응답 꼴만 본다.
실제 쓰기(행은 비었을 때만 · 두 번째 사람 글 · 미정 409)는 tests/integration/test_dataset_card_db.py."""
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app import main
from app.model_card import KEYWORD_MAX_CHARS, KEYWORDS_MAX, SUMMARY_MAX_CHARS
from app.register import Deps
from app.settings import Settings
from tests.test_register import HEADERS, Spy

BODY = {"summary": "  베어링 진동\r\n둘째 줄 ", "keywords": [" 제조 ", "", "불량", "제조"], "visibility": "public",
        "data_category": "표"}


class World:
    def __init__(self, owner=7):
        self.owner = owner
        self.written = []

    def write(self, vid, entry, actor):
        self.written.append((vid, entry, actor))
        return 33


@pytest.fixture
def client():
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 100)
    yield lambda w: _build(w)
    main._state.clear()


def _build(w: World) -> TestClient:
    spy = Spy()
    main._state["deps"] = Deps(spy, spy, spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists,
                               registration_owner=lambda v: w.owner if v == 5 else None, write_dataset_card=w.write)
    return TestClient(main.app)


def _post(c, body=BODY, vid=5, headers=HEADERS):
    return c.post(f"/model-registrations/{vid}/dataset-card", headers=headers, json=body)


def test_맞는_본문은_다듬어_쓰고_응답은_번호_셋과_written(client):
    w = World()
    r = _post(client(w))
    assert (r.status_code, r.json()) == (200, {"ai_model_version_id": 5, "ai_dataset_id": 33, "status": "written"})
    (vid, entry, actor), = w.written
    at = entry.pop("at")
    assert (vid, actor) == (5, 7) and entry == {"summary": "베어링 진동\n둘째 줄", "keywords": ["제조", "불량"],
                                                "visibility": "public", "data_category": "표", "actor": 7}
    assert datetime.fromisoformat(at).utcoffset() == timezone.utc.utcoffset(None) and "." not in at  # 초까지 · UTC


@pytest.mark.parametrize("body", [
    {"summary": "가" * (SUMMARY_MAX_CHARS + 1)},
    {"summary": "앞\x00뒤"},
    {"summary": 3},
    {"keywords": [str(i) for i in range(KEYWORDS_MAX + 1)]},
    {"keywords": ["나" * (KEYWORD_MAX_CHARS + 1)]},
    {"keywords": ["제\x01조"]},
    {"keywords": [1]},
    {"keywords": "제조"},
    {"visibility": "internal"},
    {"visibility": ""},
    {"data_category": "그림"},
    {"data_category": ""},
    {"data_category": 3},
    {"summary": "  ", "keywords": [" ", ""]},  # 다듬으면 모두 비었다
    {},
    [],
])
def test_틀린_개요_키워드_공개범위_모두_빈_본문은_400이고_쓰지_않는다(client, body):
    w = World()
    r = _post(client(w), body)
    assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.bad_request")
    assert w.written == []


def test_남의_판은_403_없는_판은_404_행위자_없음은_400_큰_본문은_413이고_쓰지_않는다(client):
    w = World(owner=8)
    r = _post(client(w))
    assert (r.status_code, r.json()["error"]["code"]) == (403, "registration.not_owner")
    assert _post(client(World()), vid=9).json()["error"]["code"] == "registration.not_found"
    assert _post(client(World()), headers={}).json()["error"]["code"] == "registration.bad_actor"
    assert _post(client(World()), vid=0).status_code == 400
    big = client(World()).post("/model-registrations/5/dataset-card", headers=HEADERS, content=b"x" * 16385)
    assert (big.status_code, big.json()["error"]["code"]) == (413, "registration.too_large")
    not_json = client(World()).post("/model-registrations/5/dataset-card", headers=HEADERS, content=b"{")
    assert not_json.status_code == 400 and w.written == []


def test_개요만_또는_공개범위만_있어도_저장하고_없는_칸은_비워_둔다(client):
    w = World()
    assert _post(client(w), {"visibility": "private"}).status_code == 200
    assert _post(client(w), {"summary": "개요"}).status_code == 200
    assert [(e["summary"], e["keywords"], e["visibility"]) for _, e, _ in w.written] == [
        (None, [], "private"), ("개요", [], None)]
