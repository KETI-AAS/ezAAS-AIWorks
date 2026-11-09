# AIDataset 서브모델 → 데이터셋 행 값. 순수 함수: 네트워크 · DB 를 모르고 입력 dict 를 고치지 않는다.
# 못 찾거나 못 쓰면 등록을 막지 않고 알림 낱말만 돌려준다(엔진이 degraded 로 판정한다).
import hashlib
import json
from dataclasses import dataclass
from typing import Any

from .aasx import _version_label
from .errors import RegistrationError
from .nameplate import _convert, find_property, find_submodel

DATASET_SEMANTIC_IDS = ("https://admin-shell.io/idta/SubmodelTemplate/AIDataset/1/0",)
DATASET_ID_SHORTS = ("AIDataset", "AIDATASET")
REGISTRY_KEY = "_registry"
PRODUCT_URI_ID_SHORT = "URIOfTheProduct"
TOP = ("Labeled", "SizeInformation", "MetaData", "ContactInformation", "BoundaryConditions", "Storage")


@dataclass(frozen=True)
class DatasetRows:
    product_aas_identifier: str
    name: str
    task_type: str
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


def extract(
    environment: dict, *, semantic_ids: tuple[str, ...] = (), id_shorts: tuple[str, ...] = DATASET_ID_SHORTS
) -> tuple[DatasetRows | None, tuple[str, ...]]:
    """(행 값 또는 None, 알림 낱말). 없거나 못 쓰면 None — 등록은 계속(짝은 미정 데이터셋)."""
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
    task_type, annotation_file = "unknown", None
    if labeled is not None and labeled_el is not None:
        for kind in ("Classification", "Regression"):
            kind_el = _child(labeled_el, kind)
            if kind_el is not None:
                task_type = kind.lower()
                af = _child(kind_el, "AnnotationFile")
                value = (af.get("value") if af and af.get("modelType") == "File" else None) or ""
                annotation_file = value.strip() or None
                break

    metadata = dict(converted.get("MetaData") or {})
    if "Storage" in converted:
        if REGISTRY_KEY in metadata:
            raise RegistrationError(500, "registration.reserved_key", "MetaData 에 예약된 키가 이미 있다")
        metadata[REGISTRY_KEY] = {"aas_storage": converted["Storage"]}

    return (
        DatasetRows(
            product_aas_identifier=product,
            name=find_property(sm, "Name") or product,
            task_type=task_type,
            version=_version_label(sm),
            content_hash=content_hash(environment, sm),
            labeled=labeled,
            size_information=converted.get("SizeInformation") or {},
            metadata=metadata,
            contact_information=converted.get("ContactInformation"),
            boundary_conditions=converted.get("BoundaryConditions"),
            annotation_file=annotation_file,
            skipped=tuple(skipped),
        ),
        (),
    )
