# 엔진이 어긋남을 찾은 칸만 사람이 고쳐 적는 순서(0152). FastAPI · psycopg · httpx 를 모른다 — 부를 것은 인자로 받는다.
# 순서: 판 있나 → 주인인가 → 엔진 판정(real)의 어긋남 읽기 → 받은 칸이 어긋남에 있나 → 값 검사 → 쓰기.
# 저장 꼴: details._registry.overrides.<칸> = {value, source:"user", aas_value, conflict, actor, at} — AAS 원본 · 기존 _registry 값은 안 바뀐다.
# 칸 이름 · 어긋남 키 · 값 꼴은 엔진 짝 카드(deployengine 0153 · 도구 칸은 0197)와 글자까지 같다. 오류 글에는 사람이 넣은 값을 싣지 않는다(칸 이름만).
import logging
import re
from collections.abc import Callable
from datetime import datetime, timezone
from typing import Any

from .errors import RegistrationError
from .inference_fields import AI_FRAMEWORKS, DIMENSION_NAME_MAX_CHARS, MODALITIES, _class_values, _dimensions, _name

log = logging.getLogger("model-registry")

# 화면 칸 → 그 칸을 고칠 수 있게 하는 엔진 어긋남 키(앞에 있는 키가 이긴다). 파일 쪽 중 도구(ai_framework)는 0197 부터 고칠 수 있고, 나머지(file_extension · python_version · input_order)는 없다.
FIELD_CONFLICTS: dict[str, tuple[str, ...]] = {
    "modality": ("modality",),
    "outputs": ("output_dimensions", "output_names"),
    "output_target": ("output_target",),
    "class_labels": ("output_labels", "class_labels"),
    "ai_framework": ("ai_framework",),
}
MEANING_MAX_CHARS = 200
SIZE_MAX = 1_000_000
_CTRL = re.compile(r"[\x00-\x1f\x7f]")
# 엔진 0153 이 출력 이름 꼴로 읽는다: 1 ~ 128자 · 앞뒤 공백 없음 · `:` `;` `：`(전각) 없음. 꼴 틀린 칸은 엔진이 버리므로 저장 때 같은 규칙으로 거른다
_MARKS = re.compile(r"[:;：]")
# 엔진 어긋남 값에서 「AAS 가 말한 값」 을 꺼내는 열쇠(앞이 이긴다): 파일 비교 aas · 출력 이름 declared · 클래스 labels · 출력 대상 target
_AAS_KEYS = ("aas", "declared", "labels", "target")


def _bad(message: str) -> RegistrationError:
    return RegistrationError(400, "registration.bad_request", message)


def _conflict(code: str, message: str) -> RegistrationError:
    return RegistrationError(409, f"registration.{code}", message)


def _checked(field: str, check: Callable[[], Any]) -> Any:
    """inference_fields 와 같은 규칙으로 검사한다. 거절 글은 머리글 이야기라 칸 이름만 담은 글로 바꾼다(값은 싣지 않는다)."""
    try:
        return check()
    except RegistrationError:
        raise _bad(f"{field} 칸의 값이 올바르지 않다") from None


def _outputs(value: object) -> list[dict]:
    """[{name, size, meaning}] — _registry.output_dimensions 와 같은 꼴(이름 규칙은 inference_fields 와 같다)."""
    if not isinstance(value, list) or not all(isinstance(v, dict) for v in value):
        raise _bad("outputs 칸의 값이 올바르지 않다")
    names = _checked("outputs", lambda: _dimensions([v.get("name") for v in value]))
    if any(_MARKS.search(n) for n in names):
        raise _bad("outputs 칸의 이름에는 : ; ： 를 쓸 수 없다")
    out = []
    for name, item in zip(names, value):
        size, meaning = item.get("size"), item.get("meaning")
        if size is not None and (isinstance(size, bool) or not isinstance(size, int) or not 1 <= size <= SIZE_MAX):
            raise _bad("outputs 칸의 크기가 올바르지 않다")
        if meaning is not None and (not isinstance(meaning, str) or len(meaning) > MEANING_MAX_CHARS or _CTRL.search(meaning)):
            raise _bad("outputs 칸의 뜻이 올바르지 않다")
        item_out: dict = {"name": name}  # 엔진 꼴 {name, size?, meaning?} — 값이 없는 키는 두지 않는다
        if size is not None:
            item_out["size"] = size
        if (meaning or "").strip():
            item_out["meaning"] = meaning.strip()
        out.append(item_out)
    return out


def check_value(field: str, value: object) -> Any:
    """칸 하나의 새 값을 검사해 저장 꼴로 돌려준다. 모르는 칸 · 틀린 꼴이면 400."""
    if field == "modality":
        if value not in MODALITIES:
            raise _bad("modality 칸의 값이 올바르지 않다")
        return value
    if field == "ai_framework":
        # 엔진 낱말 여덟 중 하나, 글자 그대로(별칭 · 버전 · 앞뒤 공백 · 대소문자 다름은 모두 거절). 문자열이 아니면(None · 숫자) 거절
        if not isinstance(value, str) or value not in AI_FRAMEWORKS:
            raise _bad("ai_framework 칸의 값이 올바르지 않다")
        return value
    if field == "outputs":
        return _outputs(value)
    if field == "output_target":
        target = _checked(field, lambda: _name(value, field, DIMENSION_NAME_MAX_CHARS))
        if _MARKS.search(target):
            raise _bad("output_target 칸의 값에는 : ; ： 를 쓸 수 없다")
        return target
    if field == "class_labels":
        return list(_checked(field, lambda: _class_values(value, "classification")))
    raise _bad("고칠 수 없는 칸이다")


def _aas_value(conflict: object) -> Any:
    if not isinstance(conflict, dict):
        return None
    return next((conflict[k] for k in _AAS_KEYS if k in conflict), None)


def build_entries(fields: dict, conflicts: dict, actor: int, at: str) -> dict[str, dict]:
    """받은 칸마다 저장 항목 하나. 어긋남에 없는 칸이 하나라도 있으면 아무것도 만들지 않고 409."""
    out: dict[str, dict] = {}
    for field, raw in fields.items():
        keys = FIELD_CONFLICTS.get(field)
        if keys is None:
            raise _bad("고칠 수 없는 칸이다")
        key = next((k for k in keys if k in conflicts), None)
        if key is None:
            raise _conflict("override_not_conflicted", f"{field} 칸은 엔진이 어긋남을 찾은 칸이 아니라 고칠 수 없다")
        out[field] = {"value": check_value(field, raw), "source": "user", "aas_value": _aas_value(conflicts[key]),
                      "conflict": key, "actor": actor, "at": at}
    return out


def _verdict_conflicts(res: Any) -> dict:
    """엔진 판 상태에서 real 판정의 어긋남 사전. 엔진이 없거나 판정이 real 이 아니거나 어긋남이 없으면 거절."""
    if not res.ok:
        if res.status is None:
            raise RegistrationError(503, "registration.de_unreachable", "엔진에 닿지 못했다", retryable=True)
        raise RegistrationError(502, "registration.de_rejected", "엔진이 판정을 주지 않았다")
    body = res.body or {}
    prepare = body.get("prepare") if isinstance(body.get("prepare"), dict) else {}
    readiness = body.get("readiness") if isinstance(body.get("readiness"), dict) else {}
    conflicts = readiness.get("conflicts")
    if prepare.get("provenance") != "real" or not isinstance(conflicts, dict) or not conflicts:
        raise _conflict("override_no_conflict", "엔진 판정(real)에 어긋남이 없어 고칠 칸이 없다")
    return conflicts


def apply_overrides(
    version_id: int,
    actor: int,
    body: object,
    *,
    get_registration: Callable[[int], dict | None],
    registration_owner: Callable[[int], int | None],
    model_status: Callable[[int], Any],
    write: Callable[[int, dict, int], str],
    now: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
) -> dict:
    """고친 칸을 details._registry.overrides 에 쓴다. 쓴 칸 이름을 돌려준다."""
    if not isinstance(body, dict) or not isinstance(body.get("fields"), dict) or not body["fields"]:
        raise _bad("본문은 {\"fields\": {칸: 값}} 꼴이어야 한다")
    if get_registration(version_id) is None:
        raise RegistrationError(404, "registration.not_found", "등록된 모델 판이 없다")
    if registration_owner(version_id) != actor:
        raise RegistrationError(403, "registration.not_owner", "이 모델을 등록한 사람만 고칠 수 있다")
    conflicts = _verdict_conflicts(model_status(version_id))
    entries = build_entries(body["fields"], conflicts, actor, now().isoformat(timespec="seconds"))
    status = write(version_id, entries, actor)
    log.info("어긋남 칸 고침: version=%s 칸=%s 결과=%s", version_id, ",".join(sorted(entries)), status)
    return {"ai_model_version_id": version_id, "fields": sorted(entries), "status": status}
