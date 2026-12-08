# 추론 화면값 셋(X-Inference-Fields)의 검사 · 저장 꼴 · 출력 대상 → annotation 타깃. 순수 함수만 본다(HTTP · DB 는 test_register.py).
import copy
import dataclasses
import json
from urllib.parse import quote

import pytest

from app.dataset import DatasetRows
from app.errors import RegistrationError
from app.inference_fields import InferenceFields, parse_header, with_dataset_screen_values
from app.register import with_screen_values

GOOD = {
    "modality": {"value": "tabular", "source": "aas"},
    "output_target": {"value": "label", "source": "screen"},
    "output_dimensions": {"value": ["label", "prob_P"], "source": "screen"},
    "problem": {"value": "classification", "source": "aas"},
    "class_values": {"value": ["0", "1"], "source": "screen"},
}


def _raw(obj) -> str:
    return quote(json.dumps(obj, ensure_ascii=False), safe="")


def _with(**change) -> dict:
    return copy.deepcopy(GOOD) | change


def _rows(labeled) -> DatasetRows:
    return DatasetRows("urn:p", "ds", "classification", None, "1", "h", labeled, {}, {}, None, None, None, ())


def _fields(source="screen", target="label", problem="classification", values=("0", "1")) -> InferenceFields:
    return InferenceFields("tabular", "aas", target, source, ("label", "prob_P"), "screen",
                           problem, "screen", () if problem == "regression" else values, "aas")


def test_머리글이_없으면_None이다():
    assert parse_header(None) is None


def test_올바른_머리글은_값과_출처를_그대로_읽는다():
    f = parse_header(_raw(GOOD))
    assert (f.modality, f.modality_source) == ("tabular", "aas")
    assert (f.output_target, f.output_target_source) == ("label", "screen")
    assert (f.output_dimensions, f.output_dimensions_source) == (("label", "prob_P"), "screen")
    assert (f.problem, f.problem_source, f.class_values, f.class_values_source) == ("classification", "aas", ("0", "1"), "screen")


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
        _with(problem={"value": "ranking", "source": "aas"}),
        _with(problem={"value": "classification", "source": "SECRETWORD"}),
        _with(class_values={"value": [], "source": "screen"}),  # classification 인데 비었다
        _with(class_values={"value": ["SECRETWORD", " SECRETWORD "], "source": "screen"}),
        _with(class_values={"value": ["SECRETWORD;b"], "source": "screen"}),
        _with(class_values={"value": ["S" * 65], "source": "screen"}),
        _with(class_values={"value": [str(i) for i in range(257)], "source": "screen"}),
        _with(class_values={"value": "SECRETWORD", "source": "screen"}),
        _with(problem={"value": "regression", "source": "aas"}, class_values={"value": ["SECRETWORD"], "source": "screen"}),
        {k: v for k, v in GOOD.items() if k != "output_target"},
        {k: v for k, v in GOOD.items() if k != "problem"},
        {k: v for k, v in GOOD.items() if k != "class_values"},
        [],
    ],
)
def test_잘못된_값은_400이고_넣은_값을_글에_싣지_않는다(obj):
    with pytest.raises(RegistrationError) as e:
        parse_header(_raw(obj))
    assert (e.value.status, e.value.code) == (400, "registration.bad_request")
    assert "SECRETWORD" not in e.value.message


def test_클래스_값은_256개_64자까지_받고_회귀는_빈_목록이다():
    edge = parse_header(_raw(_with(class_values={"value": [str(i) for i in range(255)] + ["v" * 64], "source": "aas"})))
    assert len(edge.class_values) == 256 and len(edge.class_values[-1]) == 64
    reg = parse_header(_raw(_with(problem={"value": "regression", "source": "screen"}, class_values={"value": [], "source": "aas"})))
    assert (reg.problem, reg.class_values) == ("regression", ())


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
        "problem": {"value": "classification", "source": "aas"},
        "class_values": {"value": ["0", "1"], "source": "screen"},
    }


def test_파이썬_판이_없어도_추론_칸만_들어가고_둘_다_없으면_그대로_돌려준다():
    columns = {"details": {}}
    assert set(with_screen_values(columns, None, parse_header(_raw(GOOD)))["details"]["_registry"]) == {
        "modality", "output_target", "output_dimensions", "problem", "class_values"}
    assert with_screen_values(columns, None, None) is columns


def test_AAS가_이미_registry_키를_가지면_500이다():
    with pytest.raises(RegistrationError) as e:
        with_screen_values({"details": {"_registry": {}}}, None, _fields())
    assert (e.value.status, e.value.code) == (500, "registration.reserved_key")


def _registry(rows: DatasetRows) -> dict:
    return rows.labeled["_registry"]


def test_타깃이_없으면_출력_대상과_클래스를_두고_있던_키는_지키며_입력은_고치지_않는다():
    labeled = {"Classification": {"x": 1}, "_registry": {"problem": "classification", "label_names_source": "aas",
               "annotation": {"file": "a.csv", "issue": "annotation_columns_missing",
                              "target": {"category_names": {"0": {"und": "no"}}}}}}
    rows, before = _rows(labeled), copy.deepcopy(labeled)
    out = with_dataset_screen_values(rows, _fields("screen", "y"))
    assert rows.labeled == before and out.task_type == "classification"
    assert out.labeled["Classification"] == {"x": 1}  # AAS 가 준 키는 그대로
    reg = _registry(out)
    assert reg["annotation"] == {"file": "a.csv", "issue": "annotation_columns_missing", "target": {
        "category_names": {"0": {"und": "no"}}, "column_name": "y", "source": "screen",
        "categories": ["0", "1"], "categories_source": "aas"}}
    assert reg["label_names_source"] == "aas"


def test_화면_문제_종류가_AAS가_고른_낱말을_덮고_원래_낱말은_problem_aas에_남는다():
    out = _registry(with_dataset_screen_values(_rows({"_registry": {"problem": "classification"}}), _fields(problem="regression")))
    assert (out["problem"], out["problem_source"], out["problem_aas"]) == ("regression", "screen", "classification")
    assert "categories" not in out["annotation"]["target"]  # 회귀는 클래스를 쓰지 않는다
    none_pick = _registry(with_dataset_screen_values(_rows({"_registry": {}}), _fields()))
    assert none_pick["problem_aas"] is None and none_pick["problem"] == "classification"


def test_데이터셋_task_type_은_화면_A4_값을_따르고_AAS_낱말과_달라도_덮는다():
    for aas_pick, screen in (("classification", "regression"), ("regression", "classification"), (None, "regression")):
        rows = _rows({"_registry": {"problem": aas_pick}} if aas_pick else {"_registry": {}})
        out = with_dataset_screen_values(dataclasses.replace(rows, task_type=aas_pick or "unknown", problem=aas_pick), _fields(problem=screen))
        assert out.task_type == screen == _registry(out)["problem"]
        assert out.problem == aas_pick  # AAS 가 고른 낱말은 problem_aas 에 남고 행의 problem 은 그대로
    unknown = dataclasses.replace(_rows(None), task_type="unknown")
    assert with_dataset_screen_values(unknown, None).task_type == "unknown"  # 화면값이 없으면 지금과 같다


def test_Labeled가_AAS에_없으면_우리_키만으로_만든다():
    out = with_dataset_screen_values(_rows(None), _fields("aas", "y"))
    assert out.labeled == {"_registry": {
        "problem": "classification", "problem_source": "screen", "problem_aas": None,
        "annotation": {"target": {"column_name": "y", "source": "aas", "categories": ["0", "1"], "categories_source": "aas"}}}}
    assert out.task_type == "classification"


def test_첨부_표가_준_타깃_이름과_클래스가_이긴다():
    target = {"column_name": "z", "data_type": "int", "categories": ["a", "b", "c"]}
    rows = _rows({"_registry": {"annotation": {"file": "a.csv", "target": target}}})
    assert _registry(with_dataset_screen_values(rows, _fields("screen", "y")))["annotation"]["target"] == target


def test_첨부가_타깃만_주고_클래스는_안_주면_클래스만_화면값으로_채운다():
    rows = _rows({"_registry": {"annotation": {"target": {"column_name": "z", "categories": []}}}})
    got = _registry(with_dataset_screen_values(rows, _fields()))["annotation"]["target"]
    assert got == {"column_name": "z", "categories": ["0", "1"], "categories_source": "aas"}


def test_추론_칸이_없으면_데이터셋을_건드리지_않는다():
    some = _rows({"_registry": {}})
    assert with_dataset_screen_values(some, None) is some
