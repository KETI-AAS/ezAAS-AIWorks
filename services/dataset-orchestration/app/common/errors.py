"""서비스 공통 예외.

서비스·커넥터 계층은 이 예외만 던지고 HTTP 를 알지 않는다.
HTTP 상태 코드 변환은 app.common.web.register_error_handlers 가 한 곳에서 맡는다.
"""
from __future__ import annotations


class NotFound(KeyError):
    """대상이 없음 (404)."""


class NotReady(ValueError):
    """확정/생성 조건 미충족 (409). issues: 막고 있는 항목 목록."""

    def __init__(self, message: str, issues: list[str] | None = None):
        super().__init__(message)
        self.issues = issues or []


class DecisionError(ValueError):
    """사용자 결정이 정책상 허용되지 않음 (409)."""


class SourceAccessError(ValueError):
    """원천 위치에 접근할 수 없음 — 경로·권한·파일 없음 (422)."""


class UploadError(ValueError):
    """업로드 파일을 처리할 수 없음 (422)."""
