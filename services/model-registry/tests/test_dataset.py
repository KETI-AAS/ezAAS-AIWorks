# 손으로 만든 AAS JSON dict 만 본다(지어낸 값). 실제 템플릿의 semanticId · idShort 는 못 본다 - real_aasx 시험이 본다.
import copy

import pytest

from app.dataset import content_hash, extract
from app.errors import RegistrationError


def _prop(name, value):
    return {"modelType": "Property", "idShort": name, "valueType": "xs:string", "value": value}


def _coll(name, items):
    return {"modelType": "SubmodelElementCollection", "idShort": name, "value": items}


def _ai4i(sem="urn:example:cd:uri"):
    return {
        "id": "urn:sm:ds", "idShort": "AIDataset", "modelType": "Submodel",
        "administration": {"version": "2", "revision": "3"},
        "submodelElements": [
            {**_prop("URIOfTheProduct", "urn:example:dataset:ai4i"),
             "semanticId": {"type": "ExternalReference", "keys": [{"type": "GlobalReference", "value": sem}]}},
            _coll("labeled", [  # 실제 파일처럼 대소문자가 어긋난 idShort
                _coll("Classification", [
                    {"modelType": "File", "idShort": "AnnotationFile", "contentType": "text/csv",
                     "value": "/aasx/suppl/ai4i_annotation.csv"},
                    _coll("Labels", [_coll("Normal", [_prop("ClassName", "0")]),
                                     _coll("Failure", [_prop("ClassName", "1")])]),
                ])]),
            _coll("MetaData", [_prop("Name", "AI4I"),
                               _coll("AdditionalInformation", [_prop("TargetVariable", "machine_failure")])]),
            _coll("SizeInformation", [_prop("NumberOfRows", "10000")]),
            _prop("Storage", "urn:example:storage"),
            _prop("Version", "9.1"),
            _coll("ContactInformation", [_prop("Mail", "a@example.test")]),
        ],
    }


def _without(name):
    sm = _ai4i()
    sm["submodelElements"] = [e for e in sm["submodelElements"] if e["idShort"] != name]
    return sm


def test_extracts_ai4i_dataset():
    env = {"submodels": [_ai4i()]}
    before = copy.deepcopy(env)
    rows, notes = extract(env)
    assert env == before and notes == ()
    assert rows.product_aas_identifier == "urn:example:dataset:ai4i"
    assert rows.name == "AI4I"
    assert rows.task_type == "classification"
    assert rows.version == "9.1"  # Version Property 가 administration 보다 먼저
    assert extract({"submodels": [_without("Version")]})[0].version == "2.3"
    assert len(rows.content_hash) == 64
    assert rows.labeled["Classification"]["Labels"]["Failure"] == {"ClassName": "1"}
    assert rows.annotation_file == "/aasx/suppl/ai4i_annotation.csv"
    assert rows.metadata["AdditionalInformation"] == {"TargetVariable": "machine_failure"}
    assert rows.metadata["_registry"] == {"aas_storage": "urn:example:storage"}
    assert rows.size_information == {"NumberOfRows": "10000"}
    assert rows.contact_information == {"Mail": "a@example.test"}
    assert rows.boundary_conditions is None and rows.problem == "classification"

    # 실물 꼴: 두 종류가 다 있고 Classification 은 빈값, Regression 에 값이 있다
    reg = _ai4i()
    reg["submodelElements"][1] = _coll("Labeled", [
        _coll("Classification", [{"modelType": "File", "idShort": "AnnotationFile", "value": ""},
                                 _prop("ClassName", "")]),
        _coll("Regression", [{"modelType": "File", "idShort": "AnnotationFile", "value": "/aasx/suppl/r.csv"}]),
    ])
    rows, notes = extract({"submodels": [reg]})
    assert (rows.task_type, rows.problem, rows.annotation_file, notes) == ("regression", "regression", "/aasx/suppl/r.csv", ())
    both = _ai4i()  # 둘 다 값이 있으면 고르지 않는다
    both["submodelElements"][1]["value"].append(_coll("Regression", [_prop("X", "1")]))
    rows, notes = extract({"submodels": [both]})
    assert (rows.task_type, rows.problem, rows.annotation_file, notes) == ("unknown", None, None, ("dataset_problem_ambiguous",))
    empty = _ai4i()  # 값 있는 종류가 없고 종류가 둘이면 고르지 않는다
    empty["submodelElements"][1] = _coll("Labeled", [_coll("Classification", []), _coll("Regression", [])])
    assert extract({"submodels": [empty]})[0].problem is None


def test_content_hash_is_canonical_and_absent_is_none():
    sm = _ai4i()
    cd = {"id": "urn:example:cd:uri", "idShort": "cd", "modelType": "ConceptDescription"}
    env = {"submodels": [sm], "conceptDescriptions": [cd, {"id": "urn:example:cd:other"}]}
    reordered = {"conceptDescriptions": [{"id": "urn:example:cd:other"}, dict(reversed(list(cd.items())))],
                 "submodels": [dict(reversed(list(sm.items())))]}
    assert content_hash(env, sm) == content_hash(reordered, reordered["submodels"][0])
    changed = _ai4i()
    changed["submodelElements"][3]["value"][0]["value"] = "urn:example:other"
    assert content_hash({"submodels": [changed]}, changed) != content_hash({"submodels": [sm]}, sm)
    cd2 = {**cd, "idShort": "different"}  # 가리킨 개념 설명이 바뀌어도 해시가 바뀐다
    assert content_hash({"submodels": [sm], "conceptDescriptions": [cd2]}, sm) != content_hash(env, sm)
    assert extract({"submodels": []}) == (None, ("dataset_missing",))
    no_uri = _ai4i()
    del no_uri["submodelElements"][0]
    assert extract({"submodels": [no_uri]}) == (None, ("dataset_product_uri_missing",))
    assert extract({"submodels": [_ai4i(), _ai4i()]}) == (None, ("dataset_ambiguous",))


def test_메타데이터에_예약_열쇠가_있으면_422로_거절한다():
    sm = _ai4i()
    meta = next(e for e in sm["submodelElements"] if e["idShort"] == "MetaData")
    meta["value"].append(_prop("aiworks_train_contract", "x"))
    with pytest.raises(RegistrationError) as err:
        extract({"submodels": [sm]})
    assert (err.value.status, err.value.code) == (422, "registration.reserved_key")
