# 요청 ID. 다른 서비스의 같은 파일과 같이 고친다(글자까지 같다) · 규칙의 정본은 엔진 ops/httpapi/request_id.py.
# X-Request-ID(없으면 옛 X-Trace-Id)가 UUID(하이픈 36자, 다시 쓴 꼴이 같음)면 소문자로 받고, 아니면 새 uuid4.
# 정한 값은 응답 머리글 X-Request-ID 로 돌려주고, 그 요청 처리 전체의 로그 줄 trace_id 가 된다.
import uuid

from fastapi import FastAPI
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .logsetup import request_id_var

HEADER = b"x-request-id"
LEGACY_HEADER = b"x-trace-id"


def parse_request_id(value: str | None) -> str | None:
    if value is None or len(value) != 36:
        return None
    try:
        canonical = str(uuid.UUID(value))
    except ValueError:
        return None
    return canonical if canonical == value.lower() else None  # `_` · 전각 숫자 · 중괄호 꼴은 받지 않는다


def pick_request_id(headers: list[tuple[bytes, bytes]]) -> str:
    for name in (HEADER, LEGACY_HEADER):
        for key, value in headers:
            if key == name:
                accepted = parse_request_id(value.decode("latin-1"))
                if accepted is not None:
                    return accepted
                break
    return str(uuid.uuid4())


class RequestIdMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request_id = pick_request_id(scope["headers"])

        async def send_with_id(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = [(k, v) for k, v in message.get("headers", []) if k.lower() != HEADER]
                message = {**message, "headers": [*headers, (HEADER, request_id.encode("ascii"))]}
            await send(message)

        token = request_id_var.set(request_id)
        try:
            await self.app(scope, receive, send_with_id)
        finally:
            request_id_var.reset(token)


class RequestIdApp(FastAPI):
    """미들웨어를 가장 바깥에 둔다. add_middleware 로 달면 처리 못 한 예외의 500(ServerErrorMiddleware)보다 안쪽이라 그 응답에 머리글이 없다."""

    def build_middleware_stack(self) -> ASGIApp:
        return RequestIdMiddleware(super().build_middleware_stack())
