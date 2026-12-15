"""③ 공통 · 특화 전처리 연결(app/preprocessing/specialized.py) — 전처리 에이전트 HTTP 를 흉내 내어 본다."""
import json

import httpx
import pandas as pd
import pytest

from app.common.errors import NotReady
from app.preprocessing import specialized

DF = pd.DataFrame({"CU": [" 9.9", "10.1"], "TARGET": [1.0, 2.0]})
CLEANED = "CU,TARGET\n9.9,1.0\n10.1,2.0\n"
RESULTS = {
    "quality_assessment": {"flag": False, "criteria": {"completeness": False}, "findings": [{"criterion": "completeness"}]},
    "cleaning_log": [{"column": "CU", "change": "strip"}],
    "ai_preprocessing_plan": {"summary": ["열 이름 그대로 사용"]},
    "model_input_preparation": {"input_rows": 2, "output_shape": [2, 1], "dropped_row_positions": []},
    "validation_report": {"passed": True, "checks": {"shape": {"passed": True}}},
    "codegen_attempts": [{"attempt": 1}],
}


def _client(handler):
    real = httpx.Client

    def make(*args, **kwargs):
        kwargs.pop("timeout", None)
        return real(transport=httpx.MockTransport(handler), base_url="http://agent")
    return make


@pytest.fixture
def aas(tmp_path):
    p = tmp_path / "aas.json"
    p.write_text("{}", encoding="utf-8")
    return p


def test_주소가_비면_건너뛰고_건너뛴_사실을_남긴다(monkeypatch):
    monkeypatch.delenv("PREPROCESSING_AGENT_URL", raising=False)
    out, log = specialized.apply(DF, None, None)
    assert out.equals(DF) and log["status"] == "skipped"


def test_통과하면_공통_정리_표를_쓰고_결과_파일을_받아_둔다(monkeypatch, tmp_path, aas):
    monkeypatch.setenv("PREPROCESSING_AGENT_URL", "http://agent")
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            seen["task"] = b'name="task"\r\n\r\nRegression' in request.read()
            return httpx.Response(200, json={"run_id": "pre_000000000001", "passed": True, "common_ready": True,
                                             "files": ["cleaned.csv", "model_input.npy", "validation_report.json",
                                                       "generated_preprocessing_1.py"], "results": RESULTS})
        name = request.url.path.rsplit("/", 1)[-1]
        body = CLEANED if name == "cleaned.csv" else json.dumps({"name": name})
        return httpx.Response(200, content=body.encode())
    monkeypatch.setattr(specialized.httpx, "Client", _client(handler))

    out, log = specialized.apply(DF, None, None, aas_env_path=aas, task="Regression", work_dir=tmp_path / "w")
    assert seen["task"] is True
    assert list(out["CU"]) == [9.9, 10.1] and len(out) == len(DF) and "TARGET" in out  # 행 · 정답 열 유지
    assert log["status"] == "done" and log["agent_run_id"] == "pre_000000000001"
    assert log["specialized"]["validation_passed"] is True and log["specialized"]["output_shape"] == [2, 1]
    assert log["common"]["cleaning_changes"] == 1
    assert set(log["artifacts_local"]) == {"model_input.npy", "validation_report.json", "generated_preprocessing_1.py"}


def test_특화_검증이_실패해도_공통_정리_표로_진행하고_상태를_남긴다(monkeypatch, tmp_path, aas):
    monkeypatch.setenv("PREPROCESSING_AGENT_URL", "http://agent")

    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            return httpx.Response(200, json={"run_id": "pre_000000000002", "passed": False, "common_ready": True,
                                             "files": ["cleaned.csv"], "results": {
                                                 "validation_report": {"passed": False, "stage": "execute_generated_preprocessing"}}})
        return httpx.Response(200, content=CLEANED.encode())
    monkeypatch.setattr(specialized.httpx, "Client", _client(handler))

    _, log = specialized.apply(DF, None, None, aas_env_path=aas, task="Regression", work_dir=tmp_path / "w")
    assert log["status"] == "common_only"
    assert log["specialized"]["failed_stage"] == "execute_generated_preprocessing"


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
