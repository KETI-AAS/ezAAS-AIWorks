# DeployEngine 부르기(띄우기 준비 · 판 상태 · 학습 계약 읽기 · 학습 산출 받기 · 학습 = 판 잇기).
# 엔진 부르기의 httpx 는 이 파일에서만 import 한다(Hub 는 hub.py). HTTP · 네트워크 오류는 던지지 않고 결과로 바꾼다.
import hashlib
import logging
import re
import time
from dataclasses import dataclass

import httpx

from .logsetup import current_request_id

log = logging.getLogger("registry-engine")


def _headers(actor_id: int | None = None) -> dict[str, str]:
    """엔진 부름마다 붙는 머리글: 행위자(있으면) · 지금 요청의 X-Request-ID(없으면 붙이지 않는다)."""
    headers = {} if actor_id is None else {"X-Actor-User-Id": str(actor_id)}
    request_id = current_request_id()
    if request_id != "-":
        headers["X-Request-ID"] = request_id
    return headers


@dataclass(frozen=True)
class PrepareResult:
    ok: bool  # DeployEngine 이 202 로 받았다
    status: int | None  # DeployEngine 이 답한 상태. 연결하지 못했으면 None
    body: dict | None  # DeployEngine 의 JSON 본문(객체일 때만)
    error_code: str | None  # None | registration.deploy_engine_unreachable | registration.deploy_engine_rejected


def prepare(base_url: str, version_id: int, actor_id: int) -> PrepareResult:
    """DeployEngine 에 모델 판의 띄우기 준비를 요청한다. 실패해도 던지지 않는다."""
    url = f"{base_url.rstrip('/')}/model-versions/{version_id}/prepare"
    try:
        with httpx.Client(timeout=10) as client:
            r = client.post(url, headers=_headers(actor_id))
    except httpx.HTTPError as e:  # 연결 · 시간 초과 · 전송 오류
        log.warning("DeployEngine 에 연결하지 못했다: %s", type(e).__name__)
        return PrepareResult(False, None, None, "registration.deploy_engine_unreachable")
    try:
        parsed = r.json()
    except ValueError:
        parsed = None
    body = parsed if isinstance(parsed, dict) else None
    if r.status_code == 202 and body is not None:
        return PrepareResult(True, 202, body, None)
    log.warning("DeployEngine 이 준비를 받지 않았다: status=%s", r.status_code)
    return PrepareResult(False, r.status_code, body, "registration.deploy_engine_rejected")


@dataclass(frozen=True)
class EngineFailure:
    status: int | None  # 엔진이 답한 상태. 연결하지 못했으면(연결 · 시간 초과 · 전송 오류) None
    code: str | None  # 엔진 오류 몸통의 error.code
    reason: str | None  # training.not_registrable 의 까닭 낱말(message 끝 괄호 reason=<낱말>)


@dataclass(frozen=True)
class ArtifactResult:
    ok: bool  # 200 으로 받아 dest_path 에 다 썼다
    failure: EngineFailure | None = None
    too_large: bool = False  # 상한을 넘어 받기를 멈췄다(ok 아님, failure 없음)
    sha256: str = ""  # 받은 바이트의 해시
    size: int = 0
    claimed_sha256: str | None = None  # 엔진 머리글 X-Content-SHA256(소문자). 없으면 None
    verdict: str | None = None  # 엔진 머리글 X-Train-Validation-Verdict
    produced_version_id: int | None = None  # 엔진 머리글 X-Produced-Model-Version-Id 가 숫자일 때


@dataclass(frozen=True)
class LinkResult:
    ok: bool  # 엔진이 200 으로 답했다(linked 참 · 거짓 모두)
    failure: EngineFailure | None = None


_REASON = re.compile(r"reason=([a-z_]{1,40})\)")


def _failure(r: httpx.Response) -> EngineFailure:
    """엔진 오류 응답({"error":{"code","message"}})에서 낱말만 읽는다. 몸통을 그대로 돌려주지 않는다."""
    try:
        parsed = r.json()
    except ValueError:
        parsed = None
    err = parsed.get("error") if isinstance(parsed, dict) else None
    code = err.get("code") if isinstance(err, dict) and isinstance(err.get("code"), str) else None
    message = err.get("message") if isinstance(err, dict) and isinstance(err.get("message"), str) else ""
    found = _REASON.search(message)
    return EngineFailure(r.status_code, code, found.group(1) if found else None)


def _unreachable(e: Exception) -> EngineFailure:
    log.warning("엔진에 연결하지 못했다: %s", type(e).__name__)
    return EngineFailure(None, None, None)


def _stream_body(r: httpx.Response, dest_path: str, max_bytes: int, deadline: float) -> ArtifactResult:
    declared = r.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > max_bytes:
        return ArtifactResult(False, too_large=True)
    h, total = hashlib.sha256(), 0
    with open(dest_path, "wb") as f:
        for chunk in r.iter_bytes(1 << 20):
            total += len(chunk)
            if total > max_bytes:
                return ArtifactResult(False, too_large=True)
            if time.monotonic() > deadline:
                raise httpx.ReadTimeout("전체 시간 상한을 넘었다")
            h.update(chunk)
            f.write(chunk)
    claimed = (r.headers.get("x-content-sha256") or "").strip().lower() or None
    produced = r.headers.get("x-produced-model-version-id", "")
    return ArtifactResult(
        True, sha256=h.hexdigest(), size=total, claimed_sha256=claimed,
        verdict=r.headers.get("x-train-validation-verdict"),
        produced_version_id=int(produced) if produced.isdigit() and int(produced) > 0 else None,
    )


def fetch_artifact(
    base_url: str, job_id: int, kind: str, actor_id: int, dest_path: str, max_bytes: int, timeout: float
) -> ArtifactResult:
    """엔진의 학습 산출(kind = bundle · aasx)을 dest_path 로 흘려 받으며 해시를 센다. 던지지 않는다.

    timeout 은 한 번 받기 전체의 상한(초)이다. 크기가 max_bytes 를 넘으면 받기를 멈추고 too_large 로 돌려준다.
    파일 쓰기 오류(OSError)는 엔진 문제가 아니라 그대로 올라간다.
    """
    url = f"{base_url.rstrip('/')}/train-runs/{job_id}/artifacts/{kind}"
    deadline = time.monotonic() + timeout
    try:
        with httpx.Client(timeout=timeout) as client:
            with client.stream("GET", url, headers=_headers(actor_id)) as r:
                if r.status_code != 200:
                    r.read()
                    log.warning("엔진이 산출 받기를 받지 않았다: status=%s", r.status_code)
                    return ArtifactResult(False, failure=_failure(r))
                return _stream_body(r, dest_path, max_bytes, deadline)
    except httpx.HTTPError as e:
        return ArtifactResult(False, failure=_unreachable(e))


def link_produced_version(base_url: str, job_id: int, version_id: int, actor_id: int) -> LinkResult:
    """엔진에 「이 학습 = 그 모델 판」을 잇게 한다. 던지지 않는다."""
    url = f"{base_url.rstrip('/')}/train-runs/{job_id}/produced-model-version"
    try:
        with httpx.Client(timeout=10) as client:
            r = client.post(url, headers=_headers(actor_id), json={"ai_model_version_id": version_id})
    except httpx.HTTPError as e:
        return LinkResult(False, _unreachable(e))
    if r.status_code == 200:
        return LinkResult(True)
    log.warning("엔진이 판 잇기를 받지 않았다: status=%s", r.status_code)
    return LinkResult(False, _failure(r))


@dataclass(frozen=True)
class EngineRead:
    ok: bool  # 엔진이 200 으로 답했다
    status: int | None  # 엔진이 답한 상태. 연결하지 못했으면 None
    body: dict | None  # JSON 본문(객체일 때만)
    error_code: str | None  # None | train_contract.engine_unreachable | train_contract.engine_rejected


def _get(base_url: str, path: str, timeout: float) -> EngineRead:
    url = f"{base_url.rstrip('/')}{path}"
    try:
        with httpx.Client(timeout=timeout) as client:
            r = client.get(url, headers=_headers())
    except httpx.HTTPError as e:
        log.warning("엔진에 연결하지 못했다: %s", type(e).__name__)
        return EngineRead(False, None, None, "train_contract.engine_unreachable")
    try:
        parsed = r.json()
    except ValueError:
        parsed = None
    body = parsed if isinstance(parsed, dict) else None
    if r.status_code == 200 and body is not None:
        return EngineRead(True, 200, body, None)
    log.warning("엔진이 읽기를 받지 않았다: status=%s", r.status_code)
    return EngineRead(False, r.status_code, body, "train_contract.engine_rejected")


def model_version_status(base_url: str, version_id: int, timeout: float) -> EngineRead:
    """엔진의 판 상태(준비 잡 · 준비도)를 읽는다. 던지지 않는다."""
    return _get(base_url, f"/model-versions/{version_id}", timeout)


def train_contract(base_url: str, version_id: int, timeout: float) -> EngineRead:
    """엔진의 학습 계약을 읽는다. 던지지 않는다."""
    return _get(base_url, f"/model-versions/{version_id}/train-contract", timeout)
