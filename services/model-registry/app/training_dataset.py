# 학습 데이터셋 잇기 판정(0245). 올린 데이터셋 파일의 열이 모델의 입력 칸 + 타깃과 같을 때만 엔진 학습 데이터셋 사슬을 만든다.
# 순수 — psycopg · FastAPI · 저장소를 모른다(사슬 쓰기는 db_training_dataset). 규칙은 엔진 것을 그대로 따른다:
# 입력 칸 = prep/synthesize.py features_of(기준 입력 줄의 열 이름 합집합) · 타깃 = prep/output_dataset.py read_dataset(annotation 타깃 → TargetVariable).
# 열 이름 · 값은 로그에 싣지 않는다. 시간 열(time_based)은 이 판에서 다루지 않는다 — 열이 정확히 입력 칸 + 타깃일 때만.
import re
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from . import reference_input

FEATURE_NAME_MAX = 200  # 엔진 serving_feature CHECK(1~200 글자)와 같다

LINKABLE = "linkable"
NOT_LINKED = "not_linked"
COLUMN_MISMATCH = "column_mismatch"


@dataclass(frozen=True)
class Decision:
    state: str  # linkable | not_linked | column_mismatch
    reason: str | None = None  # not_linked 일 때만(고정 낱말)
    missing: tuple[str, ...] = ()  # column_mismatch: 있어야 하는데 파일에 없는 열(기대 순서)
    extra: tuple[str, ...] = ()  # column_mismatch: 파일에만 있는 열(파일 순서)


def _features_of(rows: Any) -> list[str] | None:
    """엔진 features_of 와 같다: 줄이 모두 사전이어야 하고, 이름은 열쇠 합집합(처음 나온 순서) · 모두 1~200자 글."""
    if not isinstance(rows, list) or not rows or not all(isinstance(r, dict) for r in rows):
        return None
    names: list[str] = []
    for row in rows:
        names.extend(k for k in row if k not in names)
    if not names or not all(isinstance(n, str) and 1 <= len(n) <= FEATURE_NAME_MAX for n in names):
        return None
    return names


def reference_features(bundle_path: str) -> list[str] | None:
    """묶음 zip 의 reference/input.json 에서 입력 칸 이름. 읽지 못하거나 엔진 규칙에 안 맞으면 None."""
    try:
        with open(bundle_path, "rb") as f:
            ref = reference_input.read_from_zip(f)
    except OSError:
        return None
    return _features_of(ref.rows) if ref.state == reference_input.READY else None


def _norm_key(key: object) -> str:
    return re.sub(r"[^a-z0-9]", "", str(key).lower())  # 엔진 prep/nameplate.py _norm_key


def _get(obj: Any, name: str) -> Any:
    if isinstance(obj, Mapping):
        for key, value in obj.items():
            if _norm_key(key) == name:
                return value
    return None


def _deep(obj: Any, name: str) -> Any:
    found = _get(obj, name)
    if found is not None:
        return found
    if isinstance(obj, Mapping):
        children: list[Any] = list(obj.values())
    elif isinstance(obj, list):
        children = list(obj)
    else:
        return None
    for child in children:
        found = _deep(child, name)
        if found is not None:
            return found
    return None


def _text(value: Any) -> str | None:
    if isinstance(value, bool) or not isinstance(value, (str, int)):
        return None
    return str(value).strip() or None


def target_of(labeled: Any, metadata: Any) -> str | None:
    """엔진 read_dataset 의 타깃 열 이름: labeled._registry.annotation.target.column_name, 없으면 metadata 의 TargetVariable."""
    annotation = _get(_get(labeled, "registry"), "annotation")
    name = _text(_get(_get(annotation, "target"), "columnname"))
    return name if name is not None else _text(_deep(metadata, "targetvariable"))


def decide(summary: dict | None, features: list[str] | None, target: str | None) -> Decision:
    """데이터셋 파일 요약의 열이 입력 칸 + 타깃과 정확히 같은가(순서 무관 · 중복 열 없음)."""
    if summary is None:
        return Decision(NOT_LINKED, "summary_missing")
    if summary.get("format") != "csv":
        return Decision(NOT_LINKED, "not_csv")
    header, count = summary.get("column_names"), summary.get("columns")
    if not isinstance(header, list) or type(count) is not int or len(header) != count:
        return Decision(NOT_LINKED, "columns_unread")  # 열 이름이 없거나 상한에서 잘렸다
    if not features:
        return Decision(NOT_LINKED, "features_unknown")
    if target is None:
        return Decision(NOT_LINKED, "target_unknown")
    if target in features:
        return Decision(NOT_LINKED, "target_is_feature")
    if len(set(header)) != len(header):
        return Decision(NOT_LINKED, "duplicate_column")  # 엔진 read_header 도 같은 이름 두 번이면 받지 않는다
    expected = [*features, target]
    if set(header) == set(expected):
        return Decision(LINKABLE)
    present = set(header)
    return Decision(COLUMN_MISMATCH,
                    missing=tuple(n for n in expected if n not in present),
                    extra=tuple(n for n in header if n not in set(expected)))


def details_entry(decision: Decision) -> dict | None:
    """details._registry.training_dataset 에 적을 칸. 잇기로 한 판정(linkable)은 사슬 번호가 생긴 뒤에 쓰므로 None."""
    if decision.state == COLUMN_MISMATCH:
        return {"state": COLUMN_MISMATCH, "missing": list(decision.missing), "extra": list(decision.extra)}
    if decision.state == NOT_LINKED:
        return {"state": NOT_LINKED, "reason": decision.reason}
    return None
