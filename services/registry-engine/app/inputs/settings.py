# RegistryEngine 입력 파일 받기 설정. 환경 변수만 읽는다. 이름 규칙은 app/settings.py 와 같다. 필수 값이 없으면 변수 이름만 대고 멈춘다(값은 절대 적지 않는다).
import os
from dataclasses import dataclass

from app.settings import MissingSetting, check_renamed

__all__ = ["MissingSetting", "Settings", "load_settings"]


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
    check_renamed()
    raw_max = os.environ.get("REGISTRY_INPUT_MAX_BYTES", "").strip()
    try:
        max_bytes = int(raw_max) if raw_max else 500_000_000
    except ValueError:
        raise MissingSetting("환경 변수 REGISTRY_INPUT_MAX_BYTES 는 정수여야 한다") from None
    return Settings(
        s3_endpoint=_required("AIWORKS_S3_ENDPOINT"),
        s3_access_key=_required("AIWORKS_S3_ACCESS_KEY"),
        s3_secret_key=_required("AIWORKS_S3_SECRET_KEY"),
        s3_region=os.environ.get("AIWORKS_S3_REGION", "").strip() or "us-east-1",
        bucket=os.environ.get("REGISTRY_INPUT_BUCKET", "").strip() or "aas-inputs",
        db_url=_required("AIWORKS_DATABASE_URL"),
        max_bytes=max_bytes,
    )
