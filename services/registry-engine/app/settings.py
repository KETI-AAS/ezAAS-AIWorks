# RegistryEngine 설정. 환경 변수만 읽는다. 필수 값이 없으면 변수 이름만 대고 멈춘다(값은 절대 적지 않는다).
# 공통 자원(DB · RustFS · 버킷)은 AIWORKS_*, 다른 서비스 주소는 <서비스>_URL, 이 서비스만 쓰는 값은 REGISTRY_* 이다.
# 이름과 로컬 예시 값은 저장소 루트 .env.example.
import os
import re
from dataclasses import dataclass, field


class MissingSetting(RuntimeError):
    pass


def _required(name: str) -> str:
    v = os.environ.get(name, "").strip()
    if not v:
        raise MissingSetting(f"환경 변수 {name} 가 없다")
    return v


def _opt(name: str, default: str) -> str:
    return os.environ.get(name, "").strip() or default


# 이름을 바꾼 설정(2026-12). 옛 이름만 남아 있으면 조용히 기본값으로 돌지 않게 새 이름을 대고 멈춘다.
RENAMED = {
    "REGISTRY_DB_URL": "AIWORKS_DATABASE_URL",
    "REGISTRY_S3_ENDPOINT": "AIWORKS_S3_ENDPOINT",
    "REGISTRY_S3_ACCESS_KEY": "AIWORKS_S3_ACCESS_KEY",
    "REGISTRY_S3_SECRET_KEY": "AIWORKS_S3_SECRET_KEY",
    "REGISTRY_S3_REGION": "AIWORKS_S3_REGION",
    "REGISTRY_MODEL_BUCKET": "AIWORKS_MODEL_BUCKET",
    "REGISTRY_DE_URL": "DEPLOY_ENGINE_URL",
    "REGISTRY_RELAY_TOKEN": "AIWORKS_RELAY_TOKEN",
    "REGISTRY_DE_ARTIFACT_TIMEOUT_SECONDS": "REGISTRY_DEPLOY_ENGINE_ARTIFACT_TIMEOUT_SECONDS",
}


def check_renamed() -> None:
    """옛 이름이 설정돼 있는데 새 이름이 비어 있으면 멈춘다."""
    stale = [f"{old} → {new}" for old, new in RENAMED.items() if os.environ.get(old, "").strip() and not os.environ.get(new, "").strip()]
    if stale:
        raise MissingSetting("환경 변수 이름이 바뀌었다: " + ", ".join(stale))


@dataclass(frozen=True)
class Settings:
    s3_endpoint: str
    s3_access_key: str
    s3_secret_key: str
    s3_region: str
    bucket: str
    db_url: str
    deploy_engine_url: str
    hub_url: str  # AAS_HUB_BASE_URL(없으면 옛 이름 REGISTRY_HUB_URL). hub_url · 로그인 id · 비밀번호 중 하나라도 비면 Hub 미설정 — 등록은 hub_not_configured 로 실패한다.
    max_bytes: int
    aasx_max_bytes: int = 100_000_000  # 올리는 AASX 한 개 상한
    nameplate_semantic_ids: tuple[str, ...] = ()  # 규격 값에 더해 받을 명판 semanticId(쉼표 목록)
    dataset_semantic_ids: tuple[str, ...] = ()  # 규격 값에 더해 받을 데이터셋 semanticId
    deploy_engine_artifact_timeout_seconds: float = 120.0  # 엔진에서 묶음 · AASX 하나를 흘려 받는 전체 시간 상한(초)
    hub_login_id: str = ""  # AAS_HUB_LOGIN_ID — Hub 도구 계정 id(구성 정보)
    hub_login_pw: str = field(default="", repr=False)  # AAS_HUB_LOGIN_PW — 비밀. repr · 로그에 나오지 않게 repr=False
    # AAS_HUB_MIRROR_DSN — 허브 읽기 둘(db_hub)만 이 DSN(서버2 거울)으로 읽는다. 없거나 빈 값이면 None → db_url. 비밀번호가 들어 있다 — repr=False.
    hub_mirror_dsn: str | None = field(default=None, repr=False)
    # AAS_HUB_AASX_SOURCE — 허브 인스턴스를 등록할 때 AASX 를 어디서 얻나. mirror(기본) = 서버2 거울 자료로 우리가 AASX 를 만듦 · hub = 같은 서버2 포장 + File 값이 가리키는 첨부만 Hub 에서 받아 보탬.
    hub_aasx_source: str = "mirror"
    # 학습 데이터셋 파일(0221): 올리는 파일 한 개 상한과 객체 저장소 버킷. 열쇠는 sha256/<지문>(모델 · AASX 와 같은 꼴)
    dataset_max_bytes: int = 1_000_000_000
    dataset_bucket: str = "aas-datasets"
    # REGISTRY_RESTORE_DIR(0254): 관리자 삭제 전에 되살림 SQL 을 쓰는 폴더. 컨테이너를 다시 켜도 남고 git 밖인 곳. 없으면 삭제만 503.
    restore_dir: str | None = None
    # 입력 파일 넘김(0268): POST /inference-inputs 를 그대로 넘길 입력 파일 서비스 주소(끝 / 없음)와 보내기 · 답 기다리기 한 번의 상한(초).
    # 답 기다리기는 입력 파일 서비스가 본문을 다 받은 뒤 저장소에 올리고 행을 쓰는 시간까지 든다.


def _list(name: str) -> tuple[str, ...]:
    return tuple(v.strip() for v in os.environ.get(name, "").split(",") if v.strip())


def load_settings() -> Settings:
    check_renamed()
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
    raw_dataset = os.environ.get("REGISTRY_DATASET_MAX_BYTES", "").strip()
    try:
        dataset_max_bytes = int(raw_dataset) if raw_dataset else 1_000_000_000
    except ValueError:
        raise MissingSetting("환경 변수 REGISTRY_DATASET_MAX_BYTES 는 정수여야 한다") from None
    raw_timeout = os.environ.get("REGISTRY_DEPLOY_ENGINE_ARTIFACT_TIMEOUT_SECONDS", "").strip()
    try:
        artifact_timeout = float(raw_timeout) if raw_timeout else 120.0
    except ValueError:
        artifact_timeout = 0.0
    if not artifact_timeout > 0:  # 숫자가 아니거나 0 이하 · NaN
        raise MissingSetting("환경 변수 REGISTRY_DEPLOY_ENGINE_ARTIFACT_TIMEOUT_SECONDS 는 0 보다 큰 숫자여야 한다")
    hub_url = _opt("AAS_HUB_BASE_URL", "") or _opt("REGISTRY_HUB_URL", "")
    if hub_url and not re.fullmatch(r"https?://[^\s/?#]+(/[^\s?#]*)?", hub_url):
        raise MissingSetting("환경 변수 AAS_HUB_BASE_URL 은 http:// 또는 https:// 주소여야 한다")
    hub_aasx_source = _opt("AAS_HUB_AASX_SOURCE", "mirror")
    if hub_aasx_source not in ("mirror", "hub"):
        raise MissingSetting("환경 변수 AAS_HUB_AASX_SOURCE 는 mirror 또는 hub 여야 한다")
    return Settings(
        s3_endpoint=_required("AIWORKS_S3_ENDPOINT"),
        s3_access_key=_required("AIWORKS_S3_ACCESS_KEY"),
        s3_secret_key=_required("AIWORKS_S3_SECRET_KEY"),
        s3_region=_opt("AIWORKS_S3_REGION", "us-east-1"),
        bucket=_opt("AIWORKS_MODEL_BUCKET", "aas-models"),
        db_url=_required("AIWORKS_DATABASE_URL"),
        deploy_engine_url=_required("DEPLOY_ENGINE_URL"),
        hub_url=hub_url,
        max_bytes=max_bytes,
        aasx_max_bytes=aasx_max_bytes,
        nameplate_semantic_ids=_list("REGISTRY_NAMEPLATE_SEMANTIC_IDS"),
        dataset_semantic_ids=_list("REGISTRY_DATASET_SEMANTIC_IDS"),
        deploy_engine_artifact_timeout_seconds=artifact_timeout,
        hub_login_id=_opt("AAS_HUB_LOGIN_ID", ""),
        hub_login_pw=_opt("AAS_HUB_LOGIN_PW", ""),
        hub_mirror_dsn=_opt("AAS_HUB_MIRROR_DSN", "") or None,
        hub_aasx_source=hub_aasx_source,
        dataset_max_bytes=dataset_max_bytes,
        dataset_bucket=_opt("REGISTRY_DATASET_BUCKET", "aas-datasets"),
        restore_dir=_opt("REGISTRY_RESTORE_DIR", "") or None,
    )


HUB_LOGIN_NAMES = ("AAS_HUB_BASE_URL", "AAS_HUB_LOGIN_ID", "AAS_HUB_LOGIN_PW")


def check_hub_source(s: Settings) -> str:
    """시작할 때 한 번. AAS_HUB_AASX_SOURCE=hub 인데 Hub 접속 설정 셋 중 비는 것이 있으면 그 이름만 대고 멈춘다(값은 적지 않는다).
    거울 포장으로 조용히 돌아가지 않는다 — hub 를 고른 사람은 Hub 첨부가 담기길 바라므로, 첨부 없이 등록되는 것보다 서지 않는 편이 안전하다.
    돌려주는 것은 로그에 쓸 낱말(hub | mirror). AAS_HUB_BASE_URL 이 비어도 옛 이름 REGISTRY_HUB_URL 이 있으면 채워진 것으로 본다(load_settings)."""
    if s.hub_aasx_source != "hub":
        return "mirror"
    values = (s.hub_url, s.hub_login_id, s.hub_login_pw)
    missing = [name for name, value in zip(HUB_LOGIN_NAMES, values) if not value]
    if missing:
        raise MissingSetting(f"AAS_HUB_AASX_SOURCE=hub 인데 환경 변수 {', '.join(missing)} 가 없다")
    return "hub"


@dataclass(frozen=True)
class SyncSettings:
    db_url: str
    deploy_engine_url: str


def load_sync_settings() -> SyncSettings:
    """맞추기 명령용. 저장소 키는 요구하지 않는다."""
    check_renamed()
    return SyncSettings(db_url=_required("AIWORKS_DATABASE_URL"), deploy_engine_url=_required("DEPLOY_ENGINE_URL"))
