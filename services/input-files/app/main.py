# GET /health · POST /inference-inputs. 본문은 파일 그대로, 디스크로 흘려 해시를 센다. 꼴은 앞 4096 바이트로 가린다.
import hashlib
import logging
import os
import re
import tempfile
from contextlib import asynccontextmanager
from urllib.parse import unquote

import psycopg
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse

from . import db
from .kinds import HEAD_BYTES, detect, ext_of, name_matches
from .logsetup import setup_logging
from .relay_token import RelayTokenMiddleware, log_state
from .request_id import RequestIdApp
from .settings import Settings, load_settings
from .store import ObjectStore

log = logging.getLogger("input-files")
_state: dict = {}


def get_settings() -> Settings:
    if "settings" not in _state:
        _state["settings"] = load_settings()
    return _state["settings"]


def get_store() -> ObjectStore:
    if "store" not in _state:
        _state["store"] = ObjectStore(get_settings())
    return _state["store"]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    get_settings()  # 필수 값이 없으면 변수 이름과 함께 여기서 멈춘다.
    log_state(log)  # 화면 서버 확인(0279) 켜짐 · 꺼짐 한 줄
    yield


setup_logging("input-files")  # uvicorn 은 앱을 import 하기 전에 자기 설정을 걸므로 이 설정이 나중이다
app = RequestIdApp(title="input-files", lifespan=lifespan)
app.add_middleware(RelayTokenMiddleware)  # 0279: 화면 서버 말고 닿은 요청은 몸통을 읽기 전에 401(열린 길은 /health 뿐)


def err(status: int, code: str, message: str, retryable: bool = False) -> JSONResponse:
    headers = {"Retry-After": "5"} if retryable else {}
    return JSONResponse(
        {"error": {"code": code, "message": message, "retryable": retryable}},
        status_code=status,
        headers=headers,
    )


def clean_name(raw: str | None) -> str:
    name = unquote(raw or "")
    name = re.sub(r"[\x00-\x1f\x7f/\\]", "", name).strip()
    return name[:255] or "upload"


def _unsupported() -> JSONResponse:
    return err(415, "input.unsupported_type", "받지 않는 파일 형식이다(이미지 · 소리 · CSV 만, CSV 는 UTF-8 이어야 한다)")


@app.get("/health")
def health():
    return {"status": "ok", "service": "input-files"}


@app.post("/inference-inputs")
async def post_inference_inputs(request: Request):
    s = get_settings()
    actor_raw = request.headers.get("x-actor-user-id", "")
    if not actor_raw.isdigit() or int(actor_raw) <= 0:
        return err(400, "input.bad_actor", "사용자 정보가 올바르지 않다")
    actor = int(actor_raw)
    # 보낸 쪽 content-type 은 읽지 않는다. 저장하는 값은 내용에서 알아낸 꼴의 값이다.
    name = clean_name(request.headers.get("x-file-name"))
    ext = ext_of(name)

    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > s.max_bytes:
        return err(413, "input.too_large", "파일이 너무 크다")

    fd, tmp = tempfile.mkstemp(prefix="input-files-")
    try:
        h = hashlib.sha256()
        total = 0
        head = bytearray()
        kind = None
        decided = False
        rejected = False
        with os.fdopen(fd, "wb") as f:
            async for chunk in request.stream():
                total += len(chunk)
                if total > s.max_bytes:
                    return err(413, "input.too_large", "파일이 너무 크다")
                if rejected:
                    continue  # 거절이 정해졌다. 남은 본문은 쓰지도 해시를 세지도 않고 읽어 버린다(상한까지)
                if not decided:
                    head += chunk[: HEAD_BYTES - len(head)]
                    if len(head) >= HEAD_BYTES:
                        decided = True
                        kind = detect(bytes(head), ext, complete=False)
                        if kind is None or not name_matches(kind, ext):
                            # 일찍 답하면 브라우저 → 중계가 아직 본문을 보내는 중이라 연결이 끊겨 415 가 닿지 않는다(리뷰 실측).
                            rejected = True
                            continue
                h.update(chunk)
                f.write(chunk)
        if total == 0:
            return err(400, "input.empty", "빈 파일이다")
        if rejected:
            return _unsupported()
        if not decided:  # 본문이 앞 4096 바이트 안에서 끝났다
            kind = detect(bytes(head), ext, complete=True)
            if kind is None or not name_matches(kind, ext):
                return _unsupported()
        ctype = kind.mime

        digest = h.hexdigest()
        key = f"sha256/{digest}"
        store = get_store()

        # boto3 · psycopg 는 막는 호출이다. 이벤트 루프에서 돌리면 올리는 동안 다른 요청과 /health 가 멈춘다.
        def put_if_missing() -> None:
            if not store.exists(key):
                store.upload(tmp, key, ctype)

        try:
            await run_in_threadpool(put_if_missing)
        except (ClientError, BotoCoreError, OSError) as e:
            log.warning("저장소 오류: %s", type(e).__name__)
            return err(503, "input.store_unavailable", "객체 저장소에 닿지 못했다", True)
        try:
            sid, reused = await run_in_threadpool(
                db.upsert_input_object,
                s.db_url, bucket=s.bucket, key=key, content_hash=digest, size_bytes=total,
                file_name=name, content_type=ctype, actor_id=actor,
            )
        except psycopg.OperationalError as e:
            log.warning("DB 연결 오류: %s", type(e).__name__)
            return err(503, "input.db_unavailable", "데이터베이스에 닿지 못했다", True)
        except psycopg.Error as e:
            # 칸 · 제약 오류는 다시 보내도 같다. 재시도하라고 하지 않는다.
            log.error("DB 오류: %s", type(e).__name__)
            return err(500, "input.db_error", "저장 기록을 남기지 못했다")
        return JSONResponse(
            {"storage_object_id": sid, "content_hash": digest, "size_bytes": total, "reused": reused},
            status_code=201,
        )
    finally:
        try:
            os.unlink(tmp)
        except OSError:
            pass
