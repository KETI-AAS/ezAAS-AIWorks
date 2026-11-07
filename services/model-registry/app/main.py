# GET /health. 등록 경로는 아직 없다(뼈대). 오류는 RegistrationError 를 응답으로 바꾼다.
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from .errors import RegistrationError
from .settings import Settings, load_settings

log = logging.getLogger("model-registry")
_state: dict = {}


def get_settings() -> Settings:
    if "settings" not in _state:
        _state["settings"] = load_settings()
    return _state["settings"]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    get_settings()  # 필수 값이 없으면 변수 이름과 함께 여기서 멈춘다.
    yield


app = FastAPI(title="model-registry", lifespan=lifespan)


@app.exception_handler(RegistrationError)
async def registration_error_handler(_request: Request, e: RegistrationError) -> JSONResponse:
    headers = {"Retry-After": "5"} if e.retryable else {}
    return JSONResponse(
        {"error": {"code": e.code, "message": e.message, "retryable": e.retryable}},
        status_code=e.status,
        headers=headers,
    )


@app.get("/health")
def health():
    return {"status": "ok", "service": "model-registry"}
