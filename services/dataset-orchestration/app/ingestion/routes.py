"""수집(커넥터) API (prefix: /api/v1/ingestion)."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Body, File, HTTPException, Query, UploadFile, status

from app.mapping.schemas.legacy import LegacyDataset
from app.mapping.services.pipeline import NotFound, NotReady

from .connectors import SourceAccessError
from .schemas import (
    AnnotationInfo,
    ConnectionTestResult,
    ConnectorTypeInfo,
    CreateSourceRequest,
    DataSource,
    RegisterGroupRequest,
)
from .service import IngestionService
from .uploads import UploadError, UploadResult

router = APIRouter()
_service: Optional[IngestionService] = None


def init_ingestion(service: IngestionService) -> None:
    global _service
    _service = service


def svc() -> IngestionService:
    if _service is None:
        raise HTTPException(500, "ingestion service not initialized")
    return _service


def _handle(fn, *a, **kw):
    try:
        return fn(*a, **kw)
    except NotFound as e:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"not found: {e.args[0]}")
    except NotReady as e:
        raise HTTPException(status.HTTP_409_CONFLICT, {"message": str(e), "blocking_issues": e.issues})
    except (SourceAccessError, UploadError) as e:
        raise HTTPException(422, {"message": str(e)})
    except ValueError as e:
        raise HTTPException(422, {"message": str(e)})


@router.get("/connector-types", response_model=list[ConnectorTypeInfo], summary="커넥터 유형 목록 (+설정 입력 스키마)")
def connector_types():
    return svc().types()


@router.post("/sources", response_model=DataSource, status_code=201, summary="데이터 소스(커넥터) 생성 — 위치만 등록")
def create_source(body: CreateSourceRequest):
    return _handle(svc().create, body)


@router.get("/sources", response_model=list[DataSource])
def list_sources():
    return svc().list()


@router.get("/sources/{source_id}", response_model=DataSource)
def get_source(source_id: str):
    return _handle(svc().get, source_id)


@router.post("/sources/{source_id}/test", response_model=ConnectionTestResult, summary="연결 테스트 (파일 수·용량)")
def test_source(source_id: str):
    return _handle(svc().test, source_id)


@router.post("/sources/{source_id}/discover", response_model=DataSource, summary="스키마 탐색 — 헤더가 같은 파일끼리 그룹화")
def discover(source_id: str):
    return _handle(svc().discover, source_id)


@router.get("/sources/{source_id}/groups/{group_id}/preview", summary="그룹 샘플 미리보기")
def preview(source_id: str, group_id: str, limit: int = Query(20, ge=1, le=500)):
    return _handle(svc().preview, source_id, group_id, limit)


@router.get("/sources/{source_id}/groups/{group_id}/annotation", response_model=Optional[AnnotationInfo],
            summary="컬럼 정의 파일(annotation) 해석 결과")
def annotation(source_id: str, group_id: str):
    return _handle(svc().annotation, source_id, group_id)


@router.post("/sources/{source_id}/groups/{group_id}/register", response_model=LegacyDataset, status_code=201,
             summary="그룹을 레거시 데이터셋으로 등록 (샘플·annotation 기반 분석) → 이후 /api/v1/mapping 사용")
def register_group(source_id: str, group_id: str, body: RegisterGroupRequest = Body(default_factory=RegisterGroupRequest)):
    return _handle(svc().register_group, source_id, group_id, body)


@router.post("/uploads", response_model=UploadResult, status_code=201,
             summary="사용자 파일 업로드 → UTF-8 CSV 로 표준화해 저장소에 적재 (반환된 location 으로 소스 생성)")
def upload_files(files: list[UploadFile] = File(..., description="CSV·TSV·TXT·Excel·Parquet·JSON·ZIP (여러 개 가능)"),
                 annotation: Optional[UploadFile] = File(None, description="(선택) 컬럼 정의서 xlsx/csv")):
    return _handle(
        svc().uploads.save,
        [(f.filename or "upload.csv", f.file) for f in files],
        (annotation.filename or "annotation.xlsx", annotation.file) if annotation and annotation.filename else None,
    )
