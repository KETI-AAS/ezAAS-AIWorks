"""③ 공통 · 특화 전처리 — 표준 데이터(의미 매핑 결과)를 전처리 에이전트로 다듬어 AI-Ready 데이터셋을 만든다.

전처리 에이전트(services/dataset-engine/preprocessing-agent, feat/preprocessing-agent 브랜치 코드)를 HTTP 로 부른다.

    공통 전처리  = 프로파일 · 품질 평가(Gemma) · 공통 정리(공백 · 결측 표기 · 숫자 표기) — 행 순서와 정답 열을 그대로 둔다
    특화 전처리  = Gemma 가 모델 입력 명세(AAS AIModelNameplate Inputs)에 맞춘 코드를 쓰고 격리 컨테이너에서 실행 · 검증
                   → 모델 입력 배열(model_input.npy) · 생성 코드 · 검증 보고

AI-Ready 데이터(6단계 학습에 쓰는 표)는 특화 전처리까지 마친 표다 (ai_ready_frame):
    모델 입력 열 = 특화 전처리 결과(model_input.npy, AAS 입력 순서) · 나머지 열(정답 등) = 공통 정리 표에서 남긴 행
    → 특화 전처리가 뺀 행(결측 drop 등)은 정답 열에서도 똑같이 빠진다. 특화 전처리가 통과하지 못하면 5단계에서 멈춘다.
특화 전처리 결과 파일은 같은 AI-Ready 폴더의 preprocessing/ 아래에 함께 올리고(catalog.publish),
AI Works 테이블에는 storage_object 행과 dataset_build.preprocessing_result 로 남긴다(aiworks.recorder.on_dataset).

설정: PREPROCESSING_AGENT_URL(저장소 루트 .env). 비어 있으면 전처리를 건너뛰고 그 사실을 기록에 남긴다(status=skipped).
"""
from __future__ import annotations

import io
import json
import os
from pathlib import Path
from typing import Any, Optional

import httpx
import numpy as np
import pandas as pd

from app.common.errors import NotReady

# 에이전트가 남기는 결과 중 AI-Ready 폴더에 함께 올릴 파일(있는 것만)
ARTIFACT_FILES = (
    "model_input.npy", "model_input_spec.json", "initial_profile.json", "quality_assessment.json",
    "common_cleaning_plan.json", "cleaning_log.json", "updated_profile.json", "ai_preprocessing_plan.json",
    "codegen_attempts.json", "model_input_preparation.json", "validation_report.json",
)
# Gemma 품질 평가 + 코드 생성(최대 세 번)이 도는 시간. 에이전트 쪽 상한(30분)보다 조금 길게 둔다.
AGENT_TIMEOUT_SECONDS = 31 * 60


def agent_url() -> Optional[str]:
    url = os.environ.get("PREPROCESSING_AGENT_URL", "").strip().rstrip("/")
    return url or None


def _summary(results: dict[str, Any]) -> dict[str, Any]:
    """화면 · DB 에 남길 요약. 원문 JSON 은 파일로 올라가므로 여기에는 판단에 필요한 것만 둔다."""
    quality = results.get("quality_assessment") or {}
    cleaning = results.get("cleaning_log")
    plan = results.get("ai_preprocessing_plan") or {}
    prep = results.get("model_input_preparation") or {}
    validation = results.get("validation_report") or {}
    attempts = results.get("codegen_attempts")
    return {
        "common": {
            "quality_flag": quality.get("flag"),
            "quality_criteria": quality.get("criteria"),
            "quality_findings": quality.get("findings"),
            "cleaning_changes": len(cleaning) if isinstance(cleaning, list) else None,
            "cleaning_log": cleaning if isinstance(cleaning, list) else None,
            "cleaning_changed_values": (
                sum(item["changed_values"] for item in cleaning)
                if isinstance(cleaning, list) and all(isinstance(item.get("changed_values"), int) for item in cleaning)
                else None
            ),
        },
        "specialized": {
            "plan": plan.get("summary"),
            "source_columns": prep.get("source_columns"),
            "input_spec": results.get("model_input_spec"),
            "completed_operations": prep.get("completed_operations"),
            "input_rows": prep.get("input_rows"),
            "output_shape": prep.get("output_shape"),
            "dropped_row_positions": prep.get("dropped_row_positions"),
            "missing_policy": prep.get("missing_policy"),
            "attempts": len(attempts) if isinstance(attempts, list) else None,
            "validation_passed": validation.get("passed"),
            "validation_checks": validation.get("checks"),
            "failed_stage": None if validation.get("passed") else validation.get("stage"),
            "error": validation.get("error"),
        },
    }


def missing_policy_from_db(text: Optional[str]) -> Optional[str]:
    """model_version.preprocessing(전처리 파일 내용) → 결측 정책. 비어 있거나 'none' 이면 None(에이전트 기본값 decide)."""
    if text is None or not text.strip() or text.strip().lower() == "none":
        return None
    try:
        policy = json.loads(text)
    except json.JSONDecodeError as e:
        raise NotReady("model_version.preprocessing 이 JSON 이 아닙니다") from e
    if not isinstance(policy, dict) or set(policy) != {"missing_policy"} or policy["missing_policy"] not in ("drop", "error"):
        raise NotReady('model_version.preprocessing 은 {"missing_policy": "drop" | "error"} 형식이어야 합니다')
    return policy["missing_policy"]


def ai_ready_frame(cleaned: pd.DataFrame, values: np.ndarray, columns: list[str],
                   sources: dict[str, str], positions: list[int]) -> pd.DataFrame:
    """특화 전처리 결과(모델 입력 배열) + 공통 정리 표의 나머지 열(남긴 행만) → AI-Ready 표."""
    if values.ndim != 2 or values.shape != (len(positions), len(columns)):
        raise NotReady(f"특화 전처리 결과({list(values.shape)})를 표로 만들 수 없습니다 — "
                       f"행 {len(positions)} × 모델 입력 {len(columns)} 이어야 합니다")
    if any(not 0 <= p < len(cleaned) for p in positions):
        raise NotReady("특화 전처리가 남긴 행 위치가 공통 정리 표와 맞지 않습니다")
    replaced = [c for c in dict.fromkeys([*columns, *sources.values()]) if c in cleaned.columns]
    rest = cleaned.iloc[positions].drop(columns=replaced).reset_index(drop=True)
    return pd.concat([pd.DataFrame(values, columns=columns), rest], axis=1)


def apply(df: pd.DataFrame, spec: Any, requirements: Any, *, aas_env_path: Optional[Path] = None,
          task: Optional[str] = None, work_dir: Optional[Path] = None,
          missing_policy: Optional[str] = None) -> tuple[pd.DataFrame, dict[str, Any]]:
    """표준 데이터 → AI-Ready 데이터. (df, 적용 기록)

    에이전트에는 표준 데이터와 모델 AAS 원문을 보낸다 — 모델 입력 열은 에이전트가 AAS 를 보고 정한다.
    missing_policy 는 model_version.preprocessing 에서 읽은 결측 정책(drop | error). None 이면 에이전트 기본값(decide).

    적용 기록(lineage.specialized · dataset_build.preprocessing_result.specialized):
        status         done(공통 · 특화 모두 통과) | skipped (특화 전처리가 실패하면 NotReady 로 멈춘다)
        agent_run_id   에이전트 실행 폴더 이름
        common · specialized   _summary() 참고
        artifacts_local        {파일 이름: 이 서비스가 받아 둔 경로} — catalog.publish 가 RustFS 에 올린다
    """
    url = agent_url()
    if not url:
        return df.copy(), {"status": "skipped", "note": "PREPROCESSING_AGENT_URL 이 비어 있어 공통 · 특화 전처리를 건너뜀 — 표준 데이터를 그대로 사용"}
    if aas_env_path is None or not Path(aas_env_path).is_file():
        raise NotReady("모델 AAS 원문이 없어 전처리를 할 수 없습니다 — 요구조건을 다시 읽으세요 (POST /mapping/requirements/parse)")
    if not task:
        raise NotReady("모델의 과제 종류(task)가 없어 전처리를 할 수 없습니다 — 생성 요청에 task 를 넣으세요")

    buf = io.StringIO()
    df.to_csv(buf, index=False)
    files = {
        "data": ("standard.csv", buf.getvalue().encode("utf-8"), "text/csv"),
        "aas": ("aas.json", Path(aas_env_path).read_bytes(), "application/json"),
    }
    form = {"task": task}
    if missing_policy:
        form["missing_policy"] = missing_policy
    try:
        with httpx.Client(timeout=AGENT_TIMEOUT_SECONDS) as client:
            r = client.post(f"{url}/runs", files=files, data=form)
            if r.status_code != 200:
                raise NotReady(f"전처리 에이전트가 실패했습니다 (HTTP {r.status_code}): {r.text[:300]}")
            run = r.json()
            run_id = run["run_id"]
            local: dict[str, str] = {}
            if work_dir is not None:
                work_dir.mkdir(parents=True, exist_ok=True)
                for name in (*ARTIFACT_FILES, *[f for f in run.get("files", []) if f.startswith("generated_preprocessing_")]):
                    if name not in run.get("files", []):
                        continue
                    fr = client.get(f"{url}/runs/{run_id}/files/{name}")
                    if fr.status_code == 200:
                        (work_dir / name).write_bytes(fr.content)
                        local[name] = str(work_dir / name)
            if not run.get("passed"):
                report = (run.get("results") or {}).get("validation_report") or {}
                raise NotReady(f"특화 전처리가 통과하지 못했습니다 (실행 {run_id}, 단계 "
                               f"{run.get('failed_stage') or report.get('stage')}): {run.get('error')}")
            cr = client.get(f"{url}/runs/{run_id}/files/cleaned.csv")
            nr = client.get(f"{url}/runs/{run_id}/files/model_input.npy")
            if cr.status_code != 200 or nr.status_code != 200:
                raise NotReady(f"전처리 결과 파일을 받지 못했습니다 (실행 {run_id})")
            cleaned = pd.read_csv(io.BytesIO(cr.content))
            values = np.load(io.BytesIO(nr.content), allow_pickle=False)
    except httpx.HTTPError as e:
        raise NotReady(f"전처리 에이전트({url})에 연결하지 못했습니다: {type(e).__name__}") from e

    results = run.get("results") or {}
    report = results.get("validation_report") or {}
    columns = (results.get("model_input_spec") or {}).get("columns")
    sources, positions = report.get("source_columns"), report.get("row_positions")
    if not isinstance(columns, list) or not isinstance(sources, dict) or not isinstance(positions, list):
        raise NotReady(f"특화 전처리 결과에 모델 입력 열 · 원본 열 · 남긴 행 정보가 없습니다 (실행 {run_id})")
    out = ai_ready_frame(cleaned, values, columns, sources, positions)
    log = {
        "status": "done",
        "agent_run_id": run_id,
        "task": task,
        **_summary(results),
        "artifacts_local": local,
    }
    return out, json.loads(json.dumps(log, default=str, ensure_ascii=False))
