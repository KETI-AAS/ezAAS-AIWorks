"""수집 계층 설정 (환경변수)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field


def _bool(v: str | None, default: bool = False) -> bool:
    if v is None:
        return default
    return v.strip().lower() in {"1", "true", "yes", "on"}


def _env(name: str, default: str) -> str:
    return (os.getenv(name) or "").strip() or default


# 이름을 바꾼 설정(2026-12). RustFS 는 AI Works 공통 자원이라 RegistryEngine 과 같은 AIWORKS_S3_* 이름을 쓴다.
# 이름과 로컬 예시 값은 저장소 루트 .env.example.
RENAMED = {
    "S3_ENDPOINT": "AIWORKS_S3_ENDPOINT", "MINIO_ENDPOINT": "AIWORKS_S3_ENDPOINT",
    "S3_ACCESS_KEY": "AIWORKS_S3_ACCESS_KEY", "MINIO_ACCESS_KEY": "AIWORKS_S3_ACCESS_KEY",
    "S3_SECRET_KEY": "AIWORKS_S3_SECRET_KEY", "MINIO_SECRET_KEY": "AIWORKS_S3_SECRET_KEY",
    "S3_REGION": "AIWORKS_S3_REGION", "MINIO_REGION": "AIWORKS_S3_REGION",
    "S3_SECURE": "AIWORKS_S3_SECURE", "MINIO_SECURE": "AIWORKS_S3_SECURE",
    "S3_URL_STYLE": "AIWORKS_S3_URL_STYLE", "MINIO_URL_STYLE": "AIWORKS_S3_URL_STYLE",
    "S3_BUCKET_MODEL_REGISTRY": "AIWORKS_MODEL_BUCKET",
}


def check_renamed() -> None:
    """옛 이름이 설정돼 있는데 새 이름이 비어 있으면 멈춘다 — 조용히 서버 로컬 저장소로 돌지 않게."""
    stale = sorted({f"{old} → {new}" for old, new in RENAMED.items()
                    if (os.getenv(old) or "").strip() and not (os.getenv(new) or "").strip()})
    if stale:
        raise RuntimeError("환경 변수 이름이 바뀌었다: " + ", ".join(stale))


def _endpoint_is_https() -> bool:
    return _env("AIWORKS_S3_ENDPOINT", "").lower().startswith("https://")


@dataclass
class IngestionSettings:
    # 객체 저장소 (RustFS 등 S3 호환). AI Works 공통 이름 AIWORKS_S3_*.
    s3_endpoint: str = _env("AIWORKS_S3_ENDPOINT", "")      # http://host:port 또는 host:port (예: http://rustfs:9000)
    s3_access_key: str = _env("AIWORKS_S3_ACCESS_KEY", "")
    s3_secret_key: str = _env("AIWORKS_S3_SECRET_KEY", "")
    s3_region: str = _env("AIWORKS_S3_REGION", "us-east-1")
    # https:// 주소면 켜진다. 주소에 http(s):// 가 없을 때만 AIWORKS_S3_SECURE 로 정한다.
    s3_use_ssl: bool = _bool(os.getenv("AIWORKS_S3_SECURE"), _endpoint_is_https())
    s3_url_style: str = _env("AIWORKS_S3_URL_STYLE", "path")  # path 스타일(RustFS 기본)

    # 서버 로컬 경로 커넥터 허용 루트 (콤마 구분). 비어 있으면 로컬 경로 사용 불가(보안)
    local_roots: list[str] = field(
        default_factory=lambda: [p.strip() for p in os.getenv("INGESTION_LOCAL_ROOTS", "").split(",") if p.strip()]
    )

    # 서비스가 쓰는 저장소(업로드·AI-Ready·AAS): auto = S3 설정이 있으면 객체 저장소, 없으면 서버 로컬 / local = 항상 로컬
    # 버킷·경로 규칙은 app/storage_layout.py (raw / standardized / ai-ready, 원천은 landing)
    upload_storage: str = os.getenv("INGESTION_UPLOAD_STORAGE", "auto")
    upload_max_bytes: int = int(os.getenv("INGESTION_UPLOAD_MAX_BYTES", str(2 * 1024**3)))   # 요청당 2GB

    # 샘플링 / 탐색 한도
    sample_rows: int = int(os.getenv("INGESTION_SAMPLE_ROWS", "5000"))       # 매핑·프로파일용 샘플 행 수
    sample_files: int = int(os.getenv("INGESTION_SAMPLE_FILES", "10"))       # 샘플을 고르게 뽑을 파일 수
    max_files: int = int(os.getenv("INGESTION_MAX_FILES", "20000"))          # 한 소스에서 다룰 최대 파일 수
    sniff_rows: int = int(os.getenv("INGESTION_SNIFF_ROWS", "2048"))         # 자료형 추론에 쓰는 행 수
    schema_check_limit: int = int(os.getenv("INGESTION_SCHEMA_CHECK_LIMIT", "2000"))  # 헤더를 개별 확인할 최대 파일 수
    # 파일 수가 schema_check_limit 를 넘으면 전 파일 헤더 대신 고르게 뽑은 표본 파일의 헤더로 스키마를 추정한다
    schema_probe_files: int = int(os.getenv("INGESTION_SCHEMA_PROBE_FILES", "200"))
    # 이 파일 수를 넘으면 전체 행 수를 표본 파일로 추정한다 (정확한 행 수는 AI-Ready 생성 시 확정)
    exact_count_file_limit: int = int(os.getenv("INGESTION_EXACT_COUNT_FILE_LIMIT", "2000"))
    count_probe_files: int = int(os.getenv("INGESTION_COUNT_PROBE_FILES", "30"))
