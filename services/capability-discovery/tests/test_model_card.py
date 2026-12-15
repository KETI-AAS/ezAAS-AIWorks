"""모델 개요 · 키워드 · 공개 범위(머리글 셋) — 받기 · 검사 · 등록 행 인자 · 상세 응답."""
import json
from urllib.parse import quote

import pytest

from app import catalog_view as cv
from app.errors import RegistrationError
from app.model_card import KEYWORD_MAX_CHARS, KEYWORDS_MAX, SUMMARY_MAX_CHARS, ModelCard, parse_card
from tests.test_catalog import _model
from tests.test_register import HEADERS, Spy, _make_aasx, api  # noqa: F401 — api 는 fixture

SUMMARY = "베어링 진동을 읽어\n불량을 가린다 100%"
KEYWORDS = ["제조", "불량 예측"]


def _headers(summary=SUMMARY, keywords=KEYWORDS, visibility="private"):
    return {"x-model-summary": quote(summary), "x-model-keywords": quote(json.dumps(keywords, ensure_ascii=False)),
            "x-visibility": visibility}


def test_머리글_셋을_풀어_읽고_없으면_모두_None_이다():
    assert parse_card(_headers()) == ModelCard(SUMMARY, ("제조", "불량 예측"), "private")
    assert parse_card({}) == ModelCard(None, None, None)
    assert parse_card({"x-model-summary": quote("  \r\n ")}).summary is None
    full = parse_card(_headers("가" * SUMMARY_MAX_CHARS, [f"{i}".ljust(KEYWORD_MAX_CHARS, "나") for i in range(KEYWORDS_MAX)], "public"))
    assert len(full.summary) == SUMMARY_MAX_CHARS and len(full.keywords) == KEYWORDS_MAX


@pytest.mark.parametrize("headers", [
    _headers(summary="가" * (SUMMARY_MAX_CHARS + 1)),
    _headers(summary="앞\x00뒤"),
    {"x-model-summary": "%ff%fe"},
    _headers(keywords=[]),
    _headers(keywords=[str(i) for i in range(KEYWORDS_MAX + 1)]),
    _headers(keywords=["나" * (KEYWORD_MAX_CHARS + 1)]),
    _headers(keywords=["제조", " 제조 "]),
    _headers(keywords=["  "]),
    _headers(keywords=[1]),
    _headers(keywords="제조"),
    {"x-model-keywords": quote("제조,불량")},
    _headers(visibility="공개".encode().decode("latin-1")),
    _headers(visibility="Public"),
])
def test_틀린_값은_400_이고_글에_사람이_적은_값이_없다(headers):
    with pytest.raises(RegistrationError) as err:
        parse_card(headers)
    assert (err.value.status, err.value.code) == (400, "registration.bad_request")
    assert "제조" not in err.value.message and "나나" not in err.value.message


def test_등록_길은_개요_키워드를_행_인자로_공개_범위를_registry_에_싣는다(api, tmp_path):  # noqa: F811
    build, _ = api
    spy = Spy(_make_aasx(tmp_path))
    client = build(spy)
    r = client.post("/model-registrations", content=b"zipbytes", headers=HEADERS | _headers())
    assert r.status_code == 201
    kw = spy.rows[0]
    assert kw["description"] == SUMMARY and kw["tags"] == KEYWORDS
    entry = kw["columns"]["details"]["_registry"]["visibility"]
    assert (entry["value"], entry["source"], entry["actor"]) == ("private", "user", int(HEADERS["X-Actor-User-Id"]))
    assert entry["at"].endswith("+00:00")
    assert kw["columns"]["details"]["_registry"]["aasx_source"] == "mirror"  # 옆 값은 그대로

    # 머리글이 없으면 지금처럼: description · tags 는 null, 공개 범위 칸 자체가 없다
    assert client.post("/model-registrations", content=b"zipbytes", headers=HEADERS).status_code == 201
    old = spy.rows[1]
    assert old["description"] is None and old["tags"] is None
    assert "visibility" not in old["columns"]["details"]["_registry"]


def test_틀린_머리글이면_저장소_DB를_부르지_않는다(api, tmp_path):  # noqa: F811
    build, _ = api
    spy = Spy(_make_aasx(tmp_path))
    r = build(spy).post("/model-registrations", content=b"z", headers=HEADERS | {"X-Visibility": "all"})
    assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.bad_request")
    assert spy.untouched()


def test_상세는_처음_등록한_판의_공개_범위를_싣고_모르는_꼴은_None_이다():
    raw = lambda first: {"model": _model(first_details=first), "versions": [], "pairs": [], "aas_json": None}  # noqa: E731
    stored = {"_registry": {"visibility": {"value": "private", "source": "user", "actor": 7, "at": "2026-12-04T00:00:00+00:00"}}}
    assert cv.model_body(raw(stored), 10_000)["visibility"] == "private"
    for first in (None, {}, {"_registry": {}}, {"_registry": {"visibility": "private"}}, {"_registry": {"visibility": {"value": "all"}}}):
        assert cv.model_body(raw(first), 10_000)["visibility"] is None
