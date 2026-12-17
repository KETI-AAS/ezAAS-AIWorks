"""③ 공통 · 특화 전처리 연결(app/preprocessing/specialized.py) — 전처리 에이전트 HTTP 를 흉내 내어 본다."""
import io
import json

import httpx
import numpy as np
import pandas as pd
import pytest

from app.common.errors import NotReady
from app.preprocessing import specialized

DF = pd.DataFrame({"CU": [" 9.9", "", "10.1"], "TEMP_F": ["77", "78", "79"], "TARGET": [1.0, 2.0, 3.0]})
# 공통 정리 표(행 순서 · 결측 유지) · 특화 전처리 결과(1번 행 결측 drop, 화씨 → 섭씨, AAS 입력 이름 TEMPERATE)
CLEANED = "CU,TEMP_F,TARGET\n9.9,77,1.0\n,78,2.0\n10.1,79,3.0\n"
VALUES = np.array([[9.9, 25.0], [10.1, 26.1]])
RESULTS = {
    "model_input_spec": {"columns": ["CU", "TEMPERATE"]},
    "quality_assessment": {"flag": False, "criteria": {"completeness": False}, "findings": [{"criterion": "completeness"}]},
    "cleaning_log": [{"column": "CU", "change": "strip"}],
    "ai_preprocessing_plan": {"summary": ["화씨를 섭씨로"]},
    "model_input_preparation": {"input_rows": 3, "output_shape": [2, 2], "dropped_row_positions": [1]},
    "validation_report": {"passed": True, "checks": {"shape": {"passed": True}}, "row_positions": [0, 2],
                          "source_columns": {"CU": "CU", "TEMPERATE": "TEMP_F"}},
    "codegen_attempts": [{"attempt": 1}],
}


def _npy(values) -> bytes:
    buf = io.BytesIO()
    np.save(buf, values, allow_pickle=False)
    return buf.getvalue()


def _client(handler):
    real = httpx.Client

    def make(*args, **kwargs):
        kwargs.pop("timeout", None)
        return real(transport=httpx.MockTransport(handler), base_url="http://agent")
    return make


def _agent(seen, *, passed=True, results=RESULTS, values=VALUES):
    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            seen["body"] = request.read()
            return httpx.Response(200, json={
                "run_id": "pre_000000000001", "passed": passed, "common_ready": True,
                "failed_stage": None if passed else "execute_generated_preprocessing", "error": None if passed else "boom",
                "files": ["cleaned.csv", "model_input.npy", "validation_report.json", "generated_preprocessing_1.py"],
                "results": results})
        name = request.url.path.rsplit("/", 1)[-1]
        if name == "cleaned.csv":
            return httpx.Response(200, content=CLEANED.encode())
        if name == "model_input.npy":
            return httpx.Response(200, content=_npy(values))
        return httpx.Response(200, content=json.dumps({"name": name}).encode())
    return handler


@pytest.fixture
def aas(tmp_path):
    p = tmp_path / "aas.json"
    p.write_text("{}", encoding="utf-8")
    return p


def test_주소가_비면_건너뛰고_건너뛴_사실을_남긴다(monkeypatch):
    monkeypatch.delenv("PREPROCESSING_AGENT_URL", raising=False)
    out, log = specialized.apply(DF, None, None)
    assert out.equals(DF) and log["status"] == "skipped"


def test_특화_전처리_결과로_AI_Ready_표를_만들고_뺀_행은_정답에서도_뺀다(monkeypatch, tmp_path, aas):
    monkeypatch.setenv("PREPROCESSING_AGENT_URL", "http://agent")
    seen = {}
    monkeypatch.setattr(specialized.httpx, "Client", _client(_agent(seen)))

    out, log = specialized.apply(DF, None, None, aas_env_path=aas, task="Regression", work_dir=tmp_path / "w")
    assert b'name="task"\r\n\r\nRegression' in seen["body"]
    assert list(out.columns) == ["CU", "TEMPERATE", "TARGET"]  # 모델 입력(AAS 순서) + 정답, 원본 TEMP_F 는 대체
    assert out.values.tolist() == [[9.9, 25.0, 1.0], [10.1, 26.1, 3.0]]  # 결측 행(1) 은 정답 열에서도 빠짐
    assert log["status"] == "done" and log["agent_run_id"] == "pre_000000000001"
    assert log["specialized"]["output_shape"] == [2, 2] and log["common"]["cleaning_changes"] == 1
    assert set(log["artifacts_local"]) == {"model_input.npy", "validation_report.json", "generated_preprocessing_1.py"}


def test_특화_전처리가_통과하지_못하면_멈춘다(monkeypatch, tmp_path, aas):
    monkeypatch.setenv("PREPROCESSING_AGENT_URL", "http://agent")
    monkeypatch.setattr(specialized.httpx, "Client", _client(_agent({}, passed=False)))
    with pytest.raises(NotReady, match="특화 전처리가 통과하지 못했습니다"):
        specialized.apply(DF, None, None, aas_env_path=aas, task="Regression", work_dir=tmp_path / "w")


def test_특화_전처리_결과가_표_모양이_아니면_멈춘다(monkeypatch, aas):
    monkeypatch.setenv("PREPROCESSING_AGENT_URL", "http://agent")
    monkeypatch.setattr(specialized.httpx, "Client", _client(_agent({}, values=np.zeros((2, 3, 2)))))
    with pytest.raises(NotReady, match="표로 만들 수 없습니다"):
        specialized.apply(DF, None, None, aas_env_path=aas, task="Regression")


def test_에이전트에_닿지_못하면_멈춘다(monkeypatch, aas):
    monkeypatch.setenv("PREPROCESSING_AGENT_URL", "http://agent")

    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)
    monkeypatch.setattr(specialized.httpx, "Client", _client(handler))
    with pytest.raises(NotReady):
        specialized.apply(DF, None, None, aas_env_path=aas, task="Regression")


def test_과제_종류가_없으면_멈춘다(monkeypatch, aas):
    monkeypatch.setenv("PREPROCESSING_AGENT_URL", "http://agent")
    with pytest.raises(NotReady):
        specialized.apply(DF, None, None, aas_env_path=aas, task=None)


@pytest.mark.parametrize("text, expected", [
    (None, None), ("", None), ("none", None), ('{"missing_policy": "drop"}', "drop"), ('{"missing_policy":"error"}', "error"),
])
def test_DB_전처리_컬럼에서_결측_정책을_읽는다(text, expected):
    assert specialized.missing_policy_from_db(text) == expected


@pytest.mark.parametrize("text", ["drop", '{"missing_policy": "decide"}', '{"missing_policy": "drop", "x": 1}', "[]"])
def test_DB_전처리_컬럼이_형식에_맞지_않으면_멈춘다(text):
    with pytest.raises(NotReady):
        specialized.missing_policy_from_db(text)


@pytest.mark.parametrize("policy", [None, "drop"])
def test_확정_매핑이_있어도_AAS_원문을_보내고_결측_정책을_함께_보낸다(monkeypatch, tmp_path, aas, policy):
    monkeypatch.setenv("PREPROCESSING_AGENT_URL", "http://agent")
    seen = {}
    monkeypatch.setattr(specialized.httpx, "Client", _client(_agent(seen)))

    specialized.apply(DF, object(), None, aas_env_path=aas, task="Regression", missing_policy=policy)
    body = seen["body"]
    assert b'name="aas"; filename="aas.json"' in body and b'name="input_spec"' not in body
    assert (b'name="missing_policy"\r\n\r\ndrop' in body) is (policy == "drop")
    assert (b'name="missing_policy"' in body) is (policy is not None)
