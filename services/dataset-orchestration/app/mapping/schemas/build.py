"""빌드(변환 작업)·검증·AI-Ready 데이터셋 스키마 (특허 10~11절).

DB ERD 대응: dataset_build / ai_ready_dataset 테이블.
데이터셋 생성 3단계: ① 레거시(legacy_dataset) → ② 표준 데이터(StandardData, dataset_build 에 연결)
→ ③ AI-Ready(AIReadyDataset). 저장 위치는 app/storage_layout.py 의 legacy / standard / ai-ready 버킷.
"""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any, Optional

from pydantic import BaseModel, Field

from .candidate import Feasibility, InputCandidates
from .common import utcnow
from .mapping import InputMappingState, ProcessingOptions


class BuildStep(str, Enum):
    CANDIDATES_READY = "candidates_ready"   # 후보 검색·판단 완료, 사용자 확인 대기
    MAPPING_CONFIRMED = "mapping_confirmed"  # 매핑 명세 생성됨
    STANDARD_READY = "standard_ready"       # ② 표준 데이터(시맨틱 매핑 + 공통 전처리) 생성됨
    VALIDATION_FAILED = "validation_failed"
    COMPLETED = "completed"                 # AI-Ready 데이터셋 생성 완료


class InputFeasibility(BaseModel):
    input_id: str
    name: str
    role: str                          # input / target
    feasibility: Feasibility
    column: Optional[str] = None       # 우선 추천 또는 유력 컬럼
    notes: list[str] = Field(default_factory=list)


class FeasibilityReport(BaseModel):
    """원천 데이터로 이 모델을 추론/학습할 수 있는지에 대한 1차 판정 (컬럼 선별 기준)."""

    inference: str                     # feasible / conditional / infeasible / undeterminable
    inference_label: str
    training: Optional[str] = None     # 정답(target) 요구조건이 있을 때만
    training_label: Optional[str] = None
    column_interpretability: float     # 값이 있는 컬럼 중 의미(개념)를 해석한 비율
    summary: str
    inputs: list[InputFeasibility] = Field(default_factory=list)


class DatasetBuild(BaseModel):
    build_id: str
    requirement_set_id: str
    legacy_dataset_id: str
    current_step: BuildStep = BuildStep.CANDIDATES_READY
    top_k: int
    candidates: dict[str, InputCandidates] = Field(default_factory=dict)
    feasibility: Optional[FeasibilityReport] = None
    states: dict[str, InputMappingState] = Field(default_factory=dict)
    spec_id: Optional[str] = None
    ai_ready_dataset_id: Optional[str] = None
    standard: Optional["StandardData"] = None   # ② 표준 데이터 (생성 전에는 None)
    last_validation: Optional["ValidationReport"] = None
    reused_from_spec_id: Optional[str] = None
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
    completed_at: Optional[datetime] = None


class ValidationIssue(BaseModel):
    code: str
    severity: str                 # error / warning
    message: str
    input_id: Optional[str] = None
    source_column: Optional[str] = None


class ColumnStat(BaseModel):
    column: str
    dtype: str
    count: int
    missing: int
    min: Optional[float] = None
    max: Optional[float] = None
    mean: Optional[float] = None
    std: Optional[float] = None


class ValidationReport(BaseModel):
    passed: bool
    checked_at: datetime = Field(default_factory=utcnow)
    checks: dict[str, bool] = Field(default_factory=dict)
    issues: list[ValidationIssue] = Field(default_factory=list)
    column_stats: list[ColumnStat] = Field(default_factory=list)  # 품질 보조정보


class StandardData(BaseModel):
    """② 표준 데이터 — 확정한 매핑 명세로 추출·변환하고 공통 전처리까지 마친 표. AI-Ready 의 입력."""
    build_id: str
    spec_id: str
    spec_hash: Optional[str] = None
    format: str = "csv"
    stored_path: str                       # 서비스 작업 사본 (로컬)
    content_hash: str
    record_count: int
    column_count: int
    columns: list[str]
    validation: "ValidationReport"
    processing: dict[str, Any] = Field(default_factory=dict)   # 공통 전처리 설정
    applied: dict[str, Any] = Field(default_factory=dict)     # 적용 기록 (dataset_builder 로그)
    # 저장소 적재 정보 (data_uri, spec_uri, prefix, data_bytes) — app.catalog 가 채운다
    storage: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime = Field(default_factory=utcnow)


class GenerateRequest(BaseModel):
    output_format: str = "csv"   # csv / parquet / json
    name: Optional[str] = None
    # 카탈로그 폴더 키 = 플랫폼의 모델 ID (ai-ready/{catalog_key}/{dataset_id}/). 없으면 모델 AAS 에서 유도
    catalog_key: Optional[str] = None
    processing: Optional[ProcessingOptions] = None
    # 모델의 과제 종류(Regression · Classification 등) — ③ 공통 · 특화 전처리(전처리 에이전트)가 쓴다
    task: Optional[str] = None


class AIReadyDataset(BaseModel):
    ai_ready_dataset_id: str
    build_id: str
    spec_id: str
    spec_hash: Optional[str] = None
    name: str
    format: str
    version: str = "1"
    stored_path: str
    content_hash: str
    record_count: int
    column_count: int
    columns: list[str]
    validation: ValidationReport
    lineage: dict[str, Any] = Field(default_factory=dict)
    # AAS 카탈로그 적재 정보 (aas_id, aas_uri, data_uri, spec_uri, prefix ...) — app.catalog 가 채운다
    catalog: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime = Field(default_factory=utcnow)


DatasetBuild.model_rebuild()
