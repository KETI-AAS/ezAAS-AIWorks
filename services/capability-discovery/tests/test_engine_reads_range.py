# 등록 서비스가 옮긴 명판 Range 를 엔진(DeployEngine)의 읽는 쪽이 그대로 읽는지 본다(engine_read 표시, 기본 실행에서 빠진다).
# 엔진 코드는 읽기만 한다: 엔진 파이썬을 자식 프로세스로 불러 prep.ranges.aas_inputs(합성이 쓰기 전에 입력 범위를 읽는 순수 함수)에 넘긴다.
# 필요한 환경 변수: REGISTRY_ENGINE_PYTHON(엔진 .venv 의 python) · REGISTRY_ENGINE_SRC(엔진 리포의 src 폴더).
import json
import os
import subprocess
import sys

import pytest

from app.nameplate import extract

pytestmark = pytest.mark.engine_read

_CHILD = """
import json, sys

sys.path.insert(0, sys.argv[1])
from aas_engine.prep.ranges import aas_inputs
r = aas_inputs(json.load(sys.stdin))
print(json.dumps({"ranges": [[x.name, x.min, x.max] for x in r.ranges]}))
"""


def _range(name, **kw):
    return {"modelType": "Range", "idShort": name, "valueType": "xs:double", **kw}


def test_옮긴_Range_를_엔진이_범위로_읽고_한쪽만_숫자_아님은_조용히_버린다():
    py, src = os.environ.get("REGISTRY_ENGINE_PYTHON", ""), os.environ.get("REGISTRY_ENGINE_SRC", "")
    if not py or not src:
        pytest.fail("환경 변수 REGISTRY_ENGINE_PYTHON · REGISTRY_ENGINE_SRC 가 없다 - engine_read 표시 시험에 필요하다", pytrace=False)
    inputs = {"modelType": "SubmodelElementCollection", "idShort": "Inputs", "value": [
        {"modelType": "Property", "idShort": "KindOfInput", "valueType": "xs:string", "value": "Tabular data"},
        _range("Temp", min="0.5", max="10"),
        _range("OnlyMin", min="1"),
        _range("OnlyMax", max="9"),
        _range("Text", min="a", max="b"),
        _range("Empty"),
    ]}
    env = {"submodels": [{"id": "urn:sm:np", "idShort": "AINAMEPLATE", "modelType": "Submodel", "submodelElements": [inputs]}]}
    columns = extract(env)["columns"]
    assert columns["inputs"]["Temp"] == {"min": "0.5", "max": "10", "valueType": "xs:double"}
    done = subprocess.run(
        [py, "-I", "-B", "-c", _CHILD, src], input=json.dumps(columns["inputs"]), capture_output=True, text=True,
        timeout=60,
    )
    assert done.returncode == 0, done.stderr[-500:]
    assert json.loads(done.stdout)["ranges"] == [["Temp", 0.5, 10.0]]
