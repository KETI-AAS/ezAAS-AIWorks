# 저장된 AAS 값(nameplate._convert 가 옮긴 dict) → 화면에 낼 글. 순수 함수 — 없는 값은 만들지 않는다.
# 여러 말 값은 {언어: 글} 로 저장돼 있다. 고르는 순서는 ko → en → 첫 값(화면 lib/aas/parse-aas-tree.ts 와 같다).
import re
from collections.abc import Sequence
from typing import Any

_LANGUAGE = re.compile(r"[a-z]{2,3}(-[A-Za-z0-9]{2,8})*")
MAX_ROWS = 100  # 묶음을 펼 때의 줄 수 상한


def text_of(value: Any) -> str | None:
    """글 또는 여러 말 값에서 글 하나. 빈 글 · 묶음 · 숫자는 None."""
    if isinstance(value, str):
        return value if value.strip() else None
    if not isinstance(value, dict) or not all(_LANGUAGE.fullmatch(str(k)) and isinstance(v, str) for k, v in value.items()):
        return None
    filled = {k: v for k, v in value.items() if v.strip()}
    return filled.get("ko") or filled.get("en") or next(iter(filled.values()), None)


def contact_of(raw: Any) -> dict[str, str]:
    """담당자 칸 → 글. 묶음은 Email 만 안의 EmailAddress 를 읽는다(전화 · 통신 묶음은 싣지 않는다)."""
    out: dict[str, str] = {}
    for key, value in raw.items() if isinstance(raw, dict) else ():
        if str(key).lower() == "email" and isinstance(value, dict) and text_of(value) is None:
            value = next((v for k, v in value.items() if str(k).lower() == "emailaddress"), None)
        text = text_of(value)
        if text:
            out[key] = text
    return out


def rows_of(raw: Any) -> dict[str, str]:
    """묶음 안의 글을 모두 「묶음 / 칸」 이름으로 편다. 목록은 1부터 번호를 붙인다."""
    out: dict[str, str] = {}

    def walk(value: Any, path: Sequence[str]) -> None:
        if len(out) >= MAX_ROWS:
            return
        text = text_of(value)
        if text is not None:
            out[" / ".join(path)] = text
        elif isinstance(value, dict):
            for key, child in value.items():
                walk(child, (*path, str(key)))
        elif isinstance(value, list):
            for number, child in enumerate(value, 1):
                walk(child, (*path, str(number)))

    for key, value in raw.items() if isinstance(raw, dict) else ():
        walk(value, (str(key),))
    return out
