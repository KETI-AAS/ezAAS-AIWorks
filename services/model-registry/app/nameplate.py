# 명판(AINAMEPLATE) 일곱 칸 옮기기. 순수 함수: 입력 dict 를 고치지 않는다.
# 규칙은 DE-API-계약 「화면이 쓰는 행」: 칸 이름 = 컬렉션 idShort.
from typing import Any

from .errors import RegistrationError

NAMEPLATE_ID_SHORT = "AINAMEPLATE"
COLUMNS = {
    "contact_information": "ContactInformation",
    "kind_of_learning": "KindOfLearning",
    "inputs": "Inputs",
    "outputs": "Outputs",
    "training_results": "TrainingResults",
    "details": "Details",
    "ai_type_specific_information": "AITypeSpecificInformation",
}


def _convert(el: dict[str, Any], path: str, skipped: list[dict[str, str]]) -> tuple[bool, Any]:
    """(옮겼는가, 값). 지원하지 않는 종류는 skipped 에 적고 (False, None)."""
    mt = el.get("modelType")
    if mt in ("Property", "File"):
        return True, el.get("value")
    if mt == "MultiLanguageProperty":
        return True, {v["language"]: v["text"] for v in el.get("value") or []}
    if mt == "SubmodelElementCollection":
        out: dict[str, Any] = {}
        for child in el.get("value") or []:
            name = child.get("idShort", "")
            ok, val = _convert(child, f"{path}/{name}", skipped)
            if ok:
                out[name] = val
        return True, out
    if mt == "SubmodelElementList":
        items: list[Any] = []
        for i, child in enumerate(el.get("value") or []):
            name = child.get("idShort") or str(i)
            ok, val = _convert(child, f"{path}/{name}", skipped)
            if ok:
                items.append(val)
        return True, items
    skipped.append({"path": path, "modelType": str(mt)})
    return False, None


def _find_nameplate(environment: dict) -> dict:
    found = [s for s in environment.get("submodels", []) if s.get("idShort") == NAMEPLATE_ID_SHORT]
    if not found:
        raise RegistrationError(422, "registration.nameplate_missing", "AINAMEPLATE 서브모델이 없습니다")
    if len(found) > 1:
        raise RegistrationError(422, "registration.nameplate_ambiguous", "AINAMEPLATE 서브모델이 둘 이상입니다")
    return found[0]


def extract(environment: dict) -> dict:
    """명판 서브모델의 일곱 컬렉션을 {columns, skipped, submodel_id} 로 옮긴다."""
    sm = _find_nameplate(environment)
    top = {e.get("idShort"): e for e in sm.get("submodelElements") or []}
    skipped: list[dict[str, str]] = []
    columns: dict[str, dict] = {}
    for col, id_short in COLUMNS.items():
        el = top.get(id_short)
        if el is None:
            columns[col] = {}
        elif el.get("modelType") != "SubmodelElementCollection":
            skipped.append({"path": id_short, "modelType": str(el.get("modelType"))})
            columns[col] = {}
        else:
            columns[col] = _convert(el, id_short, skipped)[1]
    return {"columns": columns, "skipped": skipped, "submodel_id": sm["id"]}


PRODUCT_URI_ID_SHORT = "URIOfTheProduct"


def product_uri(environment: dict) -> str:
    """명판 안 URIOfTheProduct 값(ai_model.product_aas_identifier). 얕은 것부터 찾는다."""
    level = list(_find_nameplate(environment).get("submodelElements") or [])
    while level:
        for el in level:
            if el.get("idShort") == PRODUCT_URI_ID_SHORT and el.get("modelType") == "Property":
                value = (el.get("value") or "").strip()
                if value:
                    return value
        level = [c for el in level if isinstance(el.get("value"), list) for c in el["value"] if isinstance(c, dict)]
    raise RegistrationError(422, "registration.product_uri_missing", "명판에 URIOfTheProduct 값이 없습니다")
