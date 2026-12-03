# 손으로 만든 AAS JSON dict 만 본다. 실제 Hub AASX 의 명판은 못 본다 — 따로 real_aasx 시험으로 본다.
import copy

import pytest

from app.errors import RegistrationError
from app.nameplate import extract, product_uri


def _prop(name, value=None):
    el = {"modelType": "Property", "idShort": name, "valueType": "xs:string"}
    if value is not None:
        el["value"] = value
    return el


def _coll(name, items):
    return {"modelType": "SubmodelElementCollection", "idShort": name, "value": items}


def _env(*elements):
    return {"submodels": [{"id": "urn:sm:np", "idShort": "AINAMEPLATE", "modelType": "Submodel",
                           "submodelElements": list(elements)}]}


def test_다섯_종류를_규칙대로_옮기고_없는_칸은_빈_dict_입력은_그대로():
    mlp = {"modelType": "MultiLanguageProperty", "idShort": "Name",
           "value": [{"language": "ko", "text": "이름"}, {"language": "en", "text": "name"}]}
    lst = {"modelType": "SubmodelElementList", "idShort": "Tags",
           "value": [{"modelType": "Property", "valueType": "xs:string", "value": "a"},
                     _coll("ignored", [_prop("x", "1")])]}
    f = {"modelType": "File", "idShort": "Doc", "contentType": "text/plain", "value": "/aasx/files/../a.txt"}
    env = _env(
        _coll("ContactInformation", [_prop("Mail", "a@b"), _prop("Empty"), mlp]),
        _coll("Details", [lst, f]),
    )
    before = copy.deepcopy(env)
    r = extract(env)
    assert env == before
    c = r["columns"]
    assert list(c) == ["contact_information", "kind_of_learning", "inputs", "outputs",
                       "training_results", "details", "ai_type_specific_information"]
    assert c["contact_information"] == {"Mail": "a@b", "Empty": None, "Name": {"ko": "이름", "en": "name"}}
    assert c["details"] == {"Tags": ["a", {"x": "1"}], "Doc": "/aasx/files/../a.txt"}
    assert c["inputs"] == {} and c["ai_type_specific_information"] == {}
    assert r["skipped"] == [] and r["submodel_id"] == "urn:sm:np"


@pytest.mark.parametrize("env", [{"submodels": [{"id": "x", "idShort": "Other"}]}])
def test_AINAMEPLATE_가_없으면_nameplate_missing(env):
    with pytest.raises(RegistrationError) as ei:
        extract(env)
    assert (ei.value.status, ei.value.code) == (422, "registration.nameplate_missing")


def test_지원하지_않는_요소는_빼고_경로와_함께_skipped_에_적는다():
    blob = {"modelType": "Blob", "idShort": "Limit", "contentType": "text/plain", "value": "MQ=="}
    env = _env(_coll("Details", [_prop("A", "1"), _coll("Sub", [blob])]))
    r = extract(env)
    assert r["columns"]["details"] == {"A": "1", "Sub": {}}
    assert r["skipped"] == [{"path": "Details/Sub/Limit", "modelType": "Blob"}]


def _mlp(name, **texts):
    return {"modelType": "MultiLanguageProperty", "idShort": name, "value": [{"language": k, "text": v} for k, v in texts.items()]}


@pytest.mark.parametrize("texts", [{"en": "Supervised"}, {"en": "Supervised", "ko": "지도 학습"}, {}])
def test_KindOfLearning_은_여러_언어_글로_바로_와도_엔진_컬렉션_꼴과_같은_값이_된다(texts):
    bare = _mlp("KindOfLearning", **texts)
    env = _env(bare)
    before = copy.deepcopy(env)
    real, engine = extract(env), extract(_env(_coll("KindOfLearning", [bare])))
    assert env == before
    assert real["columns"]["kind_of_learning"] == engine["columns"]["kind_of_learning"] == {"KindOfLearning": texts}
    assert real["skipped"] == engine["skipped"] == []


def test_KindOfLearning_글에_value_가_아예_없어도_빈_사전으로_옮긴다():
    r = extract(_env({"modelType": "MultiLanguageProperty", "idShort": "KindOfLearning"}))
    assert (r["columns"]["kind_of_learning"], r["skipped"]) == ({"KindOfLearning": {}}, [])


@pytest.mark.parametrize("el", [_prop("KindOfLearning", "x")] + [
    _mlp(n, en="x") for n in ("ContactInformation", "Inputs", "Outputs", "TrainingResults", "Details", "AITypeSpecificInformation")
], ids=lambda el: f"{el['idShort']}-{el['modelType']}")
def test_다른_칸의_여러_언어_글과_KindOfLearning_의_다른_종류는_그대로_건너뛴다(el):
    r = extract(_env(el))
    assert not any(r["columns"].values())
    assert r["skipped"] == [{"path": el["idShort"], "modelType": el["modelType"]}]


def _range(name, **kw):
    return {"modelType": "Range", "idShort": name, "valueType": "xs:double", **kw}


def test_Range_는_min_max_valueType_을_AAS_값_그대로_옮기고_건너뜀에_안_적는다():
    inputs = _coll("Inputs", [
        _range("Temp", min="0.5", max="10"),
        _range("OnlyMin", min="1"),
        _range("OnlyMax", max="9"),
        _range("Empty"),
        _coll("Dim", [_range("Nested", min="-1", max="1")]),
        {"modelType": "SubmodelElementList", "idShort": "L", "value": [_range("A", min="2", max="3")]},
    ])
    env = _env(inputs)
    before = copy.deepcopy(env)
    r = extract(env)
    assert env == before
    assert r["skipped"] == []
    assert r["columns"]["inputs"] == {
        "Temp": {"min": "0.5", "max": "10", "valueType": "xs:double"},
        "OnlyMin": {"min": "1", "valueType": "xs:double"},
        "OnlyMax": {"max": "9", "valueType": "xs:double"},
        "Empty": {"valueType": "xs:double"},
        "Dim": {"Nested": {"min": "-1", "max": "1", "valueType": "xs:double"}},
        "L": [{"min": "2", "max": "3", "valueType": "xs:double"}],
    }


def test_URIOfTheProduct_는_안쪽까지_찾고_없거나_비면_product_uri_missing():
    nested = _env(_coll("Details", [_coll("General", [_prop("URIOfTheProduct", " urn:p:1 ")])]))
    assert product_uri(nested) == "urn:p:1"
    for env in (_env(_coll("Details", [])), _env(_prop("URIOfTheProduct", "  "))):
        with pytest.raises(RegistrationError) as ei:
            product_uri(env)
        assert (ei.value.status, ei.value.code) == (422, "registration.product_uri_missing")


NP_SEM = "https://admin-shell.io/idta/SubmodelTemplate/AIModelNameplate/1/0"


def _sm(id_short, sem=None, sm_id="urn:sm:x", elements=()):
    sm = {"id": sm_id, "idShort": id_short, "modelType": "Submodel", "submodelElements": list(elements)}
    if sem:
        sm["semanticId"] = {"type": "ExternalReference", "keys": [{"type": "GlobalReference", "value": sem}]}
    return sm


def test_finds_nameplate_by_idta_semantic_id():
    env = {"submodels": [_sm("Other"), _sm("whatever", NP_SEM, "urn:sm:np")]}
    assert extract(env)["submodel_id"] == "urn:sm:np"


def test_finds_nameplate_by_configured_semantic_id():
    """실제 템플릿 꼴의 대역이다 - 지어낸 semanticId 만 쓰므로 실제 값은 이 시험이 못 본다."""
    odd = "urn:example:variant:nameplate"
    env = {"submodels": [_sm("Odd", odd, "urn:sm:np", [_prop("URIOfTheProduct", "urn:p")])]}
    assert extract(env, semantic_ids=(odd,))["submodel_id"] == "urn:sm:np"
    assert product_uri(env, semantic_ids=(odd,)) == "urn:p"
    with pytest.raises(RegistrationError) as ei:
        extract(env)
    assert (ei.value.status, ei.value.code) == (422, "registration.nameplate_missing")


def test_finds_nameplate_by_id_short_and_rejects_outside():
    for name in ("AIModelNameplate", "AINAMEPLATE"):
        assert extract({"submodels": [_sm(name, sm_id="urn:sm:a")]})["submodel_id"] == "urn:sm:a"
    both = {"submodels": [_sm("AIModelNameplate", sm_id="1"), _sm("AINAMEPLATE", sm_id="2")]}
    with pytest.raises(RegistrationError) as ei:
        extract(both)
    assert (ei.value.status, ei.value.code) == (422, "registration.nameplate_ambiguous")
    for outside in ("aimodelnameplate", "AIModelNameplate2"):  # 글자 그대로 맞댄다
        with pytest.raises(RegistrationError) as ei:
            extract({"submodels": [_sm(outside)]})
        assert ei.value.code == "registration.nameplate_missing"
