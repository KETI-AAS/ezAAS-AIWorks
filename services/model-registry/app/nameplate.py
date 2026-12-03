# 명판 서브모델 찾기와 일곱 칸 옮기기. 순수 함수: 입력 dict 를 고치지 않는다.
# 규칙은 DE-API-계약 「화면이 쓰는 행」: 칸 이름 = 컬렉션 idShort.
# 찾기는 semanticId(규격 값 + 설정으로 더한 값) 먼저, 그다음 idShort 목록. 데이터셋 서브모델도 같은 찾기를 쓴다.
from typing import Any

from .errors import RegistrationError

# Hub 실측 2026-11-24(서버2 거울 · 목록 조건 212 건): semanticId ezmodel-hub SubmodelTemplate 189 · ezmodel-hub Submodel 1 · IDTA 22, idShort 는 212 건 모두 AIModelNameplateForManufacturing
NAMEPLATE_SEMANTIC_IDS = (
    "https://admin-shell.io/idta/SubmodelTemplate/AIModelNameplate/1/0",
    "https://ezmodel-hub.re.kr/SubmodelTemplate/AIModelNameplateForManufacturing/1/0",
    "https://ezmodel-hub.re.kr/Submodel/AIModelNameplateForManufacturing/1/0",
)
NAMEPLATE_ID_SHORTS = ("AIModelNameplate", "AINAMEPLATE", "AIModelNameplateForManufacturing")
COLUMNS = {
    "contact_information": "ContactInformation",
    "kind_of_learning": "KindOfLearning",
    "inputs": "Inputs",
    "outputs": "Outputs",
    "training_results": "TrainingResults",
    "details": "Details",
    "ai_type_specific_information": "AITypeSpecificInformation",
}
# 실제 Hub 명판은 KindOfLearning 을 컬렉션 없이 여러 언어 글로 바로 적는다(로컬 묶음 실측 2026-12-03: 명판이 든 29 개 모두). 이 칸만 받는다
BARE_TEXT_ID_SHORTS = ("KindOfLearning",)


def _convert(el: dict[str, Any], path: str, skipped: list[dict[str, str]]) -> tuple[bool, Any]:
    """(옮겼는가, 값). 지원하지 않는 종류는 skipped 에 적고 (False, None)."""
    mt = el.get("modelType")
    if mt in ("Property", "File"):
        return True, el.get("value")
    if mt == "MultiLanguageProperty":
        return True, {v["language"]: v["text"] for v in el.get("value") or []}
    if mt == "Range":
        # AAS 값 그대로(글 · 변환 없음). 없는 쪽 키는 만들지 않는다. 엔진 prep/ranges.py 는 min · max 가 둘 다 숫자일 때만 범위로 읽고 valueType 은 무시한다
        return True, {k: el[k] for k in ("min", "max", "valueType") if el.get(k) not in (None, "")}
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


def _first_semantic_id(sm: dict) -> str:
    keys = (sm.get("semanticId") or {}).get("keys") or []
    if keys and isinstance(keys[0], dict):
        return str(keys[0].get("value") or "").strip()
    return ""


def find_submodel(
    environment: dict, *, semantic_ids: tuple[str, ...], id_shorts: tuple[str, ...], missing_code: str, label: str
) -> dict:
    """semanticId 로 먼저, 없으면 idShort 로 서브모델 하나를 찾는다. 글자 그대로 맞대고(앞뒤 공백만 뗌) 값은 문장에 싣지 않는다."""
    ambiguous_code = missing_code.replace("_missing", "_ambiguous")
    submodels = [s for s in environment.get("submodels", []) if isinstance(s, dict)]
    wanted_sem = {v.strip() for v in semantic_ids}
    wanted_ids = {v.strip() for v in id_shorts}
    for found in (
        [s for s in submodels if _first_semantic_id(s) in wanted_sem],
        [s for s in submodels if str(s.get("idShort") or "").strip() in wanted_ids],
    ):
        if len(found) > 1:
            raise RegistrationError(422, ambiguous_code, f"{label} 서브모델이 둘 이상입니다")
        if found:
            return found[0]
    raise RegistrationError(
        422, missing_code, f"{label} 서브모델이 없습니다(받는 semanticId · idShort 목록에 맞는 것이 없다)"
    )


def _find_nameplate(environment: dict, extra_semantic_ids: tuple[str, ...] = ()) -> dict:
    return find_submodel(
        environment,
        semantic_ids=NAMEPLATE_SEMANTIC_IDS + tuple(extra_semantic_ids),
        id_shorts=NAMEPLATE_ID_SHORTS,
        missing_code="registration.nameplate_missing",
        label="명판",
    )


def extract(environment: dict, *, semantic_ids: tuple[str, ...] = ()) -> dict:
    """명판 서브모델의 일곱 컬렉션을 {columns, skipped, submodel_id} 로 옮긴다."""
    sm = _find_nameplate(environment, semantic_ids)
    top = {e.get("idShort"): e for e in sm.get("submodelElements") or []}
    skipped: list[dict[str, str]] = []
    columns: dict[str, dict] = {}
    for col, id_short in COLUMNS.items():
        el = top.get(id_short)
        if el is None:
            columns[col] = {}
        elif el.get("modelType") == "MultiLanguageProperty" and id_short in BARE_TEXT_ID_SHORTS:
            # 엔진이 만드는 컬렉션 꼴(KindOfLearning 안의 KindOfLearning)을 옮긴 값과 같게 한 겹 싼다. 언어는 고르지 않는다
            columns[col] = {id_short: _convert(el, id_short, skipped)[1]}
        elif el.get("modelType") != "SubmodelElementCollection":
            skipped.append({"path": id_short, "modelType": str(el.get("modelType"))})
            columns[col] = {}
        else:
            columns[col] = _convert(el, id_short, skipped)[1]
    return {"columns": columns, "skipped": skipped, "submodel_id": sm["id"]}


PRODUCT_URI_ID_SHORT = "URIOfTheProduct"


def find_property(submodel: dict, id_short: str) -> str | None:
    """서브모델 안 Property 값(앞뒤 공백 뗌). 얕은 것부터 찾고, 값이 비면 다음 후보로 간다. 없으면 None."""
    level = list(submodel.get("submodelElements") or [])
    while level:
        for el in level:
            if el.get("idShort") == id_short and el.get("modelType") == "Property":
                value = (el.get("value") or "").strip()
                if value:
                    return value
        level = [c for el in level if isinstance(el.get("value"), list) for c in el["value"] if isinstance(c, dict)]
    return None


def product_uri(environment: dict, *, semantic_ids: tuple[str, ...] = ()) -> str:
    """명판 안 URIOfTheProduct 값(ai_model.product_aas_identifier). 얕은 것부터 찾는다."""
    value = find_property(_find_nameplate(environment, semantic_ids), PRODUCT_URI_ID_SHORT)
    if value is None:
        raise RegistrationError(422, "registration.product_uri_missing", "명판에 URIOfTheProduct 값이 없습니다")
    return value
