"""커넥터 공통 인터페이스.

새 원천 유형(MS-SQL, Parquet, Iceberg …)은 이 인터페이스를 구현해 registry 에 등록하면
매핑·생성 단계는 수정 없이 그대로 동작한다.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from pathlib import Path
from typing import ClassVar, Optional

import pandas as pd
from pydantic import BaseModel

from ..config import IngestionSettings
from ..schemas import AnnotationInfo, ConnectionTestResult, SchemaGroup, SourceFile


class Connector(ABC):
    type: ClassVar[str]
    title: ClassVar[str]
    description: ClassVar[str]
    config_model: ClassVar[type[BaseModel]]

    def __init__(self, config: BaseModel, settings: IngestionSettings):
        self.config = config
        self.settings = settings

    def validate(self) -> None:
        """생성 시점 설정 검증 (허용되지 않은 경로 등). 문제가 있으면 예외."""

    @abstractmethod
    def test(self) -> ConnectionTestResult:
        """연결 가능 여부, 대상 파일/테이블 수와 크기."""

    @abstractmethod
    def discover(self) -> list[SchemaGroup]:
        """스키마 탐색: 컬럼 구성이 같은 대상끼리 묶어 반환."""

    @abstractmethod
    def sample(self, group: SchemaGroup, n: int) -> pd.DataFrame:
        """매핑·프로파일용 샘플 (전체를 읽지 않음)."""

    @abstractmethod
    def count_rows(self, group: SchemaGroup) -> int:
        """전체 행 수 (전체 스캔이 필요할 수 있음)."""

    def estimate_rows(self, group: SchemaGroup) -> int:
        """전체 행 수 추정 (기본: 정확히 센다). 파일이 매우 많을 때 커넥터가 표본 기반으로 재정의한다."""
        return self.count_rows(group)

    @abstractmethod
    def extract(self, group: SchemaGroup, columns: list[str], out_path: Path) -> int:
        """지정 컬럼만 원천에서 읽어 Parquet 으로 저장. 반환: 행 수."""

    @abstractmethod
    def current_files(self, group: SchemaGroup) -> list[SourceFile]:
        """현재 원천 구성(재현성 확인용 manifest)."""

    def read_annotation(self, columns: list[str]) -> Optional[AnnotationInfo]:
        return None
