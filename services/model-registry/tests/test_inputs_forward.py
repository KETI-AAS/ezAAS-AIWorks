# POST /inference-inputs 넘김(0268). 등록 서비스(main.app)와 버림용 「입력 파일 서비스」를 둘 다 실제 uvicorn 으로 띄워 소켓 너머로 본다.
# 버림용 서버는 받은 머리글 · 바이트 수 · sha256 · 조각 수를 적고, 모드에 따라 답한다. 진짜 입력 파일 서비스(검사 · 저장소 · 행)는 보지 못한다 —
# 그것은 3200 스택에서 v1 화면으로 본다. 본문 앞 413(본문을 읽지 않고 답함)은 진짜 서비스의 그 길과 같은 꼴로 흉내 낸다.
import asyncio
import dataclasses
import hashlib
import json
import socket
import threading
import time
import uuid

import httpx
import pytest
import uvicorn

from app import main
from app.settings import MissingSetting, load_settings

CHUNK = 64 * 1024


class Recorder:
    """버림용 입력 파일 서비스. 원시 ASGI 라 받은 본문 조각을 그대로 센다."""

    def __init__(self):
        self.reset("ok")

    def reset(self, mode: str, **kw):
        self.mode, self.kw = mode, kw
        self.headers: dict[bytes, bytes] = {}
        self.size = 0
        self.chunks = 0
        self.sha = ""
        self.first_chunk = threading.Event()

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return
        self.headers = {k.lower(): v for k, v in scope["headers"]}
        if self.mode == "early413":
            # 진짜 입력 파일 서비스와 같다: content-length 가 상한을 넘으면 본문을 읽지 않고 413
            await self._json(send, 413, {"error": {"code": "input.too_large", "message": "파일이 너무 크다", "retryable": False}})
            return
        h = hashlib.sha256()
        while True:
            msg = await receive()
            body = msg.get("body", b"")
            if body:
                self.chunks += 1
                self.size += len(body)
                h.update(body)
                self.first_chunk.set()
            if not msg.get("more_body"):
                break
        self.sha = h.hexdigest()
        if self.mode == "sleep":
            await asyncio.sleep(self.kw["seconds"])
        status = self.kw.get("status", 201)
        body = self.kw.get("body", {"storage_object_id": 77, "content_hash": self.sha, "size_bytes": self.size, "reused": False})
        await self._json(send, status, body, self.kw.get("extra", []))

    @staticmethod
    async def _json(send, status, body, extra=()):
        raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
        headers = [(b"content-type", b"application/json; charset=utf-8"), (b"content-length", str(len(raw)).encode()), *extra]
        await send({"type": "http.response.start", "status": status, "headers": headers})
        await send({"type": "http.response.body", "body": raw})


class Served:
    def __init__(self, app):
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.bind(("127.0.0.1", 0))
        self.port = sock.getsockname()[1]
        self.url = f"http://127.0.0.1:{self.port}"
        self.server = uvicorn.Server(uvicorn.Config(app, log_level="warning", lifespan="off"))
        self.thread = threading.Thread(target=self.server.run, kwargs={"sockets": [sock]}, daemon=True)
        self.thread.start()
        deadline = time.monotonic() + 10
        while not self.server.started:
            if time.monotonic() > deadline:
                raise RuntimeError("시험 서버가 뜨지 않았다")
            time.sleep(0.02)

    def stop(self):
        self.server.should_exit = True
        self.thread.join(5)


@pytest.fixture(scope="module")
def stack():
    with pytest.MonkeyPatch.context() as mp:
        mp.setenv("REGISTRY_S3_ACCESS_KEY", "a")
        mp.setenv("REGISTRY_S3_SECRET_KEY", "b")
        mp.setenv("REGISTRY_DB_URL", "postgresql://x")
        mp.delenv("REGISTRY_INPUTS_URL", raising=False)
        mp.delenv("REGISTRY_INPUTS_TIMEOUT_SECONDS", raising=False)
        base = load_settings()
    rec = Recorder()
    upstream = Served(rec)
    main._state.clear()
    registry = Served(main.app)
    try:
        yield {"rec": rec, "base": base, "upstream": upstream, "registry": registry}
    finally:
        registry.stop()
        upstream.stop()
        main._state.clear()


def _point(stack, url: str | None = None, timeout: float = 10.0):
    main._state["settings"] = dataclasses.replace(
        stack["base"], inputs_url=url or stack["upstream"].url, inputs_timeout_seconds=timeout)


def _post(stack, content, headers, timeout=30.0) -> httpx.Response:
    return httpx.post(f"{stack['registry'].url}/inference-inputs", content=content, headers=headers, timeout=timeout)


def test_본문을_조각으로_흘리고_머리글_본문이_그대로_닿는다(stack):
    rec = stack["rec"]
    rec.reset("ok")
    _point(stack)
    data = bytes(range(256)) * (4 * 1024 * 1024 // 256)  # 4 MiB
    request_id = str(uuid.uuid4())

    def body():
        yield data[:CHUNK]
        # 첫 조각이 입력 파일 서비스에 닿아야 나머지를 보낸다 — 등록 서비스가 본문을 다 모은 뒤 넘기면 여기서 멈춘다
        if not rec.first_chunk.wait(10):
            raise AssertionError("첫 조각이 넘어가지 않았다 — 본문을 모으고 있다")
        for i in range(CHUNK, len(data), CHUNK):
            yield data[i:i + CHUNK]

    headers = {
        "Content-Type": "text/csv",
        "Content-Length": str(len(data)),
        "X-File-Name": "%EA%B0%80%EB%82%98.csv",  # v1 은 encodeURIComponent 로 보낸다
        "X-Actor-User-Id": "42",
        "X-Request-ID": request_id,
        "X-Other": "넘기지 않음".encode(),
    }
    r = _post(stack, body(), headers)

    assert r.status_code == 201
    assert r.json() == {"storage_object_id": 77, "content_hash": hashlib.sha256(data).hexdigest(),
                        "size_bytes": len(data), "reused": False}
    assert (rec.size, rec.sha) == (len(data), hashlib.sha256(data).hexdigest())
    assert rec.chunks > 1
    got = rec.headers
    assert got[b"content-type"] == b"text/csv"
    assert got[b"content-length"] == str(len(data)).encode()
    assert b"transfer-encoding" not in got  # 길이를 받았으면 길이 고정 본문으로 넘긴다(입력 파일 서비스가 그 머리글로 상한을 먼저 본다)
    assert got[b"x-file-name"] == b"%EA%B0%80%EB%82%98.csv"
    assert got[b"x-actor-user-id"] == b"42"
    assert got[b"x-request-id"] == request_id.encode()
    assert b"x-other" not in got
    assert r.headers["x-request-id"] == request_id


def test_비ASCII_파일_이름_바이트도_그대로_넘긴다(stack):
    rec = stack["rec"]
    rec.reset("ok")
    _point(stack)
    raw_name = "가 나.csv".encode()
    r = _post(stack, b"a,b\n1,2\n", [(b"X-File-Name", raw_name), (b"X-Actor-User-Id", b"7")])
    assert r.status_code == 201
    assert rec.headers[b"x-file-name"] == raw_name
    assert rec.headers[b"x-actor-user-id"] == b"7"


@pytest.mark.parametrize("status,body,extra", [
    (415, {"error": {"code": "input.unsupported_type", "message": "받지 않는 파일 형식이다", "retryable": False}}, []),
    (400, {"error": {"code": "input.bad_actor", "message": "사용자 정보가 올바르지 않다", "retryable": False}}, []),
    (503, {"error": {"code": "input.store_unavailable", "message": "객체 저장소에 닿지 못했다", "retryable": True}},
     [(b"retry-after", b"5")]),
])
def test_입력_파일_서비스의_응답_코드_몸_머리글을_그대로_돌려준다(stack, status, body, extra):
    rec = stack["rec"]
    rec.reset("ok", status=status, body=body, extra=extra)
    _point(stack)
    r = _post(stack, b"x" * 1000, {"X-Actor-User-Id": "42", "X-File-Name": "a.csv"})
    assert r.status_code == status
    assert r.content == json.dumps(body, ensure_ascii=False).encode("utf-8")
    assert r.headers["content-type"] == "application/json; charset=utf-8"
    expected_retry = dict(extra)[b"retry-after"].decode() if extra else None
    assert r.headers.get("retry-after") == expected_retry


def test_본문을_읽기_전에_413_으로_답해도_413_이_그대로_돌아온다(stack):
    rec = stack["rec"]
    rec.reset("early413")
    _point(stack)
    data = b"\0" * (16 * 1024 * 1024)  # 소켓 버퍼보다 훨씬 크다 — 보내는 도중에 상대가 답하고 끊는다
    r = _post(stack, data, {"X-Actor-User-Id": "42", "X-File-Name": "big.csv", "Content-Length": str(len(data))})
    assert r.status_code == 413
    assert r.json()["error"]["code"] == "input.too_large"


def test_입력_파일_서비스가_꺼져_있으면_502(stack):
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.bind(("127.0.0.1", 0))
    closed = sock.getsockname()[1]
    sock.close()  # 아무도 듣지 않는 포트
    _point(stack, url=f"http://127.0.0.1:{closed}")
    r = _post(stack, b"a,b\n", {"X-Actor-User-Id": "42", "X-File-Name": "a.csv"})
    assert r.status_code == 502
    assert r.json()["error"]["code"] == "input.service_unreachable"
    assert r.json()["error"]["retryable"] is True
    assert r.headers["retry-after"] == "5"
    assert "닿지 못했습니다" in r.json()["error"]["message"]  # v1 은 503 이 아닌 오류에서 이 글을 그대로 낸다


def test_입력_파일_서비스가_늦으면_504(stack):
    rec = stack["rec"]
    rec.reset("sleep", seconds=2.0)
    _point(stack, timeout=0.5)
    r = _post(stack, b"a,b\n", {"X-Actor-User-Id": "42", "X-File-Name": "a.csv"})
    assert r.status_code == 504
    assert r.json()["error"]["code"] == "input.service_timeout"
    assert r.headers["retry-after"] == "5"


def test_넘길_주소는_설정값이고_비면_8101(monkeypatch):
    monkeypatch.setenv("REGISTRY_S3_ACCESS_KEY", "a")
    monkeypatch.setenv("REGISTRY_S3_SECRET_KEY", "b")
    monkeypatch.setenv("REGISTRY_DB_URL", "postgresql://x")
    monkeypatch.delenv("REGISTRY_INPUTS_URL", raising=False)
    monkeypatch.delenv("REGISTRY_INPUTS_TIMEOUT_SECONDS", raising=False)
    s = load_settings()
    assert (s.inputs_url, s.inputs_timeout_seconds) == ("http://127.0.0.1:8101", 120.0)
    monkeypatch.setenv("REGISTRY_INPUTS_URL", "http://inputs.local:9101/")
    monkeypatch.setenv("REGISTRY_INPUTS_TIMEOUT_SECONDS", "30")
    s = load_settings()
    assert (s.inputs_url, s.inputs_timeout_seconds) == ("http://inputs.local:9101", 30.0)
    for name, bad in (("REGISTRY_INPUTS_URL", "inputs.local:9101"), ("REGISTRY_INPUTS_TIMEOUT_SECONDS", "0")):
        monkeypatch.setenv("REGISTRY_INPUTS_URL", "http://ok:1")
        monkeypatch.setenv("REGISTRY_INPUTS_TIMEOUT_SECONDS", "30")
        monkeypatch.setenv(name, bad)
        with pytest.raises(MissingSetting) as ei:
            load_settings()
        assert name in str(ei.value)


# 0282: 0279(서버 사이 비밀)와 0268(넘김)이 한 가지로 합쳐지며 드러난 홉. 입력 파일 서비스도 같은 REGISTRY_RELAY_TOKEN 을 요구하므로,
# 등록 서비스가 넘길 때 같은 값을 붙이지 않으면 서버에서 v1 화면의 입력 파일 올리기가 401 로 끊긴다.
TOKEN = "test-relay-secret-0282"


def test_토큰이_켜져_있으면_넘기는_요청에_같은_토큰이_붙는다(stack, monkeypatch):
    rec = stack["rec"]
    rec.reset("ok")
    _point(stack)
    monkeypatch.setenv("REGISTRY_RELAY_TOKEN", TOKEN)
    r = _post(stack, b"a,b\n1,2\n", {"Content-Type": "text/csv", "X-Actor-User-Id": "42",
                                      "X-Aiworks-Relay-Token": TOKEN.encode()})
    assert r.status_code == 201
    assert rec.headers[b"x-aiworks-relay-token"] == TOKEN.encode()
    assert TOKEN not in r.text and "x-aiworks-relay-token" not in {k.lower() for k in r.headers}  # 값을 되돌려주지 않는다


def test_토큰이_켜져_있고_들어온_요청에_토큰이_없으면_넘기지_않고_401(stack, monkeypatch):
    rec = stack["rec"]
    rec.reset("ok")
    _point(stack)
    monkeypatch.setenv("REGISTRY_RELAY_TOKEN", TOKEN)
    # 몸통을 읽기 전에 401 + connection: close 로 답하므로(0279) 본문 없는 요청으로 본다 — 본문을 보내는 중에 끊기는 것은 이 시험의 관심이 아니다
    r = _post(stack, b"", {"Content-Type": "text/csv", "X-Actor-User-Id": "42"})
    assert r.status_code == 401
    assert rec.headers == {} and rec.size == 0  # 입력 파일 서비스까지 닿지 않았다


def test_토큰이_꺼져_있으면_토큰_머리글을_만들어_붙이지_않는다(stack, monkeypatch):
    rec = stack["rec"]
    rec.reset("ok")
    _point(stack)
    monkeypatch.delenv("REGISTRY_RELAY_TOKEN", raising=False)
    r = _post(stack, b"a,b\n1,2\n", {"Content-Type": "text/csv", "X-Actor-User-Id": "42", "X-Aiworks-Relay-Token": "anything"})
    assert r.status_code == 201
    assert b"x-aiworks-relay-token" not in rec.headers  # 받은 값을 그대로 옮기지도 않는다(우리 값만 붙인다)
