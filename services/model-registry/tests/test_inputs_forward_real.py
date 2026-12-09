# 넘김(0268)을 진짜 입력 파일 서비스 코드에 붙여 본다 — services/input-files 를 그 자신의 .venv 로 띄운다(가짜 서버가 아님).
# 저장소 · DB 에 닿기 전에 답하는 길만 본다: 사용자 머리글 400 · 선언 길이 413(본문을 읽지 않고 답함) ·
# 흘리는 중 413(chunked, 상한을 넘는 순간 답함) · 꼴 거절 415(앞 4096 바이트로 정하고 남은 본문은 읽어 버림).
# 저장 성공(201 · 저장 객체 번호)은 S3 · PG 가 있어야 해서 여기서는 못 본다 — 3200 스택에서 v1 화면으로 본다.
# 표시 input_files: 기본 판에서 빠진다. 돌리려면 input-files 에서 uv sync 뒤
#   uv run pytest -m input_files tests/test_inputs_forward_real.py
# (다른 자리의 파이썬이면 REGISTRY_INPUT_FILES_PYTHON 에 그 경로).
import contextlib
import dataclasses
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx
import pytest

from app import main
from app.settings import load_settings
from tests.test_inputs_forward import Served

pytestmark = pytest.mark.input_files

INPUT_FILES = Path(__file__).resolve().parents[2] / "input-files"
MAX = 1_000_000


def _python() -> str:
    given = os.environ.get("REGISTRY_INPUT_FILES_PYTHON", "").strip()
    if given:
        return given
    sub = "Scripts/python.exe" if sys.platform == "win32" else "bin/python"
    found = INPUT_FILES / ".venv" / sub
    if not found.exists():
        pytest.fail(f"입력 파일 서비스 파이썬이 없다 — {INPUT_FILES} 에서 uv sync 하거나 REGISTRY_INPUT_FILES_PYTHON 을 준다", pytrace=False)
    return str(found)


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@contextlib.contextmanager
def running_stack(token: str = ""):
    """진짜 입력 파일 서비스 + 등록 서비스(넘김)를 띄운다. token 이 있으면 두 서비스 모두 그 서버 사이 비밀(0279)을 켠다."""
    port = _free_port()
    env = {
        **os.environ,
        # 저장소 · DB 에 닿지 않는 길만 보므로 값은 형식만 맞춘다(접속하지 않는다)
        "REGISTRY_S3_ACCESS_KEY": "unused", "REGISTRY_S3_SECRET_KEY": "unused",
        "REGISTRY_DB_URL": "postgresql://unused@127.0.0.1:1/unused",
        "REGISTRY_INPUT_MAX_BYTES": str(MAX), "REGISTRY_LOG_FORMAT": "text",
    }
    env.pop("REGISTRY_RELAY_TOKEN", None)
    if token:
        env["REGISTRY_RELAY_TOKEN"] = token
    proc = subprocess.Popen(
        [_python(), "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(port), "--log-level", "warning"],
        cwd=INPUT_FILES, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        url = f"http://127.0.0.1:{port}"
        deadline = time.monotonic() + 30
        while True:
            try:
                if httpx.get(f"{url}/health", timeout=1).json().get("service") == "input-files":
                    break
            except httpx.HTTPError:
                pass
            if proc.poll() is not None or time.monotonic() > deadline:
                pytest.fail("입력 파일 서비스가 뜨지 않았다", pytrace=False)
            time.sleep(0.2)
        with pytest.MonkeyPatch.context() as mp:
            mp.setenv("REGISTRY_S3_ACCESS_KEY", "a")
            mp.setenv("REGISTRY_S3_SECRET_KEY", "b")
            mp.setenv("REGISTRY_DB_URL", "postgresql://x")
            settings = dataclasses.replace(load_settings(), inputs_url=url, inputs_timeout_seconds=30.0)
        main._state.clear()
        main._state["settings"] = settings
        with pytest.MonkeyPatch.context() as mp:  # 등록 서비스(이 프로세스)가 보는 토큰 설정도 같게
            if token:
                mp.setenv("REGISTRY_RELAY_TOKEN", token)
            else:
                mp.delenv("REGISTRY_RELAY_TOKEN", raising=False)
            registry = Served(main.app)
            try:
                yield {"registry": registry.url, "inputs": url}
            finally:
                registry.stop()
                main._state.clear()
    finally:
        proc.terminate()
        proc.wait(10)


@pytest.fixture(scope="module")
def stack():
    with running_stack() as st:
        yield st


def _both(stack, content, headers):
    """같은 요청을 입력 파일 서비스에 바로, 그리고 등록 서비스 넘김으로 보내 둘의 답을 돌려준다."""
    direct = httpx.post(f"{stack['inputs']}/inference-inputs", content=content(), headers=headers, timeout=60)
    via = httpx.post(f"{stack['registry']}/inference-inputs", content=content(), headers=headers, timeout=60)
    return direct, via


def _same(direct: httpx.Response, via: httpx.Response, status: int, code: str):
    assert direct.status_code == status, direct.text  # 시험 전제: 진짜 서비스가 그 답을 낸다
    assert via.status_code == status
    assert via.content == direct.content
    assert via.json()["error"]["code"] == code
    assert via.headers.get("retry-after") == direct.headers.get("retry-after")


def test_사용자_머리글이_없으면_입력_파일_서비스의_400_그대로(stack):
    d, v = _both(stack, lambda: b"a,b\n1,2\n", {"X-File-Name": "a.csv"})
    _same(d, v, 400, "input.bad_actor")


def test_선언_길이가_상한을_넘으면_본문을_읽기_전_413_그대로(stack):
    data = b"a,b\n" + b"1,2\n" * (2 * MAX // 4)  # 약 2 MB
    d, v = _both(stack, lambda: data, {"X-Actor-User-Id": "42", "X-File-Name": "big.csv", "Content-Length": str(len(data))})
    _same(d, v, 413, "input.too_large")


def test_길이_없이_흘리다_상한을_넘는_순간의_413_그대로(stack):
    def chunks():
        yield b"a,b\n"
        for _ in range(64):
            yield b"1,2\n" * 16384  # 64 KiB 씩 4 MiB — 1 MB 상한을 넘는 순간 답이 온다
    d, v = _both(stack, chunks, {"X-Actor-User-Id": "42", "X-File-Name": "big.csv"})
    _same(d, v, 413, "input.too_large")


def test_꼴이_틀리면_남은_본문을_다_보낸_뒤_415_그대로(stack):
    data = os.urandom(900_000)  # csv 라 했지만 UTF-8 이 아니다 — 앞 4096 바이트로 거절이 정해지고 남은 본문은 버려진다
    d, v = _both(stack, lambda: data, {"X-Actor-User-Id": "42", "X-File-Name": "x.csv", "Content-Length": str(len(data))})
    _same(d, v, 415, "input.unsupported_type")
