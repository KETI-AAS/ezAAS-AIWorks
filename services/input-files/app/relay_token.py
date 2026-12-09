# 서버 사이 비밀(0279). 화면 서버가 서비스로 보내는 요청에만 붙는 머리글 X-Aiworks-Relay-Token 을 본다.
# 서비스는 X-Actor-User-Id 를 그대로 믿으므로, 화면 서버가 아닌 쪽이 서비스에 닿기만 해도 아무 행위자가 될 수 있다 — 이 검사가 그 길을 닫는다.
# 다른 서비스의 같은 파일과 글자까지 같다(input-files · model-registry) — 같이 고친다.
#
# - 기대값은 환경 변수 REGISTRY_RELAY_TOKEN. 비어 있으면 검사를 끈다(PC 시험 호환). 값은 사람만 넣는다 — 이 코드 · 로그 · 응답 어디에도 값을 적지 않는다.
# - 열린 길은 OPEN_PATHS 뿐(헬스체크). 나머지는 몸통을 읽기 전에 401 로 막는다.
# - 비교는 hmac.compare_digest(바이트). 같은 이름 머리글이 둘 이상이면 어느 쪽이 맞는지 알 수 없으므로 거절한다.
import hmac
import json
import logging
import os

from starlette.types import ASGIApp, Receive, Scope, Send

ENV_NAME = "REGISTRY_RELAY_TOKEN"
HEADER = b"x-aiworks-relay-token"
OPEN_PATHS = frozenset({"/health"})

_BODY = json.dumps(
    {"error": {"code": "relay.unauthorized", "message": "화면 서버가 아닌 곳에서 온 요청이다", "retryable": False}},
    ensure_ascii=False,
).encode("utf-8")

log = logging.getLogger("relay-token")


def expected_token() -> str:
    return os.environ.get(ENV_NAME, "").strip()


def log_state(logger: logging.Logger) -> None:
    """뜰 때 한 줄. 켜짐 · 꺼짐만 적고 값은 적지 않는다."""
    if expected_token():
        logger.info("relay token 켜짐: %s 가 없거나 다른 요청은 401(열린 길: %s)", ENV_NAME, ", ".join(sorted(OPEN_PATHS)))
    else:
        logger.warning("relay token 꺼짐: %s 가 비어 있어 화면 서버 확인을 하지 않는다(서버에서는 값을 넣어야 한다)", ENV_NAME)


def is_allowed(headers: list[tuple[bytes, bytes]], expected: str) -> bool:
    given = [v for k, v in headers if k.lower() == HEADER]
    if len(given) != 1:
        return False
    return hmac.compare_digest(given[0], expected.encode("utf-8"))


class RelayTokenMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        expected = expected_token()
        if not expected or scope.get("path") in OPEN_PATHS or is_allowed(scope["headers"], expected):
            await self.app(scope, receive, send)
            return
        # 몸통은 읽지 않는다. 값도 적지 않는다(길 · 메서드만).
        log.warning("relay_token_rejected method=%s path=%s", scope.get("method"), scope.get("path"))
        await send({
            "type": "http.response.start",
            "status": 401,
            "headers": [
                (b"content-type", b"application/json; charset=utf-8"),
                (b"content-length", str(len(_BODY)).encode("ascii")),
                (b"cache-control", b"no-store"),
                (b"connection", b"close"),
            ],
        })
        await send({"type": "http.response.body", "body": _BODY})
