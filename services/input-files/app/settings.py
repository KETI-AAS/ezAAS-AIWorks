# 환경 변수만 읽는다. 필수 값이 없으면 변수 이름만 대고 멈춘다(값은 절대 적지 않는다).
import os
from dataclasses import dataclass


class MissingSetting(RuntimeError):
    pass


def _required(name: str) -> str:
    v = os.environ.get(name, "").strip()
    if not v:
        raise MissingSetting(f"환경 변수 {name} 가 없다")
    return v


@dataclass(frozen=True)
class Settings:
    s3_endpoint: str
    s3_access_key: str
    s3_secret_key: str
    s3_region: str
    bucket: str
    db_url: str
    max_bytes: int


def load_settings() -> Settings:
    raw_max = os.environ.get("REGISTRY_INPUT_MAX_BYTES", "").strip()
    try:
        max_bytes = int(raw_max) if raw_max else 500_000_000
    except ValueError:
        raise MissingSetting("환경 변수 REGISTRY_INPUT_MAX_BYTES 는 정수여야 한다") from None
    return Settings(
        s3_endpoint=os.environ.get("REGISTRY_S3_ENDPOINT", "").strip() or "http://127.0.0.1:7070",
        s3_access_key=_required("REGISTRY_S3_ACCESS_KEY"),
        s3_secret_key=_required("REGISTRY_S3_SECRET_KEY"),
        s3_region=os.environ.get("REGISTRY_S3_REGION", "").strip() or "us-east-1",
        bucket=os.environ.get("REGISTRY_INPUT_BUCKET", "").strip() or "aas-inputs",
        db_url=_required("REGISTRY_DB_URL"),
        max_bytes=max_bytes,
    )
