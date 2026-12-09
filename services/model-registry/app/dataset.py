# AIDataset 서브모델 → 데이터셋 행 값. 순수 함수: 네트워크 · DB 를 모르고 입력 dict 를 고치지 않는다.
# 못 찾거나 못 쓰면 None 과 알림 낱말을 돌려준다(register.read_aas 가 거절한다).
import dataclasses
import hashlib
import json
from dataclasses import dataclass
from typing import Any

from .aasx import version_label
from .errors import RegistrationError
from .nameplate import _convert, find_property, find_submodel

# Hub 실측 2026-11-24(서버2 거울 · 목록 조건 212 건): semanticId ezmodel-hub SubmodelTemplate 189 · ezmodel-hub Submodel 1 · IDTA 22, idShort 는 212 건 모두 AIDatasetForManufacturing
DATASET_SEMANTIC_IDS = (
    "https://admin-shell.io/idta/SubmodelTemplate/AIDataset/1/0",
    "https://ezmodel-hub.re.kr/SubmodelTemplate/AIDatasetForManufacturing/1/0",
    "https://ezmodel-hub.re.kr/Submodel/AIDatasetForManufacturing/1/0",
)
DATASET_ID_SHORTS = ("AIDataset", "AIDATASET", "AIDatasetForManufacturing")
REGISTRY_KEY = "_registry"
TRAIN_CONTRACT_KEY = "aiworks_train_contract"  # 등록이 쓰는 예약 열쇠(db_contract.CONTRACT_KEY 와 같은 글)
PRODUCT_URI_ID_SHORT = "URIOfTheProduct"
TOP = ("Labeled", "SizeInformation", "MetaData", "ContactInformation", "BoundaryConditions")


@dataclass(frozen=True)
class DatasetRows:
    product_aas_identifier: str
    name: str
    task_type: str  # classification | regression | unknown. 화면 A4 답이 오면 그 값으로 바뀐다(with_dataset_screen_values)
    problem: str | None  # AAS 가 고른 문제 종류(없으면 None) - labeled._registry.problem 의 처음 값. 화면 A4 가 오면 _registry.problem 이 덮는다
    version: str
    content_hash: str
    labeled: dict | None
    size_information: dict
    metadata: dict
    contact_information: dict | None
    boundary_conditions: dict | None
    annotation_file: str | None
    skipped: tuple[dict[str, str], ...]


def _dump(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _semantic_values(node: Any, out: set[str]) -> None:
    if isinstance(node, dict):
        sem = node.get("semanticId")
        if isinstance(sem, dict):
            for key in sem.get("keys") or []:
                if isinstance(key, dict) and key.get("value"):
                    out.add(str(key["value"]))
        for v in node.values():
            _semantic_values(v, out)
    elif isinstance(node, list):
        for v in node:
            _semantic_values(v, out)


def content_hash(environment: dict, submodel: dict) -> str:
    """서브모델 + 안에서 가리킨 conceptDescriptions(id 순)의 정규화 JSON SHA-256 hex."""
    wanted: set[str] = set()
    _semantic_values(submodel, wanted)
    cds = sorted(
        (cd for cd in environment.get("conceptDescriptions", []) if isinstance(cd, dict) and cd.get("id") in wanted),
        key=lambda cd: str(cd.get("id")),
    )
    return hashlib.sha256((_dump(submodel) + _dump(cds)).encode("utf-8")).hexdigest()


def _top_elements(sm: dict) -> dict[str, dict]:
    """맨 위 요소를 소문자 idShort 로 모은다(실제 파일은 대소문자가 어긋난다)."""
    out: dict[str, dict] = {}
    for el in sm.get("submodelElements") or []:
        if isinstance(el, dict) and isinstance(el.get("idShort"), str):
            out.setdefault(el["idShort"].lower(), el)
    return out


def _child(el: dict, name: str) -> dict | None:
    children = el.get("value")
    if not isinstance(children, list):
        return None
    for c in children:
        if isinstance(c, dict) and str(c.get("idShort") or "").lower() == name.lower():
            return c
    return None


def _has_value(el: Any) -> bool:
    """자손 Property · File · MultiLanguageProperty · Range 가운데 비지 않은 값이 하나라도 있는가."""
    if not isinstance(el, dict):
        return False
    mt, value = el.get("modelType"), el.get("value")
    if mt in ("Property", "File"):
        return bool(str(value or "").strip())
    if mt == "MultiLanguageProperty":
        return any(str(v.get("text") or "").strip() for v in value or [] if isinstance(v, dict))
    if mt == "Range":
        return any(str(el.get(k) or "").strip() for k in ("min", "max"))
    return isinstance(value, list) and any(_has_value(c) for c in value)


def _pick_problem(labeled_el: dict) -> tuple[dict | None, str | None, bool]:
    """(고른 종류 요소, 종류 이름, 모호한가). 실물은 두 종류가 다 있고 한쪽이 빈값이다."""
    kinds = [(k, c) for k in ("Classification", "Regression") if (c := _child(labeled_el, k)) is not None]
    filled = [(k, c) for k, c in kinds if _has_value(c)]
    if len(filled) == 1:
        return filled[0][1], filled[0][0].lower(), False
    if len(filled) > 1:
        return None, None, True
    if len(kinds) == 1:
        return kinds[0][1], kinds[0][0].lower(), False
    return None, None, False


def top_level_name(sm: dict) -> str | None:
    """데이터셋 서브모델 맨 위(submodelElements 바로 아래)의 Name Property 값(앞뒤 공백 뗌). 없거나 비면 None.
    안쪽 컬렉션의 Name(파일 항목 이름 등)은 데이터셋 이름이 아니다 — 화면(lib/register/aas-dataset-name.ts)도 같은 규칙을 따른다."""
    for el in sm.get("submodelElements") or []:
        if el.get("idShort") == "Name" and el.get("modelType") == "Property":
            value = (el.get("value") or "").strip()
            if value:
                return value
    return None


def extract(
    environment: dict, *, semantic_ids: tuple[str, ...] = (), id_shorts: tuple[str, ...] = DATASET_ID_SHORTS
) -> tuple[DatasetRows | None, tuple[str, ...]]:
    """(행 값 또는 None, 알림 낱말). 없거나 못 쓰면 None - 등록 쪽(register.read_aas)이 dataset_missing 으로 거절한다."""
    try:
        sm = find_submodel(
            environment,
            semantic_ids=DATASET_SEMANTIC_IDS + tuple(semantic_ids),
            id_shorts=id_shorts,
            missing_code="registration.dataset_missing",
            label="데이터셋",
        )
    except RegistrationError as e:
        return None, ("dataset_ambiguous" if e.code.endswith("_ambiguous") else "dataset_missing",)
    product = find_property(sm, PRODUCT_URI_ID_SHORT)
    if product is None:
        return None, ("dataset_product_uri_missing",)

    skipped: list[dict[str, str]] = []
    top = _top_elements(sm)
    converted: dict[str, Any] = {}
    for name in TOP:
        el = top.get(name.lower())
        if el is None:
            continue
        if el.get("modelType") != "SubmodelElementCollection":
            skipped.append({"path": name, "modelType": str(el.get("modelType"))})
            continue
        converted[name] = _convert(el, name, skipped)[1]

    labeled = converted.get("Labeled")
    labeled_el = top.get("labeled")
    problem, annotation_file, notes = None, None, []
    if labeled is not None and labeled_el is not None:
        kind_el, problem, ambiguous = _pick_problem(labeled_el)
        if ambiguous:
            notes.append("dataset_problem_ambiguous")
        af = _child(kind_el, "AnnotationFile") if kind_el is not None else None  # 고른 종류 아래에서만
        value = (af.get("value") if af and af.get("modelType") == "File" else None) or ""
        annotation_file = value.strip() or None

    metadata = dict(converted.get("MetaData") or {})
    if TRAIN_CONTRACT_KEY in metadata:
        raise RegistrationError(422, "registration.reserved_key", "MetaData 에 예약된 키가 이미 있다")
    storage_el = top.get("storage")
    if storage_el is not None:
        if REGISTRY_KEY in metadata:
            raise RegistrationError(500, "registration.reserved_key", "MetaData 에 예약된 키가 이미 있다")
        ok, storage = _convert(storage_el, "Storage", skipped)  # 실물 · 규격은 Property(경로 글), 컬렉션이어도 받는다
        if ok:
            metadata[REGISTRY_KEY] = {"aas_storage": storage.strip() if isinstance(storage, str) else storage}

    return (
        DatasetRows(
            product_aas_identifier=product,
            name=top_level_name(sm) or product,
            task_type=problem or "unknown",
            problem=problem,
            version=find_property(sm, "Version") or version_label(sm),
            content_hash=content_hash(environment, sm),
            labeled=labeled,
            size_information=converted.get("SizeInformation") or {},
            metadata=metadata,
            contact_information=converted.get("ContactInformation"),
            boundary_conditions=converted.get("BoundaryConditions"),
            annotation_file=annotation_file,
            skipped=tuple(skipped),
        ),
        tuple(notes),
    )


# AAS 의 데이터셋 Name 칸이 이 글(trim · 대소문자 무시)이면 값이 없는 것으로 본다 — 화면 lib/registry/dataset-name.ts PLACEHOLDERS 와 같은 목록.
NAME_PLACEHOLDERS = frozenset({"null", "none", "nil", "undefined", "n/a", "na", "-", "--"})


def aas_name_missing(name: str | None, product: str) -> bool:
    """AAS 가 데이터셋 이름을 주지 않았나: 비었거나 · 빈 자리 글이거나 · extract 가 Name 대신 넣은 제품 주소 그대로."""
    t = (name or "").strip()
    return t == "" or t.lower() in NAME_PLACEHOLDERS or t == product


def with_screen_title(rows: DatasetRows, title: str | None) -> DatasetRows:
    """AAS 에 데이터셋 이름이 없을 때만 등록 2단계 제목을 이름으로(사람 11-30). 이름이 있거나 제목이 없으면 그대로. 입력은 고치지 않는다."""
    t = (title or "").strip()
    if not t or not aas_name_missing(rows.name, rows.product_aas_identifier):
        return rows
    return dataclasses.replace(rows, name=t)
