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


def _opt(name: str, default: str) -> str:
    return os.environ.get(name, "").strip() or default


@dataclass(frozen=True)
class Settings:
    s3_endpoint: str
    s3_access_key: str
    s3_secret_key: str
    s3_region: str
    bucket: str
    db_url: str
    de_url: str
    hub_url: str  # 비면 Hub 미설정. 등록은 hub_not_configured 로 실패한다.
    max_bytes: int
    aasx_max_bytes: int = 100_000_000  # 올리는 AASX 한 개 상한
    nameplate_semantic_ids: tuple[str, ...] = ()  # 규격 값에 더해 받을 명판 semanticId(쉼표 목록)
    dataset_semantic_ids: tuple[str, ...] = ()  # 규격 값에 더해 받을 데이터셋 semanticId
    de_artifact_timeout_seconds: float = 120.0  # 엔진에서 묶음 · AASX 하나를 흘려 받는 전체 시간 상한(초)


def _list(name: str) -> tuple[str, ...]:
    return tuple(v.strip() for v in os.environ.get(name, "").split(",") if v.strip())


def load_settings() -> Settings:
    raw_max = os.environ.get("REGISTRY_MODEL_MAX_BYTES", "").strip()
    try:
        max_bytes = int(raw_max) if raw_max else 500_000_000
    except ValueError:
        raise MissingSetting("환경 변수 REGISTRY_MODEL_MAX_BYTES 는 정수여야 한다") from None
    raw_aasx = os.environ.get("REGISTRY_AASX_MAX_BYTES", "").strip()
    try:
        aasx_max_bytes = int(raw_aasx) if raw_aasx else 100_000_000
    except ValueError:
        raise MissingSetting("환경 변수 REGISTRY_AASX_MAX_BYTES 는 정수여야 한다") from None
    raw_timeout = os.environ.get("REGISTRY_DE_ARTIFACT_TIMEOUT_SECONDS", "").strip()
    try:
        artifact_timeout = float(raw_timeout) if raw_timeout else 120.0
    except ValueError:
        artifact_timeout = 0.0
    if not artifact_timeout > 0:  # 숫자가 아니거나 0 이하 · NaN
        raise MissingSetting("환경 변수 REGISTRY_DE_ARTIFACT_TIMEOUT_SECONDS 는 0 보다 큰 숫자여야 한다")
    return Settings(
        s3_endpoint=_opt("REGISTRY_S3_ENDPOINT", "http://127.0.0.1:7070"),
        s3_access_key=_required("REGISTRY_S3_ACCESS_KEY"),
        s3_secret_key=_required("REGISTRY_S3_SECRET_KEY"),
        s3_region=_opt("REGISTRY_S3_REGION", "us-east-1"),
        bucket=_opt("REGISTRY_MODEL_BUCKET", "aas-models"),
        db_url=_required("REGISTRY_DB_URL"),
        de_url=_opt("REGISTRY_DE_URL", "http://127.0.0.1:8000"),
        hub_url=_opt("REGISTRY_HUB_URL", ""),
        max_bytes=max_bytes,
        aasx_max_bytes=aasx_max_bytes,
        nameplate_semantic_ids=_list("REGISTRY_NAMEPLATE_SEMANTIC_IDS"),
        dataset_semantic_ids=_list("REGISTRY_DATASET_SEMANTIC_IDS"),
        de_artifact_timeout_seconds=artifact_timeout,
    )


@dataclass(frozen=True)
class SyncSettings:
    db_url: str
    de_url: str


def load_sync_settings() -> SyncSettings:
    """맞추기 명령용. 저장소 키는 요구하지 않는다."""
    return SyncSettings(db_url=_required("REGISTRY_DB_URL"), de_url=_opt("REGISTRY_DE_URL", "http://127.0.0.1:8000"))
