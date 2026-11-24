# 추론 화면값 셋(X-Inference-Fields)의 검사 · 저장 꼴 · 출력 대상 → annotation 타깃. 순수 함수만 본다(HTTP · DB 는 test_register.py).
import copy
import json
from urllib.parse import quote

import pytest

from app.dataset import DatasetRows
from app.errors import RegistrationError
from app.inference_fields import InferenceFields, parse_header, with_output_target
from app.register import with_screen_values

GOOD = {
    "modality": {"value": "tabular", "source": "aas"},
    "output_target": {"value": "label", "source": "screen"},
    "output_dimensions": {"value": ["label", "prob_P"], "source": "screen"},
}


def _raw(obj) -> str:
    return quote(json.dumps(obj, ensure_ascii=False), safe="")


def _with(**change) -> dict:
    return copy.deepcopy(GOOD) | change


def _rows(labeled) -> DatasetRows:
    return DatasetRows("urn:p", "ds", "classification", None, "1", "h", labeled, {}, {}, None, None, None, ())


def _fields(source="screen", target="label") -> InferenceFields:
    return InferenceFields("tabular", "aas", target, source, ("label", "prob_P"), "screen")


def test_머리글이_없으면_None이다():
    assert parse_header(None) is None


def test_올바른_머리글은_값과_출처를_그대로_읽는다():
    f = parse_header(_raw(GOOD))
    assert (f.modality, f.modality_source) == ("tabular", "aas")
    assert (f.output_target, f.output_target_source) == ("label", "screen")
    assert (f.output_dimensions, f.output_dimensions_source) == (("label", "prob_P"), "screen")


def test_출력_이름은_128자까지_받는다():
    f = parse_header(_raw(_with(output_dimensions={"value": ["n" * 128], "source": "aas"})))
    assert f.output_dimensions == ("n" * 128,)


def test_이름_앞뒤_공백은_떼고_한글_이름도_받는다():
    f = parse_header(_raw(_with(output_target={"value": " 라벨 ", "source": "screen"})))
    assert f.output_target == "라벨"


@pytest.mark.parametrize(
    "obj",
    [
        _with(modality={"value": "SECRETWORD", "source": "aas"}),
        _with(modality={"value": "text", "source": "aas"}),
        _with(modality={"value": "tabular", "source": "SECRETWORD"}),
        _with(output_target={"value": "   ", "source": "screen"}),
        _with(output_target={"value": "SECRETWORD" * 30, "source": "screen"}),
        _with(output_target={"value": "SECRETWORD\nb", "source": "screen"}),
        _with(output_dimensions={"value": ["SECRETWORD;b"], "source": "screen"}),
        _with(output_dimensions={"value": ["SECRETWORD:b"], "source": "screen"}),
        _with(output_dimensions={"value": ["SECRETWORD", " SECRETWORD "], "source": "screen"}),
        _with(output_dimensions={"value": ["n" * 129], "source": "screen"}),
        _with(output_dimensions={"value": [" "], "source": "screen"}),
        _with(output_dimensions={"value": [], "source": "screen"}),
        _with(output_dimensions={"value": [f"n{i}" for i in range(65)], "source": "screen"}),
        _with(output_dimensions={"value": "SECRETWORD", "source": "screen"}),
        {k: v for k, v in GOOD.items() if k != "output_target"},
        [],
    ],
)
def test_잘못된_값은_400이고_넣은_값을_글에_싣지_않는다(obj):
    with pytest.raises(RegistrationError) as e:
        parse_header(_raw(obj))
    assert (e.value.status, e.value.code) == (400, "registration.bad_request")
    assert "SECRETWORD" not in e.value.message


@pytest.mark.parametrize("raw", ["{not json", "%E0%A4%A", "x" * 8193])
def test_JSON이_아니거나_너무_길면_400이다(raw):
    with pytest.raises(RegistrationError) as e:
        parse_header(raw)
    assert e.value.status == 400


def test_registry에_파이썬_판과_추론_칸_셋이_출처와_함께_들어가고_AAS_칸은_그대로다():
    columns = {"details": {"Framework": "torch"}, "inputs": [{"a": 1}], "outputs": [{"b": 2}]}
    before = copy.deepcopy(columns)
    out = with_screen_values(columns, "3.12", parse_header(_raw(GOOD)))
    assert columns == before  # 입력은 고치지 않는다
    assert out["details"]["Framework"] == "torch" and out["inputs"] == before["inputs"] and out["outputs"] == before["outputs"]
    assert out["details"]["_registry"] == {
        "python_version": {"value": "3.12", "source": "screen"},
        "modality": {"value": "tabular", "source": "aas"},
        "output_target": {"value": "label", "source": "screen"},
        "output_dimensions": {"value": [{"name": "label", "size": None}, {"name": "prob_P", "size": None}], "source": "screen"},
    }


def test_파이썬_판이_없어도_추론_칸만_들어가고_둘_다_없으면_그대로_돌려준다():
    columns = {"details": {}}
    assert set(with_screen_values(columns, None, parse_header(_raw(GOOD)))["details"]["_registry"]) == {
        "modality", "output_target", "output_dimensions"}
    assert with_screen_values(columns, None, None) is columns


def test_AAS가_이미_registry_키를_가지면_500이다():
    with pytest.raises(RegistrationError) as e:
        with_screen_values({"details": {"_registry": {}}}, None, _fields())
    assert (e.value.status, e.value.code) == (500, "registration.reserved_key")


def test_타깃이_없으면_출력_대상을_두고_있던_키는_지키며_입력은_고치지_않는다():
    labeled = {"_registry": {"problem": "classification", "label_names_source": "aas",
                             "annotation": {"file": "a.csv", "issue": "annotation_columns_missing",
                                            "target": {"category_names": {"0": {"und": "no"}}}}}}
    rows, before = _rows(labeled), copy.deepcopy(labeled)
    out = with_output_target(rows, _fields("screen", "y")).labeled["_registry"]
    assert rows.labeled == before
    assert out["annotation"] == {"file": "a.csv", "issue": "annotation_columns_missing",
                                 "target": {"category_names": {"0": {"und": "no"}}, "column_name": "y", "source": "screen"}}
    assert out["problem"] == "classification" and out["label_names_source"] == "aas"


def test_annotation_칸이_아예_없어도_타깃을_만든다():
    out = with_output_target(_rows({"_registry": {"problem": "regression"}}), _fields("aas", "y"))
    assert out.labeled["_registry"]["annotation"] == {"target": {"column_name": "y", "source": "aas"}}


def test_첨부_표가_준_타깃이_이긴다():
    rows = _rows({"_registry": {"annotation": {"file": "a.csv", "target": {"column_name": "z", "data_type": "int"}}}})
    assert with_output_target(rows, _fields("screen", "y")) is rows


def test_Labeled가_없거나_추론_칸이_없으면_데이터셋을_건드리지_않는다():
    none_labeled = _rows(None)
    assert with_output_target(none_labeled, _fields()) is none_labeled
    some = _rows({"_registry": {}})
    assert with_output_target(some, None) is some
