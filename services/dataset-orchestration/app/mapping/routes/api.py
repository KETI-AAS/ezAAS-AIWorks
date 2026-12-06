"""REST API (prefix: /api/v1)."""
from __future__ import annotations

import json
from typing import Annotated, Any, Optional

from fastapi import APIRouter, Body, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app.common.web import state_dependency
from app.mapping.schemas.build import AIReadyDataset, DatasetBuild, FeasibilityReport, GenerateRequest
from app.mapping.schemas.legacy import ColumnMetadataInput, LegacyDataset
from app.mapping.schemas.mapping import DecisionRequest, MappingSpec, ReviewResponse
from app.mapping.schemas.requirement import RequirementSet
from app.mapping.services.pipeline import MappingService

router = APIRouter()
get_mapping = state_dependency("mapping")
MappingDep = Annotated[MappingService, Depends(get_mapping)]


# --------------------------------------------------------------------------- 요구조건
_INCLUDE_TARGETS_DOC = "학습용: AAS Outputs 도 정답 컬럼(role=target)으로 매핑 대상에 포함"

@router.post("/requirements/parse", response_model=RequirementSet, status_code=201,
             summary="AAS(AI Model Nameplate) → 모델 입력 요구조건 구성")
def parse_requirements(svc: MappingDep, env: dict[str, Any] = Body(..., description="AAS Environment / Submodel JSON 또는 {inputs:[...]}"),
                       include_targets: bool = Query(False, description=_INCLUDE_TARGETS_DOC)):
    return svc.parse_requirements(env, include_targets)


@router.post("/requirements/parse-file", response_model=RequirementSet, status_code=201,
             summary="AAS JSON 파일 업로드로 요구조건 구성")
async def parse_requirements_file(svc: MappingDep, file: UploadFile = File(...),
                                  include_targets: bool = Query(False, description=_INCLUDE_TARGETS_DOC)):
    try:
        env = json.loads((await file.read()).decode("utf-8"))
    except Exception:
        raise HTTPException(422, "AAS JSON 파일을 읽을 수 없습니다 (AASX 는 capability-discovery 의 /aasx/convert 로 변환 후 사용)")
    return svc.parse_requirements(env, include_targets)


@router.get("/requirements/{requirement_set_id}", response_model=RequirementSet)
def get_requirements(svc: MappingDep, requirement_set_id: str):
    return svc.get_requirements(requirement_set_id)


@router.post("/requirements/{requirement_set_id}/reference-profile", response_model=RequirementSet,
             summary="모델 학습 데이터셋 업로드 → 입력별 값 범위(참조 프로파일) 등록")
async def attach_reference_profile(
    svc: MappingDep,
    requirement_set_id: str,
    file: UploadFile = File(..., description="모델을 학습한 데이터셋 (CSV/XLSX/Parquet/JSON)"),
    column_map: Optional[str] = Form(None, description='입력명과 컬럼명이 다를 때: {"CU": "Cu_conc"}'),
):
    try:
        cmap = json.loads(column_map) if column_map else None
    except json.JSONDecodeError:
        raise HTTPException(422, "column_map 은 JSON 객체여야 합니다")
    data = await file.read()
    return svc.attach_reference_profile(requirement_set_id, data, file.filename or "reference.csv", cmap)


# --------------------------------------------------------------------------- 레거시 데이터
@router.post("/legacy-datasets", response_model=LegacyDataset, status_code=201,
             summary="레거시 데이터 업로드·분석 (CSV/XLSX/Parquet/JSON + 선택 컬럼 메타데이터)")
async def upload_legacy(
    svc: MappingDep,
    file: UploadFile = File(...),
    metadata: Optional[str] = Form(None, description='{"columns": {"col": {"description": "...", "unit": "m/s"}}}'),
    metadata_file: Optional[UploadFile] = File(None),
    name: Optional[str] = Form(None),
):
    data = await file.read()
    meta: Any = metadata
    if metadata_file is not None:
        meta = (await metadata_file.read()).decode("utf-8")
    return svc.register_legacy(data, file.filename or "upload.csv", meta, name)


@router.get("/legacy-datasets/{legacy_dataset_id}", response_model=LegacyDataset)
def get_legacy(svc: MappingDep, legacy_dataset_id: str):
    return svc.get_legacy(legacy_dataset_id)


@router.patch("/legacy-datasets/{legacy_dataset_id}/columns/{column}", response_model=LegacyDataset,
              summary="컬럼 정보 보완(단위·설명·위치 등) → 재분석")
def supplement_column(svc: MappingDep, legacy_dataset_id: str, column: str, body: ColumnMetadataInput, actor: Optional[str] = Query(None)):
    return svc.supplement_column(legacy_dataset_id, column, body, actor)


# --------------------------------------------------------------------------- 빌드(매핑 작업)
class CreateBuildRequest(BaseModel):
    requirement_set_id: str
    legacy_dataset_id: str
    top_k: Optional[int] = None  # None: 시스템 기본값, 0: 컬럼 수 기반 자동


@router.post("/builds", response_model=DatasetBuild, status_code=201,
             summary="Top-K 후보 검색 + 요구조건 기반 적합성 판단")
def create_build(svc: MappingDep, body: CreateBuildRequest):
    return svc.create_build(body.requirement_set_id, body.legacy_dataset_id, body.top_k)


@router.get("/builds/{build_id}/feasibility", response_model=FeasibilityReport,
            summary="원천 데이터로 모델 추론/학습이 가능한지 1차 판정 (가능/조건부 가능/불가/판단 불가)")
def get_feasibility(svc: MappingDep, build_id: str):
    return svc.get_feasibility(build_id)


@router.get("/builds/{build_id}", response_model=DatasetBuild)
def get_build(svc: MappingDep, build_id: str):
    return svc.get_build(build_id)


@router.get("/builds/{build_id}/review", response_model=ReviewResponse,
            summary="입력항목별 추천 근거·요구조건 비교·미확인 항목·변환 미리보기")
def review(svc: MappingDep, build_id: str):
    return svc.review(build_id)


@router.post("/builds/{build_id}/decisions", response_model=ReviewResponse,
             summary="추천 수락 / 다른 후보 선택 / 정보 보완 / 미매핑")
def decisions(svc: MappingDep, build_id: str, body: DecisionRequest):
    return svc.apply_decisions(build_id, body)


class ConfirmRequest(BaseModel):
    decided_by: Optional[str] = None


@router.post("/builds/{build_id}/confirm", response_model=MappingSpec, status_code=201,
             summary="확정 매핑 → 매핑·변환 명세 생성")
def confirm(svc: MappingDep, build_id: str, body: ConfirmRequest = Body(default_factory=ConfirmRequest)):
    return svc.confirm(build_id, body.decided_by)


@router.post("/builds/{build_id}/standard", summary="② 표준 데이터 생성 — 매핑 명세로 추출·변환 + 공통 전처리 (standard 버킷)")
def generate_standard(svc: MappingDep, build_id: str, body: GenerateRequest = Body(default_factory=GenerateRequest)):
    std, report = svc.generate_standard(build_id, body)
    if std is None:
        raise HTTPException(422, {
            "message": "최종 검증 실패 — 매핑 또는 변환 조건 수정 후 재처리하세요",
            "validation": report.model_dump(mode="json"),
        })
    return std.model_dump(mode="json")


@router.post("/builds/{build_id}/ai-ready", summary="③ AI-Ready 데이터셋 생성 — 표준 데이터 + 특화 전처리 (ai-ready 버킷 + AAS)")
def generate_ai_ready(svc: MappingDep, build_id: str, body: GenerateRequest = Body(default_factory=GenerateRequest)):
    return svc.generate_ai_ready(build_id, body).model_dump(mode="json")


@router.post("/builds/{build_id}/generate", summary="② 표준 → ③ AI-Ready 를 한 번에 (기존 화면 호환)")
def generate(svc: MappingDep, build_id: str, body: GenerateRequest = Body(default_factory=GenerateRequest)):
    dataset, report = svc.generate(build_id, body)
    if dataset is None:
        raise HTTPException(422, {
            "message": "최종 검증 실패 — 매핑 또는 변환 조건 수정 후 재처리하세요",
            "validation": report.model_dump(mode="json"),
        })
    return dataset.model_dump(mode="json")


# --------------------------------------------------------------------------- 명세 / 데이터셋 / 이력
@router.get("/specs/suggest", summary="같은 모델로 확정했던 명세 추천 (새 데이터와의 컬럼 일치율 순)")
def suggest_specs(svc: MappingDep, requirement_set_id: str, legacy_dataset_id: str, limit: int = Query(5, ge=1, le=50)):
    return svc.suggest_specs(requirement_set_id, legacy_dataset_id, limit)


@router.get("/specs/{spec_id}", response_model=MappingSpec)
def get_spec(svc: MappingDep, spec_id: str):
    return svc.get_spec(spec_id)


class ReuseRequest(BaseModel):
    legacy_dataset_id: str
    requirement_set_id: Optional[str] = None


@router.post("/specs/{spec_id}/reuse", summary="기존 매핑 명세 재사용 + 변경 영향 항목 재검토")
def reuse_spec(svc: MappingDep, spec_id: str, body: ReuseRequest):
    return svc.reuse_spec(spec_id, body.legacy_dataset_id, body.requirement_set_id)


@router.get("/specs", response_model=list[MappingSpec], summary="재사용 가능한 명세 검색")
def find_specs(svc: MappingDep, requirement_set_id: str, legacy_dataset_id: str):
    return svc.find_reusable_specs(requirement_set_id, legacy_dataset_id)


@router.get("/datasets/{dataset_id}", response_model=AIReadyDataset)
def get_dataset(svc: MappingDep, dataset_id: str):
    return svc.get_dataset(dataset_id)


@router.get("/datasets/{dataset_id}/download")
def download_dataset(svc: MappingDep, dataset_id: str):
    ds = svc.get_dataset(dataset_id)
    return FileResponse(ds.stored_path, filename=f"{ds.name}.{ds.format}")


@router.get("/history", summary="요구조건·매핑·검증·생성 이력")
def history(svc: MappingDep, target_id: Optional[str] = None, limit: int = 200):
    return svc.repo.history(target_id, limit)


@router.get("/dictionary/concepts", summary="의미사전 개념 목록")
def concepts(svc: MappingDep, category: Optional[str] = None):
    out = []
    for c in svc.dictionary.concepts.values():
        if category and c.category != category:
            continue
        out.append({"concept_id": c.concept_id, "category": c.category, "names": c.names, "quantity": c.quantity,
                    "default_unit": c.default_unit, "synonyms": c.synonyms, "abbreviations": c.abbreviations})
    return out
