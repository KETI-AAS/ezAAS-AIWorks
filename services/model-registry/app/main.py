# GET /health · POST /model-registrations · POST /model-registrations/{id}/prepare. HTTP 만 안다.
# 본문(모델 묶음 zip)은 디스크로 흘려 해시를 센다. 오류는 RegistrationError 를 응답으로 바꾼다.
import hashlib
import logging
import os
import re
import tempfile
from contextlib import asynccontextmanager
from urllib.parse import unquote

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse

from . import db, de
from .errors import RegistrationError
from .hub import make_hub
from .register import BundleInfo, Deps, register_model
from .settings import Settings, load_settings
from .store import ObjectStore

log = logging.getLogger("model-registry")
_state: dict = {}
_CTRL = r"[\x00-\x1f\x7f]"
_CTRL_PATH = r"[\x00-\x1f\x7f/\\]"


def get_settings() -> Settings:
    if "settings" not in _state:
        _state["settings"] = load_settings()
    return _state["settings"]


def get_deps() -> Deps:
    if "deps" not in _state:
        s = get_settings()
        _state["deps"] = Deps(
            store=ObjectStore(s),
            hub=make_hub(s),
            register_rows=db.register_rows,
            prepare=lambda version_id, actor: de.prepare(s.de_url, version_id, actor),
            db_url=s.db_url,
            bucket=s.bucket,
            nameplate_semantic_ids=s.nameplate_semantic_ids,
            dataset_semantic_ids=s.dataset_semantic_ids,
        )
    return _state["deps"]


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


def _bad_request(message: str) -> RegistrationError:
    return RegistrationError(400, "registration.bad_request", message)


def _actor(request: Request) -> int:
    raw = request.headers.get("x-actor-user-id", "")
    if not raw.isdigit() or int(raw) <= 0:
        raise RegistrationError(400, "registration.bad_actor", "사용자 정보가 올바르지 않다")
    return int(raw)


def _text(request: Request, header: str, *, required: bool, default: str = "", pattern: str = _CTRL) -> str:
    value = re.sub(pattern, "", unquote(request.headers.get(header) or "")).strip()[:255]
    if not value and required:
        raise _bad_request(f"{header} 머리글이 필요하다")
    return value or default


def _read_headers(request: Request) -> dict:
    actor = _actor(request)
    hub_key = (request.headers.get("x-hub-instance-key") or "").strip()
    if not hub_key:
        raise _bad_request("X-Hub-Instance-Key 머리글이 필요하다")
    python_version = (request.headers.get("x-python-version") or "").strip() or None
    if python_version is not None and not re.fullmatch(r"3\.[0-9]+", python_version):
        raise _bad_request("X-Python-Version 은 3.<숫자> 꼴이어야 한다")
    return {
        "actor_id": actor,
        "hub_key": hub_key,
        "name": _text(request, "x-model-name", required=True),
        "task_type": _text(request, "x-task-type", required=True),
        "python_version": python_version,
        "file_name": _text(request, "x-file-name", required=False, default="model.zip", pattern=_CTRL_PATH),
    }


async def _stream_to_file(request: Request, fd: int, max_bytes: int) -> tuple[str, int]:
    h, total = hashlib.sha256(), 0
    with os.fdopen(fd, "wb") as f:
        async for chunk in request.stream():
            total += len(chunk)
            if total > max_bytes:
                raise RegistrationError(413, "registration.too_large", "모델 묶음이 너무 크다")
            h.update(chunk)
            f.write(chunk)
    if total == 0:
        raise RegistrationError(400, "registration.empty", "빈 파일이다")
    return h.hexdigest(), total


@app.post("/model-registrations")
async def post_model_registrations(request: Request):
    max_bytes = get_settings().max_bytes
    fields = _read_headers(request)
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > max_bytes:
        raise RegistrationError(413, "registration.too_large", "모델 묶음이 너무 크다")
    deps = get_deps()
    fd, tmp = tempfile.mkstemp(prefix="model-registry-")
    try:
        digest, size = await _stream_to_file(request, fd, max_bytes)
        bundle = BundleInfo(tmp, digest, size, fields.pop("file_name"))
        # boto3 · psycopg · httpx 는 막는 호출이다. 이벤트 루프 밖에서 돌린다.
        body = await run_in_threadpool(register_model, deps, bundle, **fields)
        return JSONResponse(body, status_code=201)
    finally:
        try:
            os.unlink(tmp)
        except OSError:
            pass


@app.post("/model-registrations/{version_id}/prepare")
async def post_prepare(version_id: str, request: Request):
    actor = _actor(request)
    if not version_id.isdigit() or int(version_id) <= 0:  # FastAPI 기본 422 대신 우리 오류 꼴로
        raise _bad_request("모델 판 번호는 양의 정수여야 한다")
    res = await run_in_threadpool(get_deps().prepare, int(version_id), actor)
    if res.ok:
        return JSONResponse(res.body, status_code=202)
    if res.status is None:
        raise RegistrationError(503, "registration.de_unreachable", "DE 에 닿지 못했다", retryable=True)
    fallback = {"error": {"code": "registration.de_rejected", "message": "DE 가 받지 않았다", "retryable": False}}
    return JSONResponse(res.body or fallback, status_code=res.status)
