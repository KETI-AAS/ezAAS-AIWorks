# 추론 준비에 쓰는 화면값 셋(입력 종류 · 출력 대상 · 출력 이름)을 받아 검사하고 저장 꼴로 바꾼다. 순수 함수 · FastAPI 를 모른다.
# 머리글 X-Inference-Fields = encodeURIComponent(JSON) — {"modality": {"value", "source"}, "output_target": …, "output_dimensions": …}.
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
SOURCES = ("aas", "screen")
NAME_MAX_CHARS = 200  # output_target
DIMENSION_NAME_MAX_CHARS = 128  # 엔진 계약의 출력 이름 상한
DIMENSIONS_MAX = 64
_CTRL = re.compile(r"[\x00-\x1f\x7f]")


@dataclass(frozen=True)
class InferenceFields:
    modality: str
    modality_source: str
    output_target: str
    output_target_source: str
    output_dimensions: tuple[str, ...]
    output_dimensions_source: str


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
    if modality not in MODALITIES:
        raise _bad("X-Inference-Fields 의 modality 는 tabular · image · audio 중 하나여야 한다")
    return InferenceFields(modality, m_src, _name(target, "output_target"), t_src, _dimensions(dims), d_src)


def registry_entries(fields: InferenceFields) -> dict:
    """details._registry 에 둘 칸 셋. 값마다 출처를 붙인다."""
    return {
        "modality": {"value": fields.modality, "source": fields.modality_source},
        "output_target": {"value": fields.output_target, "source": fields.output_target_source},
        # 엔진 모양: 이름마다 객체 하나, size 는 늘 null(뜻 칸 없음)
        "output_dimensions": {"value": [{"name": n, "size": None} for n in fields.output_dimensions],
                              "source": fields.output_dimensions_source},
    }


def sources_summary(fields: InferenceFields) -> str:
    """로그용 한 줄. 출처 낱말만 싣는다."""
    return (f"modality={fields.modality_source},output_target={fields.output_target_source},"
            f"output_dimensions={fields.output_dimensions_source}")


def with_output_target(rows: DatasetRows, fields: InferenceFields | None) -> DatasetRows:
    """엔진이 읽는 labeled._registry.annotation.target.column_name 에 출력 대상을 둔다.
    첨부 annotation 표가 이미 타깃을 줬으면 첨부가 이긴다. 있던 다른 키(file · issue · category_names)는 그대로 둔다."""
    if fields is None or rows.labeled is None:
        return rows
    registry = rows.labeled.get("_registry") or {}
    note = registry.get("annotation") or {}
    target = note.get("target") or {}
    if target.get("column_name") is not None:
        return rows
    new_target = {**target, "column_name": fields.output_target, "source": fields.output_target_source}
    new_registry = {**registry, "annotation": {**note, "target": new_target}}
    return dataclasses.replace(rows, labeled={**rows.labeled, "_registry": new_registry})
