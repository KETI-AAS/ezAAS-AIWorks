# DE 띄우기 준비 부르기. httpx 는 이 파일에서만 import 한다. HTTP · 네트워크 오류는 던지지 않고 결과로 바꾼다.
import logging
from dataclasses import dataclass

import httpx

log = logging.getLogger("model-registry")


@dataclass(frozen=True)
class PrepareResult:
    ok: bool  # DE 가 202 로 받았다
    status: int | None  # DE 가 답한 상태. 닿지 못했으면 None
    body: dict | None  # DE 의 JSON 본문(객체일 때만)
    error_code: str | None  # None | registration.de_unreachable | registration.de_rejected


def prepare(base_url: str, version_id: int, actor_id: int) -> PrepareResult:
    """DE 에 모델 판의 띄우기 준비를 요청한다. 실패해도 던지지 않는다."""
    url = f"{base_url.rstrip('/')}/model-versions/{version_id}/prepare"
    try:
        with httpx.Client(timeout=10) as client:
            r = client.post(url, headers={"X-Actor-User-Id": str(actor_id)})
    except httpx.HTTPError as e:  # 연결 · 시간 초과 · 전송 오류
        log.warning("DE 에 닿지 못했다: %s", type(e).__name__)
        return PrepareResult(False, None, None, "registration.de_unreachable")
    try:
        parsed = r.json()
    except ValueError:
        parsed = None
    body = parsed if isinstance(parsed, dict) else None
    if r.status_code == 202 and body is not None:
        return PrepareResult(True, 202, body, None)
    log.warning("DE 가 준비를 받지 않았다: status=%s", r.status_code)
    return PrepareResult(False, r.status_code, body, "registration.de_rejected")


@dataclass(frozen=True)
class EngineRead:
    ok: bool  # 엔진이 200 으로 답했다
    status: int | None  # 엔진이 답한 상태. 닿지 못했으면 None
    body: dict | None  # JSON 본문(객체일 때만)
    error_code: str | None  # None | train_contract.engine_unreachable | train_contract.engine_rejected


def _get(base_url: str, path: str, timeout: float) -> EngineRead:
    url = f"{base_url.rstrip('/')}{path}"
    try:
        with httpx.Client(timeout=timeout) as client:
            r = client.get(url)
    except httpx.HTTPError as e:
        log.warning("엔진에 닿지 못했다: %s", type(e).__name__)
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
