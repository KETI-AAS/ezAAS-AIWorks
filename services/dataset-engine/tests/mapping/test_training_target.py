"""학습용 요구조건의 정답 열: 출력이 여럿이면 학습 계약(없으면 AIDataset 의 TargetVariable)이 정한 하나만.

견본 trained_model_aas.json 은 AI 엔진이 학습 결과로 만드는 AASX 안의 AAS 다(엔진 리포 tests/fixtures/train-artifact/model.aasx
의 aasx/data.json 그대로). 출력 둘(y · probability), 입력 둘(a · b [K]).
"""
import copy
import importlib.util
import json
from pathlib import Path

import pytest

from app.mapping.schemas.requirement import Attr

from .test_aas_formats import ETCH_NAMEPLATE

HERE = Path(__file__).parent
AGENT_SPEC = HERE.parents[1] / "preprocessing-agent" / "modules" / "aas_input_spec.py"


@pytest.fixture()
def trained() -> dict:
    return json.loads((HERE / "fixtures" / "trained_model_aas.json").read_text(encoding="utf-8"))


def _targets(rs) -> list[tuple[str, str]]:
    return [(r.input_id, r.name) for r in rs.inputs if r.role == "target"]


def _outputs(env: dict) -> list[dict]:
    return next(e for e in env["submodels"][0]["submodelElements"] if e["idShort"] == "Outputs")["value"]


def _target_variable(env: dict) -> dict:
    meta = next(e for e in env["submodels"][1]["submodelElements"] if e["idShort"] == "MetaData")["value"]
    return next(e for e in meta if e["idShort"] == "TargetVariable")


def test_학습한_모델은_정답_열_하나만_요구한다(service, trained):
    assert len(_outputs(trained)) == 2
    rs = service.parse_requirements(trained, include_targets=True)
    assert [(r.input_id, r.name, r.role, r.order_index) for r in rs.inputs] == [
        ("in_01", "a", "input", 0), ("in_02", "b [K]", "input", 1), ("tg_01", "y", "target", 2)]
    assert service.get_requirements(rs.requirement_set_id).content_hash == rs.content_hash
    # 설명의 「열」 같은 낱말에서 단위 · 물리량을 지어내지 않는다
    assert not any(rs.inputs[0].attr(a).known for a in (Attr.UNIT, Attr.QUANTITY, Attr.CONCEPT))


def test_정답이_첫_출력이_아니어도_이름으로_고른다(service, trained):
    _outputs(trained).reverse()
    assert _targets(service.parse_requirements(trained, include_targets=True)) == [("tg_01", "y")]


@pytest.mark.parametrize("value", ["Null", "y, probability", "Y"])
def test_정답_이름이_출력과_맞지_않으면_전처럼_전부_두고_알린다(service, trained, value):
    _target_variable(trained)["value"] = value
    rs = service.parse_requirements(trained, include_targets=True)
    assert _targets(rs) == [("tg_01", "y"), ("tg_02", "probability")]
    assert any(value in w and "출력 전부" in w for w in rs.warnings)


def test_정답_이름을_모르면_전처럼_전부_둔다(service, trained):
    trained["submodels"].pop(1)
    rs = service.parse_requirements(trained, include_targets=True)
    assert _targets(rs) == [("tg_01", "y"), ("tg_02", "probability")]
    assert not any("출력 전부" in w for w in rs.warnings)


def test_출력이_하나면_TargetVariable_이_달라도_그_출력이_정답이다(service):
    plain = service.parse_requirements(ETCH_NAMEPLATE, include_targets=True)
    env = copy.deepcopy(ETCH_NAMEPLATE)
    env["submodels"].append({"idShort": "AIDataset", "modelType": "Submodel", "submodelElements": [
        {"idShort": "TargetVariable", "modelType": "Property", "value": "other"}]})
    rs = service.parse_requirements(env, include_targets=True)
    assert _targets(rs) == [("tg_01", "A1523")]
    assert (rs.content_hash, rs.warnings) == (plain.content_hash, plain.warnings)


def test_출력_목록_꼴은_그대로다(service):
    rs = service.parse_requirements({"model_name": "m", "inputs": [{"name": "x"}],
                                     "outputs": [{"name": "y"}, {"name": "p"}]}, include_targets=True)
    assert _targets(rs) == [("tg_01", "y"), ("tg_02", "p")]


def test_정답을_포함하지_않는_읽기는_출력을_보지_않는다(service, trained):
    assert _targets(service.parse_requirements(trained)) == []


def test_전처리_에이전트의_명판_읽기가_학습한_모델의_명판을_받는다(tmp_path, trained):
    spec = importlib.util.spec_from_file_location("agent_aas_input_spec", AGENT_SPEC)
    agent = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(agent)
    path = tmp_path / "aas.json"
    path.write_text(json.dumps(trained, ensure_ascii=False), encoding="utf-8")
    found, preprocessing = agent.extract_inputs(path)
    assert found["columns"] == ["a", "b [K]"] and found["data_type"] == "Tabular data"
    assert preprocessing is None
