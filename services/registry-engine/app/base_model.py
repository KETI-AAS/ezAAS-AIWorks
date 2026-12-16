# 바탕 모델 이름(0259): AAS 명판에서 읽기 · 등록 때 한 번 받은 답의 검사 · 저장 꼴. 순수 함수 · FastAPI 를 모른다.
# 머리글 X-Base-Model = encodeURIComponent(이름 또는 __none__). __none__ 은 「없음 — 처음부터 학습」.
# 저장: details._registry.base_model = {"value": 이름 | None, "source": "screen" | "none"}. AAS 에 이름이 있으면 아무것도 적지 않는다.
# 오류 글에는 사람이 넣은 값을 싣지 않는다.
import re
from typing import Any
from urllib.parse import unquote

from .aas_values import text_of
from .errors import RegistrationError

NONE_VALUE = "__none__"
MAX_CHARS = 200
_CTRL = re.compile(r"[\x00-\x1f\x7f]")


def _transfer_blocks(ai_type: Any) -> list[dict]:
    """AITypeSpecificInformation 안 어느 깊이든 TransferLearning 묶음(Hub 명판은 여러 곳에 둔다)."""
    found: list[dict] = []

    def walk(value: Any) -> None:
        for key, child in value.items() if isinstance(value, dict) else ():
            if key == "TransferLearning" and isinstance(child, dict):
                found.append(child)
            walk(child)

    walk(ai_type)
    return found


def base_model_of(ai_type: Any) -> dict[str, Any] | None:
    """TransferLearning/Name(바탕 모델 이름)과 같은 묶음의 TimeStamp. 빈 글은 없음, 서로 다른 이름이 둘 이상이면 고르지 않는다."""
    named = [(text_of(b.get("Name")), text_of(b.get("TimeStamp"))) for b in _transfer_blocks(ai_type)]
    named = [(n.strip(), t.strip() if t else None) for n, t in named if n]
    if len({n for n, _ in named}) != 1:
        return None
    return {"name": named[0][0], "timestamp": next((t for _, t in named if t), None)}


def parse_header(raw: str | None) -> str | None:
    """머리글 값 → 이름 · __none__ · None(안 보냄 · 빈 글). 제어 문자(디코딩한 뒤)나 200자 초과는 400."""
    if raw is None:
        return None
    text = unquote(raw)
    if _CTRL.search(text) or len(text.strip()) > MAX_CHARS:
        raise RegistrationError(400, "registration.bad_request", "X-Base-Model 이 올바르지 않다")
    return text.strip() or None


def with_answer(columns: dict, answer: str | None) -> dict:
    """답을 details._registry.base_model 에 더한다. AAS 에서 옮긴 칸은 고치지 않고, AAS 에 이름이 있으면 답을 버린다.
    이미 있는 _registry 값은 그대로 둔다."""
    if answer is None or base_model_of(columns.get("ai_type_specific_information")):
        return columns
    entry = {"value": None, "source": "none"} if answer == NONE_VALUE else {"value": answer, "source": "screen"}
    details = columns["details"]
    return {**columns, "details": {**details, "_registry": {**(details.get("_registry") or {}), "base_model": entry}}}


def said_none(entry: Any) -> bool:
    """저장한 답이 「없음 — 처음부터 학습」 인가."""
    return isinstance(entry, dict) and entry.get("source") == "none"


def named(entry: Any, ai_type: Any) -> dict[str, Any] | None:
    """판 하나의 바탕 모델 이름: 사람이 답한 이름 먼저, 없으면 AAS 명판."""
    if isinstance(entry, dict) and entry.get("source") == "screen":
        name = text_of(entry.get("value"))
        if name:
            return {"name": name, "timestamp": None}
    return base_model_of(ai_type)
