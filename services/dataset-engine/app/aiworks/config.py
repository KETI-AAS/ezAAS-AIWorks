"""AI Works 테이블 연결 설정 (환경변수)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field

# 개발용 사용자 ② (레거시 데이터를 올리고 AI-Ready 데이터셋을 만드는 사람).
# SSO 가 붙기 전까지 서비스의 '현재 사용자'는 이 이메일로 고정한다 → current_user_email() 만 바꾸면 된다.
DEFAULT_DATA_USER_EMAIL = "data-user@aiworks.local"


@dataclass
class AiWorksSettings:
    # 인스턴스를 만들 때 환경변수를 읽는다 (테스트에서 환경을 바꿔도 반영되도록)
    database_url: str = field(default_factory=lambda: os.getenv("AIWORKS_DATABASE_URL", ""))
    schema: str = field(default_factory=lambda: os.getenv("AIWORKS_DB_SCHEMA", "aiworks"))
    user_email: str = field(default_factory=lambda: os.getenv("AIWORKS_CURRENT_USER_EMAIL", DEFAULT_DATA_USER_EMAIL))
    # DB 에 기록하면 파일은 반드시 RustFS(S3)에 있어야 한다 (DB 의 경로를 다른 서비스가 따라 읽는다).
    # 테스트에서만 서버 로컬 폴더 저장소를 허용한다.
    allow_local_store: bool = field(
        default_factory=lambda: os.getenv("AIWORKS_ALLOW_LOCAL_STORE", "").strip().lower() in {"1", "true", "yes", "on"})

    @property
    def enabled(self) -> bool:
        return bool(self.database_url)


def current_user_email(settings: AiWorksSettings) -> str:
    """현재 사용자. 지금은 개발용 사용자 ② 고정 — SSO 연동 시 요청의 인증 정보로 바꾼다."""
    return settings.user_email
