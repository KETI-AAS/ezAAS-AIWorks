# POST /inference-inputs 넘김(registry 0268). v1 화면은 등록 서비스 주소 하나로 입력 파일까지 부른다 — 받은 본문 · 머리글을
# 입력 파일 서비스로 그대로 흘리고, 그 응답 코드 · 몸을 그대로 돌려준다. 저장 객체 주인은 입력 파일 서비스다(여기서는 행 · 저장소를 만지지 않는다).
# 본문은 조각 단위로 흘린다 — 메모리에 다 모으지도, 디스크에 쓰지도 않는다. 입력 파일 서비스의 답(작은 JSON)만 다 읽는다.
import logging

import httpx
from starlette.requests import ClientDisconnect, Request
from starlette.responses import JSONResponse, Response

from .logsetup import current_request_id
from .relay_token import HEADER as RELAY_TOKEN_HEADER, expected_token

log = logging.getLogger("model-registry")

# v1 중계(frontend app/api/inference-inputs/route.ts)가 보내는 머리글 그대로. 요청 ID 는 미들웨어가 받아들인 값으로만 붙인다.
FORWARD_HEADERS = ("content-type", "content-length", "x-file-name", "x-actor-user-id")
RETURN_HEADERS = ("content-type", "retry-after")
CONNECT_TIMEOUT = 5.0  # 이 PC · 같은 서버 안의 서비스다. 닿기만 하는 데 이보다 오래면 꺼진 것으로 본다


def _error(status: int, code: str, message: str) -> JSONResponse:
    # v1 file-upload.ts 는 503 이 아닌 오류에서 error.message 를 그대로 화면에 낸다 — 사람이 읽는 말로 쓴다
    return JSONResponse(
        {"error": {"code": code, "message": message, "retryable": True}},
        status_code=status,
        headers={"Retry-After": "5"},
    )


def _headers(request: Request) -> list[tuple[bytes, bytes]]:
    # Starlette 는 머리글 바이트를 latin-1 로 풀어 준다 — 같은 것으로 되감아 받은 바이트를 그대로 넘긴다(비ASCII 파일 이름도 깨지지 않게).
    out = [
        (name.encode("ascii"), value.encode("latin-1"))
        for name in FORWARD_HEADERS
        if (value := request.headers.get(name)) is not None
    ]
    # 0282: 입력 파일 서비스도 같은 서버 사이 비밀(0279)을 본다. 이 요청은 우리 미들웨어가 이미 확인했으므로 받은 머리글을 옮기지 않고
    # 우리 설정값을 붙인다 — 꺼져 있으면(값이 비면) 붙이지 않는다. 값은 로그 · 응답에 쓰지 않는다.
    token = expected_token()
    if token:
        out.append((RELAY_TOKEN_HEADER, token.encode("utf-8")))
    request_id = current_request_id()
    if request_id != "-":
        out.append((b"x-request-id", request_id.encode("ascii")))
    return out


async def forward(
    request: Request, base_url: str, timeout: float, transport: httpx.AsyncBaseTransport | None = None
) -> Response:
    """본문을 base_url/inference-inputs 로 흘리고 답을 그대로 돌려준다. 꺼짐 · 연결 실패는 502, 시간 넘김은 504."""
    url = f"{base_url}/inference-inputs"
    limits = httpx.Timeout(timeout, connect=min(CONNECT_TIMEOUT, timeout))
    try:
        # content-length 를 넘기면 httpx 는 길이 고정 본문으로 보낸다(없으면 chunked). 입력 파일 서비스는 그 머리글로 크기 상한을 먼저 본다.
        async with httpx.AsyncClient(timeout=limits, transport=transport) as client:
            r = await client.post(url, content=request.stream(), headers=_headers(request))
    except ClientDisconnect:
        log.info("입력 파일 넘김 중 보낸 쪽이 끊었다")
        return _error(400, "input.client_disconnected", "파일을 다 받기 전에 연결이 끊겼습니다. 다시 시도해 주세요.")
    except httpx.ConnectTimeout as e:  # 닿지 못했다 — 꺼진 것과 같게 본다
        log.warning("입력 파일 서비스에 닿지 못했다: %s", type(e).__name__)
        return _error(502, "input.service_unreachable", "파일 저장 서비스에 닿지 못했습니다. 잠시 뒤 다시 시도해 주세요.")
    except httpx.TimeoutException as e:  # 보내기 · 답 기다리기 시간 넘김
        log.warning("입력 파일 서비스가 제때 답하지 않았다: %s", type(e).__name__)
        return _error(504, "input.service_timeout", "파일 저장 서비스가 제때 답하지 않았습니다. 잠시 뒤 다시 시도해 주세요.")
    except httpx.HTTPError as e:  # 연결 거절 · 중간 끊김 · 길이 어긋남 등
        log.warning("입력 파일 서비스에 닿지 못했다: %s", type(e).__name__)
        return _error(502, "input.service_unreachable", "파일 저장 서비스에 닿지 못했습니다. 잠시 뒤 다시 시도해 주세요.")
    out = {name: v for name in RETURN_HEADERS if (v := r.headers.get(name)) is not None}
    return Response(content=r.content, status_code=r.status_code, headers=out)
