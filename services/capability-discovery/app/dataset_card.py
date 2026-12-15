# 등록 화면에서 데이터셋에 적은 개요 · 키워드 · 공개 범위를 등록이 끝난 뒤 따로 저장하는 순서(0201). FastAPI · psycopg 를 모른다 — 부를 것은 인자로 받는다.
# 순서: 본문 검사 → 주인인가 → 쓰기. 상한 · 낱말은 model_card.py 의 것을 그대로 쓴다(모델과 같은 규칙 한 곳). 오류 글에는 사람이 넣은 값을 싣지 않는다(칸 이름만).
# 저장 꼴: details._registry.dataset_card = {summary, keywords, visibility, actor, at} — 같은 판에 다시 부르면 통째로 덮는다(다시 시도해도 같은 결과).
import logging
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timezone

from .errors import RegistrationError
from .model_card import clean_keyword_list, clean_summary, clean_visibility

log = logging.getLogger("capability-discovery")


@dataclass(frozen=True)
class DatasetCard:
    summary: str | None
    keywords: tuple[str, ...]
    visibility: str | None


def _bad(message: str) -> RegistrationError:
    return RegistrationError(400, "registration.bad_request", message)


def parse_body(body: object) -> DatasetCard:
    """본문 {summary?, keywords?, visibility?} 를 검사해 다듬는다. 셋 다 비면 저장할 것이 없어 400."""
    if not isinstance(body, dict):
        raise _bad("본문은 {\"summary\", \"keywords\", \"visibility\"} 꼴이어야 한다")
    raw_summary = body.get("summary")
    if raw_summary is not None and not isinstance(raw_summary, str):
        raise _bad("summary 는 글이어야 한다")
    raw_keywords = body.get("keywords")
    card = DatasetCard(
        summary=clean_summary(raw_summary, "summary") if raw_summary is not None else None,
        keywords=clean_keyword_list([] if raw_keywords is None else raw_keywords, "keywords"),
        visibility=clean_visibility(body.get("visibility"), "visibility"),
    )
    if card.summary is None and not card.keywords and card.visibility is None:
        raise _bad("저장할 개요 · 키워드 · 공개 범위가 없다")
    return card


def apply_dataset_card(
    version_id: int,
    actor: int,
    body: object,
    *,
    registration_owner: Callable[[int], int | None],
    write: Callable[[int, dict, int], int],
    now: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
) -> dict:
    """데이터셋 글을 그 모델 판에 남긴다(데이터셋 행은 비었을 때만 채움). 응답 {ai_model_version_id, ai_dataset_id, status}."""
    card = parse_body(body)
    owner = registration_owner(version_id)
    if owner is None:
        raise RegistrationError(404, "registration.not_found", "등록된 모델 판이 없다")
    if owner != actor:
        raise RegistrationError(403, "registration.not_owner", "이 모델을 등록한 사람만 고칠 수 있다")
    entry = {"summary": card.summary, "keywords": list(card.keywords), "visibility": card.visibility,
             "actor": actor, "at": now().isoformat(timespec="seconds")}
    dataset_id = write(version_id, entry, actor)
    log.info("데이터셋 글 저장: version=%s dataset=%s", version_id, dataset_id)
    return {"ai_model_version_id": version_id, "ai_dataset_id": dataset_id, "status": "written"}
