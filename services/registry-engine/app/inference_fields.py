# 추론 준비에 쓰는 화면값 다섯(입력 종류 · 출력 대상 · 출력 이름 · 문제 종류 · 클래스 값)을 받아 검사하고 저장 꼴로 바꾼다. 순수 함수 · FastAPI 를 모른다.
# 머리글 X-Inference-Fields = encodeURIComponent(JSON) — 다섯 키(modality · output_target · output_dimensions · problem · class_values) 모두 {"value", "source"}.
# source: aas(AAS 에서 미리 채운 값을 사람이 안 바꿈) | screen(사람이 적거나 바꿈). AAS 가 준 키는 고치지 않는다(복사).
# 오류 글에는 사람이 넣은 값을 싣지 않는다(칸 이름만).
import dataclasses
import json
import re
from dataclasses import dataclass
from urllib.parse import unquote

from .dataset import DatasetRows
from .errors import RegistrationError

HEADER_MAX_CHARS = 8192
MODALITIES = ("tabular", "image", "audio")  # 엔진 낱말. text 는 엔진이 받지 않는다
# 어긋남 고침(overrides)에서 사람이 고르는 도구(프레임워크) 낱말 — 엔진 env_profile 의 CHECK 집합(deployengine 0197)과 같다. 화면 목록(frontend/lib/register/inference-fields.ts)과 글자까지 맞춘다.
AI_FRAMEWORKS = ("sklearn", "catboost", "xgboost", "lightgbm", "onnx", "pytorch", "tensorflow", "keras")
SOURCES = ("aas", "screen")
NAME_MAX_CHARS = 200  # output_target
DIMENSION_NAME_MAX_CHARS = 128  # 엔진 계약의 출력 이름 상한
DIMENSIONS_MAX = 64
PROBLEMS = ("classification", "regression")
CLASS_VALUES_MAX = 256
CLASS_VALUE_MAX_CHARS = 64
_CTRL = re.compile(r"[\x00-\x1f\x7f]")


@dataclass(frozen=True)
class InferenceFields:
    modality: str
    modality_source: str
    output_target: str
    output_target_source: str
    output_dimensions: tuple[str, ...]
    output_dimensions_source: str
    problem: str
    problem_source: str
    class_values: tuple[str, ...]  # regression 이면 빈 튜플
    class_values_source: str


def _bad(message: str) -> RegistrationError:
    return RegistrationError(400, "registration.bad_request", message)


def _name(value: object, field: str, limit: int = NAME_MAX_CHARS) -> str:
    """이름 하나. 앞뒤 공백을 떼고 1~limit자 · 제어 문자 없음."""
    text = value.strip() if isinstance(value, str) else ""
    if not text or len(text) > limit or _CTRL.search(text):
        raise _bad(f"X-Inference-Fields 의 {field} 이름이 올바르지 않다")
    return text


def _entry(obj: dict, key: str) -> tuple[object, str]:
    item = obj.get(key)
    if not isinstance(item, dict) or "value" not in item or item.get("source") not in SOURCES:
        raise _bad(f"X-Inference-Fields 의 {key} 칸(value · source)이 올바르지 않다")
    return item["value"], item["source"]


def _dimensions(value: object) -> tuple[str, ...]:
    if not isinstance(value, list) or not 1 <= len(value) <= DIMENSIONS_MAX:
        raise _bad(f"X-Inference-Fields 의 output_dimensions 는 이름 1~{DIMENSIONS_MAX}개여야 한다")
    names = tuple(_name(v, "output_dimensions", DIMENSION_NAME_MAX_CHARS) for v in value)
    if any(";" in n or ":" in n for n in names):
        raise _bad("X-Inference-Fields 의 output_dimensions 이름에는 ; 와 : 를 쓸 수 없다")
    if len(set(names)) != len(names):
        raise _bad("X-Inference-Fields 의 output_dimensions 이름이 겹친다")
    return names


def _class_values(value: object, problem: str) -> tuple[str, ...]:
    """classification: 1~256개 · 각 1~64자 · ; 없음 · 겹침 없음. regression: 빈 목록만."""
    if not isinstance(value, list):
        raise _bad("X-Inference-Fields 의 class_values 는 목록이어야 한다")
    if problem == "regression":
        if value:
            raise _bad("X-Inference-Fields 의 class_values 는 regression 이면 비어 있어야 한다")
        return ()
    if not 1 <= len(value) <= CLASS_VALUES_MAX:
        raise _bad(f"X-Inference-Fields 의 class_values 는 classification 이면 1~{CLASS_VALUES_MAX}개여야 한다")
    values = tuple(_name(v, "class_values", CLASS_VALUE_MAX_CHARS) for v in value)
    if any(";" in v for v in values):
        raise _bad("X-Inference-Fields 의 class_values 에는 ; 를 쓸 수 없다")
    if len(set(values)) != len(values):
        raise _bad("X-Inference-Fields 의 class_values 가 겹친다")
    return values


def parse_header(raw: str | None) -> InferenceFields | None:
    """X-Inference-Fields 머리글 값을 검사해 돌려준다. 머리글이 없으면 None(옛 호출 그대로)."""
    if raw is None:
        return None
    if len(raw) > HEADER_MAX_CHARS:
        raise _bad("X-Inference-Fields 가 너무 길다")
    try:
        obj = json.loads(unquote(raw))
    except ValueError:
        raise _bad("X-Inference-Fields 는 URI 인코딩된 JSON 이어야 한다") from None
    if not isinstance(obj, dict):
        raise _bad("X-Inference-Fields 는 JSON 객체여야 한다")
    modality, m_src = _entry(obj, "modality")
    target, t_src = _entry(obj, "output_target")
    dims, d_src = _entry(obj, "output_dimensions")
    problem, p_src = _entry(obj, "problem")
    values, v_src = _entry(obj, "class_values")
    if modality not in MODALITIES:
        raise _bad("X-Inference-Fields 의 modality 는 tabular · image · audio 중 하나여야 한다")
    if problem not in PROBLEMS:
        raise _bad("X-Inference-Fields 의 problem 은 classification · regression 중 하나여야 한다")
    return InferenceFields(modality, m_src, _name(target, "output_target"), t_src, _dimensions(dims), d_src,
                           problem, p_src, _class_values(values, problem), v_src)


def registry_entries(fields: InferenceFields) -> dict:
    """details._registry 에 둘 칸 다섯. 값마다 출처를 붙인다."""
    return {
        "modality": {"value": fields.modality, "source": fields.modality_source},
        "output_target": {"value": fields.output_target, "source": fields.output_target_source},
        # 엔진 모양: 이름마다 객체 하나, size 는 늘 null(뜻 칸 없음)
        "output_dimensions": {"value": [{"name": n, "size": None} for n in fields.output_dimensions],
                              "source": fields.output_dimensions_source},
        "problem": {"value": fields.problem, "source": fields.problem_source},
        "class_values": {"value": list(fields.class_values), "source": fields.class_values_source},
    }


def sources_summary(fields: InferenceFields) -> str:
    """로그용 한 줄. 출처 낱말만 싣는다."""
    return (f"modality={fields.modality_source},output_target={fields.output_target_source},"
            f"output_dimensions={fields.output_dimensions_source},problem={fields.problem_source},"
            f"class_values={fields.class_values_source}")


def _screen_target(target: dict, fields: InferenceFields) -> dict:
    """annotation.target 에 화면값을 더한 새 사본. 첨부가 준 column_name · categories 는 첨부가 이긴다. 다른 키는 그대로."""
    out = dict(target)
    if out.get("column_name") is None:
        out |= {"column_name": fields.output_target, "source": fields.output_target_source}
    if fields.problem == "classification" and not out.get("categories"):
        out |= {"categories": list(fields.class_values), "categories_source": fields.class_values_source}
    return out


def with_dataset_screen_values(rows: DatasetRows, fields: InferenceFields | None) -> DatasetRows:
    """화면값을 데이터셋 행의 labeled._registry 에 둔다(엔진이 읽는 자리): problem(화면값) · problem_source · problem_aas(AAS 가
    고른 낱말 또는 null) · annotation.target 의 column_name · categories. Labeled 가 AAS 에 없으면 우리 키만으로 만든다.
    데이터셋 행의 task_type 도 같은 화면 A4 값으로 맞춘다(목록 배지와 엔진이 같은 값을 읽게 · 한 곳이 정본). 입력은 고치지 않고 복사한다."""
    if fields is None:
        return rows
    labeled = rows.labeled or {}
    registry = labeled.get("_registry") or {}
    note = registry.get("annotation") or {}
    new_note = {**note, "target": _screen_target(note.get("target") or {}, fields)}
    new_registry = {**registry, "problem": fields.problem, "problem_source": fields.problem_source,
                    "problem_aas": registry.get("problem"), "annotation": new_note}
    return dataclasses.replace(rows, task_type=fields.problem, labeled={**labeled, "_registry": new_registry})
