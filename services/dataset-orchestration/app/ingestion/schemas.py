"""수집 계층 스키마.

DB(ERD) 대응: DataSource → legacy_dataset.connection_type / connection_config / connection_status,
SchemaGroup 등록 결과 → legacy_dataset (1 그룹 = 1 레거시 데이터셋).
"""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

from app.mapping.schemas.common import utcnow
from app.mapping.schemas.legacy import ColumnMetadataInput


class ConnectorType(str, Enum):
    CSV = "csv"


class CsvSourceConfig(BaseModel):
    """CSV 커넥터 설정 — 객체 저장소(s3://bucket/prefix) 또는 허용된 서버 로컬 경로."""

    location: str = Field(..., description="s3://landing/pcb_etching/ 또는 /data/landing/pcb_etching")
    pattern: str = Field("*.csv", description="파일 패턴. 하위 폴더까지: **/*.csv")
    delimiter: Optional[str] = Field(None, description="구분자. 비우면 자동 감지")
    header: bool = True
    encoding: str = Field("auto", description="auto(UTF-8 시도 후 CP949) / utf-8 / cp949 / euc-kr / utf-16 / latin-1")
    null_strings: list[str] = Field(default_factory=lambda: ["", "NA", "N/A", "NULL", "null", "-"])
    annotation_uri: Optional[str] = Field(
        None, description="컬럼 정의 파일(xlsx/csv): column_name, description, data_type, unit, role ...")
    annotation_dataset_name: Optional[str] = Field(None, description="annotation 에 여러 데이터셋이 있을 때 선택")


class ConnectorTypeInfo(BaseModel):
    type: ConnectorType
    title: str
    description: str
    config_schema: dict[str, Any]       # UI 가 설정 입력 폼을 그릴 때 사용


class CreateSourceRequest(BaseModel):
    name: str
    connector_type: ConnectorType = ConnectorType.CSV
    config: dict[str, Any]


class SourceFile(BaseModel):
    path: str
    size: Optional[int] = None


class ConnectionTestResult(BaseModel):
    ok: bool
    checked_at: datetime = Field(default_factory=utcnow)
    file_count: int = 0
    total_bytes: int = 0
    sample_files: list[str] = Field(default_factory=list)
    message: str = ""
    warnings: list[str] = Field(default_factory=list)


class GroupColumn(BaseModel):
    name: str
    type: str                     # DuckDB 추론 자료형 (BIGINT, DOUBLE, VARCHAR, TIMESTAMP ...)


class SchemaGroup(BaseModel):
    """헤더(컬럼 구성)가 같은 파일 묶음 = 하나의 레거시 데이터셋 후보."""

    group_id: str
    columns: list[GroupColumn]
    file_count: int
    total_bytes: int = 0
    files: list[SourceFile] = Field(default_factory=list)
    type_conflicts: dict[str, list[str]] = Field(default_factory=dict)  # 파일마다 다르게 추론된 컬럼 자료형
    # 스키마 확인 방식: exact = 모든 파일 헤더 확인 / sampled = 표본 파일 헤더로 추정
    schema_basis: Literal["exact", "sampled"] = "exact"
    checked_file_count: Optional[int] = None   # 헤더를 실제로 확인한 파일 수
    notes: list[str] = Field(default_factory=list)
    legacy_dataset_id: Optional[str] = None


class AnnotationInfo(BaseModel):
    """컬럼 정의 파일을 해석한 결과."""

    uri: str
    columns: dict[str, ColumnMetadataInput]
    missing_in_data: list[str] = Field(default_factory=list)       # annotation 에는 있으나 데이터에 없는 컬럼
    not_annotated: list[str] = Field(default_factory=list)         # 데이터에는 있으나 annotation 에 없는 컬럼
    has_unit: bool = False
    warnings: list[str] = Field(default_factory=list)


class DataSource(BaseModel):
    source_id: str
    name: str
    connector_type: ConnectorType
    config: dict[str, Any]
    status: Literal["created", "connected", "failed", "discovered"] = "created"
    last_test: Optional[ConnectionTestResult] = None
    groups: list[SchemaGroup] = Field(default_factory=list)
    discovered_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=utcnow)

    def group(self, group_id: str) -> Optional[SchemaGroup]:
        return next((g for g in self.groups if g.group_id == group_id), None)


class RegisterGroupRequest(BaseModel):
    name: Optional[str] = None
    sample_rows: Optional[int] = None          # 기본: INGESTION_SAMPLE_ROWS
    count_rows: bool = False                   # 전체 행 수 계산(전체 스캔) 여부
    use_annotation: bool = True
    metadata: Optional[dict[str, Any]] = None  # 컬럼 메타데이터 직접 지정 (annotation 보다 우선)
