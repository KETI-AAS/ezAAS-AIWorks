"""Hub 가 쓰는 명판 · 데이터셋 템플릿 꼴(2026-11-24 서버2 거울 실측 — IDTA · ezmodel-hub SubmodelTemplate · ezmodel-hub Submodel)이
등록의 찾기에 걸리는지. 못 보는 것: 실제 Hub 자료 전체(212 건 미리 셈이 본다 — docs 0135-증거)."""
import pytest

from app import dataset, nameplate
from app.errors import RegistrationError

FORMS = {
    "IDTA": "https://admin-shell.io/idta/SubmodelTemplate/{}/1/0",
    "ezmodel SubmodelTemplate": "https://ezmodel-hub.re.kr/SubmodelTemplate/{}ForManufacturing/1/0",
    "ezmodel Submodel": "https://ezmodel-hub.re.kr/Submodel/{}ForManufacturing/1/0",
}


def _sm(id_short: str, semantic: str | None) -> dict:
    sm = {"modelType": "Submodel", "id": f"urn:t:{id_short}", "idShort": id_short, "submodelElements": []}
    if semantic:
        sm["semanticId"] = {"type": "ExternalReference", "keys": [{"type": "GlobalReference", "value": semantic}]}
    return sm


def _env(*sms: dict) -> dict:
    return {"assetAdministrationShells": [], "submodels": list(sms), "conceptDescriptions": []}


@pytest.mark.parametrize("form", FORMS)
def test_명판은_Hub_세_꼴의_semanticId_로_찾힌다(form):
    sem = FORMS[form].format("AIModelNameplate")
    found = nameplate._find_nameplate(_env(_sm("Other", None), _sm("Whatever", sem)))
    assert found["id"] == "urn:t:Whatever"


@pytest.mark.parametrize("form", FORMS)
def test_데이터셋은_Hub_세_꼴의_semanticId_로_찾힌다(form):
    sem = FORMS[form].format("AIDataset")
    rows, notes = dataset.extract(_env(_sm("Other", None), _sm("Whatever", sem)))
    assert notes == ("dataset_product_uri_missing",)  # 찾았고(빠진 것은 다음 칸) — 못 찾으면 dataset_missing


def test_Hub_idShort_만으로도_명판과_데이터셋이_찾힌다():
    env = _env(_sm("AIModelNameplateForManufacturing", None), _sm("AIDatasetForManufacturing", None))
    assert nameplate._find_nameplate(env)["idShort"] == "AIModelNameplateForManufacturing"
    assert dataset.extract(env)[1] == ("dataset_product_uri_missing",)


def test_엉뚱한_semanticId_와_idShort_는_찾히지_않는다():
    env = _env(_sm("AIModelNameplateForMining", "https://ezmodel-hub.re.kr/SubmodelTemplate/AIModelNameplateForMining/1/0"),
               _sm("AIDatasetForMining", "https://example.test/SubmodelTemplate/AIDatasetForManufacturing/1/0"))
    with pytest.raises(RegistrationError) as ei:
        nameplate._find_nameplate(env)
    assert ei.value.code == "registration.nameplate_missing"
    assert dataset.extract(env) == (None, ("dataset_missing",))
