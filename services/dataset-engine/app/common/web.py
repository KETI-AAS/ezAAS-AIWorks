"""FastAPI 공통 헬퍼: 서비스 예외 → HTTP 응답 변환, app.state 기반 서비스 주입.

새 라우터는 엔드포인트만 작성하면 된다.

    @router.get("/items/{item_id}")
    def get_item(item_id: str, svc: ItemService = Depends(get_item_service)):
        return svc.get(item_id)          # NotFound → 404 는 여기서 처리하지 않아도 된다
"""
from __future__ import annotations

from typing import Any, Callable

from fastapi import FastAPI, HTTPException, Request
from fastapi.exception_handlers import http_exception_handler

from .errors import DecisionError, NotFound, NotReady, SourceAccessError, UploadError


# ---------------------------------------------------------------------------- 예외 → HTTP
def _to_http(exc: Exception) -> HTTPException:
    if isinstance(exc, NotFound):
        return HTTPException(404, f"not found: {exc.args[0] if exc.args else ''}")
    if isinstance(exc, NotReady):
        return HTTPException(409, {"message": str(exc), "blocking_issues": exc.issues})
    if isinstance(exc, DecisionError):
        return HTTPException(409, {"message": str(exc)})
    # SourceAccessError · UploadError · 그 밖의 ValueError = 잘못된 입력
    return HTTPException(422, {"message": str(exc)})


# 등록 순서와 무관하게 Starlette 는 예외 클래스의 MRO 상 가장 가까운 핸들러를 고른다
HANDLED_ERRORS: tuple[type[Exception], ...] = (NotFound, NotReady, DecisionError, SourceAccessError, UploadError, ValueError)


def register_error_handlers(app: FastAPI) -> None:
    async def handle(request: Request, exc: Exception):
        return await http_exception_handler(request, _to_http(exc))

    for exc_type in HANDLED_ERRORS:
        app.add_exception_handler(exc_type, handle)


# ---------------------------------------------------------------------------- 서비스 주입
def state_dependency(name: str) -> Callable[[Request], Any]:
    """app.state.<name> 을 꺼내는 Depends 함수를 만든다."""

    def dependency(request: Request) -> Any:
        svc = getattr(request.app.state, name, None)
        if svc is None:
            raise HTTPException(500, f"{name} service not initialized")
        return svc

    dependency.__name__ = f"get_{name}"
    return dependency
