"""수집 계층 설정 (환경변수)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field


def _bool(v: str | None, default: bool = False) -> bool:
    if v is None:
        return default
    return v.strip().lower() in {"1", "true", "yes", "on"}


def _env(primary: str, legacy: str, default: str) -> str:
    return os.getenv(primary) or os.getenv(legacy) or default


@dataclass
class IngestionSettings:
    # 객체 저장소 (RustFS / MinIO 등 S3 호환). S3_* 우선, 없으면 기존 MINIO_* 사용
    s3_endpoint: str = _env("S3_ENDPOINT", "MINIO_ENDPOINT", "")      # host:port (예: rustfs:9000)
    s3_access_key: str = _env("S3_ACCESS_KEY", "MINIO_ACCESS_KEY", "")
    s3_secret_key: str = _env("S3_SECRET_KEY", "MINIO_SECRET_KEY", "")
    s3_region: str = _env("S3_REGION", "MINIO_REGION", "us-east-1")
    s3_use_ssl: bool = _bool(_env("S3_SECURE", "MINIO_SECURE", "false"), False)
    s3_url_style: str = _env("S3_URL_STYLE", "MINIO_URL_STYLE", "path")  # path 스타일(RustFS·MinIO 기본)

    # 서버 로컬 경로 커넥터 허용 루트 (콤마 구분). 비어 있으면 로컬 경로 사용 불가(보안)
    local_roots: list[str] = field(
        default_factory=lambda: [p.strip() for p in os.getenv("INGESTION_LOCAL_ROOTS", "").split(",") if p.strip()]
    )

    # 샘플링 / 탐색 한도
    sample_rows: int = int(os.getenv("INGESTION_SAMPLE_ROWS", "5000"))       # 매핑·프로파일용 샘플 행 수
    sample_files: int = int(os.getenv("INGESTION_SAMPLE_FILES", "10"))       # 샘플을 고르게 뽑을 파일 수
    max_files: int = int(os.getenv("INGESTION_MAX_FILES", "20000"))          # 한 소스에서 다룰 최대 파일 수
    sniff_rows: int = int(os.getenv("INGESTION_SNIFF_ROWS", "2048"))         # 자료형 추론에 쓰는 행 수
    schema_check_limit: int = int(os.getenv("INGESTION_SCHEMA_CHECK_LIMIT", "2000"))  # 헤더를 개별 확인할 최대 파일 수
