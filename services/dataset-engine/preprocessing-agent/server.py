"""전처리 에이전트를 HTTP 로 부르게 하는 얇은 서버 (AI Works 통합용으로 새로 둔 파일).

에이전트 코드(main.py · modules · operations · prompts)는 feat/preprocessing-agent 브랜치 그대로다. 이 파일은
main.py 를 한 번 실행할 폴더를 만들고, 결과 파일을 JSON 으로 돌려주기만 한다.

    POST /runs                  multipart: data(CSV) · aas(AAS environment JSON) · task · metadata(선택)
                                → 공통 전처리(프로파일 · 품질 평가 · 공통 정리) + 특화 전처리(Gemma 코드 생성 · 격리 실행 · 검증)
    GET  /runs/{run_id}/files/{name}   결과 파일 받기(아래 RESULT_FILES · cleaned.csv · model_input.npy · generated_preprocessing_N.py)
    GET  /health

공통 정리 결과 표(cleaned.csv)는 main.py 가 파일로 남기지 않으므로, 같은 함수
(common_cleaning_executor.normalize_representation)를 한 번 더 불러 만든다 — 결정적인 Python 처리라 main.py 안의 결과와 같다.
이 표가 AI 학습용 데이터셋(행 · 정답 열 유지)이 되고, model_input.npy 는 모델 입력 배열(특화 전처리 결과)이다.

설정(저장소 루트 .env):
    PREPROCESSING_AGENT_RUNS_DIR   실행 폴더를 만들 곳(필수)
    AIWORKS_CODEGEN_IMAGE          생성 코드를 돌릴 로컬 Docker 이미지(필수 · 에이전트가 정한 이름)
    PREPROCESSING_AGENT_LLM_MODEL  Ollama 모델(비우면 에이전트 기본값 gemma3:12b)
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import uuid
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from modules import common_cleaning_executor, common_data_profiler  # noqa: E402

RESULT_FILES = (
    "model_input_spec", "initial_profile", "quality_assessment", "common_cleaning_plan", "cleaning_log",
    "updated_profile", "ai_preprocessing_plan", "codegen_attempts", "model_input_preparation", "validation_report",
)
_FILE_NAME = re.compile(r"(?:[a-z_]+\.json|cleaned\.csv|model_input\.npy|generated_preprocessing_[0-9]+\.py)")
_RUN_ID = re.compile(r"pre_[0-9a-f]{12}")
RUN_TIMEOUT_SECONDS = 30 * 60


def _required(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise RuntimeError(f"환경 변수 {name} 가 없다")
    return value


def _runs_dir() -> Path:
    path = Path(_required("PREPROCESSING_AGENT_RUNS_DIR"))
    path.mkdir(parents=True, exist_ok=True)
    return path


app = FastAPI(title="preprocessing-agent")


@app.on_event("startup")
def _check() -> None:
    _runs_dir()
    _required("AIWORKS_CODEGEN_IMAGE")


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "preprocessing-agent"}


def _read_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None


def _run(run_dir: Path, task: str, has_metadata: bool, missing_policy: str | None = None) -> dict:
    output = run_dir / "result"
    command = [
        sys.executable, str(ROOT / "main.py"), str(run_dir / "input.csv"),
        "--aas", str(run_dir / "aas.json"), "--task", task, "--output", str(output),
        "--codegen-image", _required("AIWORKS_CODEGEN_IMAGE"),
    ]
    # 결측 정책은 호출자(데이터셋 엔진 · DB model_version.preprocessing)가 정한다. 실행 폴더에는 AAS 옆 정책 파일이
    # 없으므로 값이 없으면 AAS 참조를 찾지 않고 기본값 decide 로 돈다.
    command += ["--missing-policy", missing_policy or "decide"]
    model = os.environ.get("PREPROCESSING_AGENT_LLM_MODEL", "").strip()
    if model:
        command += ["--model", model]
    if has_metadata:
        command += ["--metadata", str(run_dir / "metadata.json")]
    proc = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, timeout=RUN_TIMEOUT_SECONDS)
    (run_dir / "agent.log").write_text(proc.stdout + "\n--- stderr ---\n" + proc.stderr, encoding="utf-8")

    results = {name: _read_json(output / f"{name}.json") for name in RESULT_FILES}
    files = sorted(p.name for p in output.glob("*")) if output.exists() else []
    # 공통 정리 표 — 원본 행 순서 · 결측 칸을 그대로 둔다(정답 열 포함). 실패해도 특화 전처리 결과는 돌려준다.
    cleaned_ok = False
    if output.exists():
        try:
            data, _policy = common_data_profiler.read_data(run_dir / "input.csv")
            cleaned, _log = common_cleaning_executor.normalize_representation(data)
            cleaned.to_csv(output / "cleaned.csv", index=False)
            files = sorted(set(files) | {"cleaned.csv"})
            cleaned_ok = True
        except Exception as error:  # noqa: BLE001 — 실패 사유를 결과에 남긴다
            results["cleaned_error"] = str(error)
    validation = results.get("validation_report") or {}
    return {
        "run_id": run_dir.name,
        "exit_code": proc.returncode,
        "passed": proc.returncode == 0 and validation.get("passed") is True,
        "failed_stage": None if validation.get("passed") else validation.get("stage"),
        "error": validation.get("error") or (proc.stderr.strip().splitlines()[-1] if proc.returncode and proc.stderr.strip() else None),
        "common_ready": cleaned_ok,
        "results": results,
        "files": files,
    }


@app.post("/runs")
async def create_run(
    data: UploadFile = File(...),
    task: str = Form(...),
    aas: UploadFile = File(...),
    missing_policy: Literal["drop", "error"] | None = Form(None),
    metadata: UploadFile | None = File(None),
) -> dict:
    if not task.strip():
        raise HTTPException(400, "task 가 비었다")
    run_dir = _runs_dir() / f"pre_{uuid.uuid4().hex[:12]}"
    run_dir.mkdir()
    (run_dir / "input.csv").write_bytes(await data.read())
    (run_dir / "aas.json").write_bytes(await aas.read())
    has_metadata = metadata is not None
    if has_metadata:
        (run_dir / "metadata.json").write_bytes(await metadata.read())
    try:
        return await run_in_threadpool(_run, run_dir, task.strip(), has_metadata, missing_policy)
    except subprocess.TimeoutExpired:
        raise HTTPException(504, f"전처리가 {RUN_TIMEOUT_SECONDS // 60}분 안에 끝나지 않았다 ({run_dir.name})")


@app.get("/runs/{run_id}/files/{name}")
def get_file(run_id: str, name: str):
    if not _RUN_ID.fullmatch(run_id) or not _FILE_NAME.fullmatch(name):
        raise HTTPException(404, "없는 파일")
    path = _runs_dir() / run_id / "result" / name
    if not path.is_file():
        raise HTTPException(404, "없는 파일")
    return FileResponse(path)
