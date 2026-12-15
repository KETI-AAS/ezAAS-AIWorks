"""AI Works 테이블(공통 DB `aiworks` 스키마) 기록.

AIWORKS_DATABASE_URL 이 설정되면 매핑 흐름의 각 단계를 공통 DB 에 함께 저장한다.
설정이 없으면 기존 로컬 파일 저장만 한다 (테스트·단독 실행).
"""
from .config import AiWorksSettings
from .recorder import AiWorksError, AiWorksRecorder
from .repository import AiWorksRepository, make_repository

__all__ = ["AiWorksSettings", "AiWorksError", "AiWorksRecorder", "AiWorksRepository", "make_repository"]
