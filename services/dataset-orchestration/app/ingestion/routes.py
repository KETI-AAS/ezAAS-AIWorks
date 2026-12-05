"""수집(커넥터) API (prefix: /api/v1/ingestion)."""
from __future__ import annotations

from typing import Annotated, Optional

from fastapi import APIRouter, Body, Depends, File, Query, UploadFile

from app.common.web import state_dependency
from app.mapping.schemas.legacy import LegacyDataset

from .schemas import (
    AnnotationInfo,
    ConnectionTestResult,
    ConnectorTypeInfo,
    CreateSourceRequest,
    DataSource,
    RegisterGroupRequest,
)
from .service import IngestionService
from .uploads import UploadResult

router = APIRouter()
get_ingestion = state_dependency("ingestion")
IngestionDep = Annotated[IngestionService, Depends(get_ingestion)]


@router.get("/connector-types", response_model=list[ConnectorTypeInfo], summary="커넥터 유형 목록 (+설정 입력 스키마)")
def connector_types(svc: IngestionDep):
    return svc.types()


@router.post("/sources", response_model=DataSource, status_code=201, summary="데이터 소스(커넥터) 생성 — 위치만 등록")
def create_source(svc: IngestionDep, body: CreateSourceRequest):
    return svc.create(body)


@router.get("/sources", response_model=list[DataSource])
def list_sources(svc: IngestionDep):
    return svc.list()


@router.get("/sources/{source_id}", response_model=DataSource)
def get_source(svc: IngestionDep, source_id: str):
    return svc.get(source_id)


@router.post("/sources/{source_id}/test", response_model=ConnectionTestResult, summary="연결 테스트 (파일 수·용량)")
def test_source(svc: IngestionDep, source_id: str):
    return svc.test(source_id)


@router.post("/sources/{source_id}/discover", response_model=DataSource, summary="스키마 탐색 — 헤더가 같은 파일끼리 그룹화")
def discover(svc: IngestionDep, source_id: str):
    return svc.discover(source_id)


@router.get("/sources/{source_id}/groups/{group_id}/preview", summary="그룹 샘플 미리보기")
def preview(svc: IngestionDep, source_id: str, group_id: str, limit: int = Query(20, ge=1, le=500)):
    return svc.preview(source_id, group_id, limit)


@router.get("/sources/{source_id}/groups/{group_id}/annotation", response_model=Optional[AnnotationInfo],
            summary="컬럼 정의 파일(annotation) 해석 결과")
def annotation(svc: IngestionDep, source_id: str, group_id: str):
    return svc.annotation(source_id, group_id)


@router.post("/sources/{source_id}/groups/{group_id}/register", response_model=LegacyDataset, status_code=201,
             summary="그룹을 레거시 데이터셋으로 등록 (샘플·annotation 기반 분석) → 이후 /api/v1/mapping 사용")
def register_group(svc: IngestionDep, source_id: str, group_id: str, body: RegisterGroupRequest = Body(default_factory=RegisterGroupRequest)):
    return svc.register_group(source_id, group_id, body)


@router.post("/uploads", response_model=UploadResult, status_code=201,
             summary="사용자 파일 업로드 → UTF-8 CSV 로 표준화해 저장소에 적재 (반환된 location 으로 소스 생성)")
def upload_files(svc: IngestionDep, files: list[UploadFile] = File(..., description="CSV·TSV·TXT·Excel·Parquet·JSON·ZIP (여러 개 가능)"),
                 annotation: Optional[UploadFile] = File(None, description="(선택) 컬럼 정의서 xlsx/csv")):
    return svc.uploads.save(
        [(f.filename or "upload.csv", f.file) for f in files],
        (annotation.filename or "annotation.xlsx", annotation.file) if annotation and annotation.filename else None,
    )
