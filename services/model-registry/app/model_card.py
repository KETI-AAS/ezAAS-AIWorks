# 등록 화면에서 사람이 적은 모델 개요 · 키워드 · 공개 범위(머리글 셋)를 받아 검사한다. 순수 함수 · FastAPI 를 모른다.
# X-Model-Summary = encodeURIComponent(글) · X-Model-Keywords = encodeURIComponent(JSON 글 배열) · X-Visibility = public | private.
# 개요 → ai_model.description · 키워드 → ai_model.tags · 공개 범위 → 판 details._registry.visibility(칸 없음 · 표시만, 아무것도 막지 않는다).
# 상한은 화면(frontend/lib/register/model-card.ts)과 글자까지 같다. 오류 글에는 사람이 넣은 값을 싣지 않는다(칸 이름만).
import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from urllib.parse import unquote

from .errors import RegistrationError

SUMMARY_MAX_CHARS = 500  # 한글은 인코딩하면 글자당 9바이트다 — 머리글 합이 중계(Node 기본 16KB) 안에 들게
KEYWORDS_MAX = 10
KEYWORD_MAX_CHARS = 30
VISIBILITIES = ("public", "private")
_CTRL = re.compile(r"[\x00-\x1f\x7f]")
_CTRL_KEEP_NEWLINES = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")  # 개요는 여러 줄(탭 · 줄바꿈은 둔다)


@dataclass(frozen=True)
class ModelCard:
    summary: str | None = None
    keywords: tuple[str, ...] | None = None
    visibility: str | None = None


def _bad(message: str) -> RegistrationError:
    return RegistrationError(400, "registration.bad_request", message)


def _decoded(raw: str, header: str) -> str:
    try:
        return unquote(raw, errors="strict")
    except UnicodeDecodeError:
        raise _bad(f"{header} 는 UTF-8 퍼센트 인코딩이어야 한다") from None


def _summary(raw: str | None) -> str | None:
    if raw is None:
        return None
    text = _decoded(raw, "X-Model-Summary").replace("\r\n", "\n").strip()
    if len(text) > SUMMARY_MAX_CHARS or _CTRL_KEEP_NEWLINES.search(text):
        raise _bad(f"X-Model-Summary 는 {SUMMARY_MAX_CHARS}자까지다(제어 문자 없음)")
    return text or None


def _keywords(raw: str | None) -> tuple[str, ...] | None:
    if raw is None:
        return None
    try:
        values = json.loads(_decoded(raw, "X-Model-Keywords"))
    except ValueError:
        raise _bad("X-Model-Keywords 는 URI 인코딩된 JSON 배열이어야 한다") from None
    if not isinstance(values, list) or not 1 <= len(values) <= KEYWORDS_MAX:
        raise _bad(f"X-Model-Keywords 는 낱말 1~{KEYWORDS_MAX}개여야 한다")
    words = tuple(v.strip() if isinstance(v, str) else "" for v in values)
    if any(not w or len(w) > KEYWORD_MAX_CHARS or _CTRL.search(w) for w in words):
        raise _bad(f"X-Model-Keywords 의 낱말은 1~{KEYWORD_MAX_CHARS}자여야 한다")
    if len(set(words)) != len(words):
        raise _bad("X-Model-Keywords 의 낱말이 겹친다")
    return words


def parse_card(headers: Mapping[str, str]) -> ModelCard:
    """머리글 셋을 검사해 돌려준다. 없는 머리글은 None(옛 호출 그대로 · 저장하지 않음)."""
    visibility = headers.get("x-visibility")
    if visibility is not None and visibility not in VISIBILITIES:
        raise _bad("X-Visibility 는 public · private 중 하나여야 한다")
    return ModelCard(_summary(headers.get("x-model-summary")), _keywords(headers.get("x-model-keywords")), visibility)
