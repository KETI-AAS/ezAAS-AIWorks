# Hub 에서 AASX 받기. 설정(주소 · 로그인 id · 비밀번호)이 다 있으면 진짜 클라이언트, 하나라도 비면 「설정 안 됨」으로 실패한다.
# httpx 는 이 파일과 de.py 등 어댑터에서만 쓴다. 토큰은 메모리에만 둔다(파일 · 로그에 쓰지 않는다).
import hashlib
import json
import logging
import os
import re
import threading
import time
from typing import Protocol

import httpx

from .errors import RegistrationError
from .settings import Settings

log = logging.getLogger("registry-engine")

AASX_TYPE_PREFIX = "application/asset-administration-shell-package"  # Hub 는 뒤에 `+xml` 을 붙여 준다
_KEY = re.compile(r"[1-9][0-9]{0,17}")  # hub_instance_key = instance_seq
_TIMEOUT = httpx.Timeout(connect=5.0, read=30.0, write=30.0, pool=5.0)
_TOTAL_SECONDS = 120.0  # AASX 하나를 받는 전체 시간 상한


class HubClient(Protocol):
    def fetch_aasx(self, instance_key: str, dest_dir: str) -> str:
        """instance_key 의 AASX 를 dest_dir 에 받고 .aasx 파일 경로를 돌려준다."""
        ...


class UnconfiguredHub:
    def fetch_aasx(self, instance_key: str, dest_dir: str) -> str:
        """Hub 접속 정보가 없으므로 언제나 실패한다."""
        raise RegistrationError(503, "registration.hub_not_configured", "Hub 접속 정보가 아직 없다", retryable=False)


def _unreachable() -> RegistrationError:
    return RegistrationError(503, "registration.hub_unavailable", "Hub 에 연결하지 못했습니다", retryable=True)


def _too_large() -> RegistrationError:
    return RegistrationError(413, "registration.too_large", "Hub 의 AASX 파일이 너무 크다")


def _remove(path: str) -> None:
    try:
        os.unlink(path)
    except OSError:
        pass


class HttpHub:
    """Hub 로그인 + instance AASX 받기.

    base 는 「nginx 앞 주소 + /api」 도 「백엔드 직접 주소」 도 된다 — 끝의 /api 는 앞머리로 그대로 두고 /login · /basyx/... 를 붙인다.
    """

    def __init__(self, base_url: str, login_id: str, login_pw: str, max_bytes: int, *,
                 transport: httpx.BaseTransport | None = None, total_seconds: float = _TOTAL_SECONDS):
        self._base = base_url.rstrip("/")
        self._id, self._pw = login_id, login_pw
        self._max = max_bytes
        self._total = total_seconds
        self._transport = transport
        self._token: str | None = None  # Authorization 머리글 값(Bearer 포함). 메모리에만
        self._lock = threading.Lock()

    def _client(self) -> httpx.Client:
        # 돌려 보내는 주소로 토큰을 따라 보내지 않는다(follow_redirects 꺼짐).
        return httpx.Client(timeout=_TIMEOUT, transport=self._transport, follow_redirects=False)

    def _login(self, client: httpx.Client) -> str:
        """로그인 한 번. Hub 는 실패도 HTTP 200 으로 주므로 result == ok 이고 data 가 객체인지로 가른다."""
        try:
            r = client.post(f"{self._base}/login", json={"id": self._id, "pw": self._pw})
        except httpx.HTTPError as e:
            log.warning("Hub 로그인에 연결하지 못했다: %s", type(e).__name__)
            raise _unreachable() from None
        data = None
        if r.status_code == 200:
            try:
                body = r.json()
            except ValueError:
                body = None
                # Hub nginx 는 /api/login 만 백엔드로 보낸다 — 주소에 /api 가 빠지면 화면(HTML 200)이 답한다. 형식만 남긴다
                ctype = r.headers.get("content-type", "").split(";")[0].strip().lower()
                log.warning("Hub 로그인 응답이 JSON 이 아님(형식 %s) — 주소 끝 /api 를 확인한다", ctype[:80] or "없음")
            if isinstance(body, dict) and body.get("result") == "ok" and isinstance(body.get("data"), dict):
                data = body["data"]
        if data is None:
            log.warning("Hub 로그인 거절(HTTP %d)", r.status_code)  # Hub 의 msg 는 싣지 않는다
            raise RegistrationError(502, "registration.hub_login_failed", "Hub 로그인에 실패했다 — 로그인 정보를 확인한다")
        return "Bearer " + json.dumps(data, ensure_ascii=True, separators=(",", ":"))

    def _auth(self, client: httpx.Client, *, renew: bool) -> str:
        with self._lock:  # 동시 요청이 겹쳐 로그인하지 않게
            if renew or self._token is None:
                self._token = self._login(client)
            return self._token

    def fetch_aasx(self, instance_key: str, dest_dir: str) -> str:
        if not _KEY.fullmatch(instance_key):
            raise RegistrationError(400, "registration.bad_request", "X-Hub-Instance-Key 는 양의 정수여야 한다")
        dest = os.path.join(dest_dir, f"hub-{instance_key}.aasx")  # 이름은 우리가 정한다 — Hub 의 Content-Disposition 은 보지 않는다
        deadline = time.monotonic() + self._total
        with self._client() as client:
            token = self._auth(client, renew=False)
            got = self._download(client, token, instance_key, dest, deadline)
            if got is None:  # 만료 등으로 거절 — 한 번만 다시 로그인해 재시도
                token = self._auth(client, renew=True)
                got = self._download(client, token, instance_key, dest, deadline)
        if got is None:
            raise RegistrationError(502, "registration.hub_login_failed", "Hub 가 로그인 정보를 받아 주지 않는다")
        return got

    def _download(self, client: httpx.Client, token: str, instance_key: str, dest: str, deadline: float) -> str | None:
        """받아 dest 에 쓰고 경로를 돌려준다. 인증이 거절(401 · 403)되면 None."""
        body = {"name": f"hub-{instance_key}", "source": "db", "model_key": instance_key}
        h, total = hashlib.sha256(), 0
        try:
            with client.stream("POST", f"{self._base}/basyx/instance/download", params={"format": "aasx"},
                               json=body, headers={"Authorization": token}) as r:
                if r.status_code in (401, 403):
                    return None
                if r.status_code != 200:
                    log.warning("Hub AASX 받기 실패(HTTP %d)", r.status_code)
                    raise RegistrationError(502, "registration.hub_download_failed", f"Hub 가 AASX 를 주지 못했다(HTTP {r.status_code})")
                ctype = r.headers.get("content-type", "").split(";")[0].strip().lower()
                if not ctype.startswith(AASX_TYPE_PREFIX):
                    log.warning("Hub 응답 형식이 AASX 가 아님: %s", ctype[:80])
                    raise RegistrationError(502, "registration.hub_bad_response", "Hub 응답이 AASX 파일이 아니다")
                declared = r.headers.get("content-length", "")
                if declared.isdigit() and int(declared) > self._max:
                    raise _too_large()
                with open(dest, "wb") as f:
                    for chunk in r.iter_bytes():
                        total += len(chunk)
                        if total > self._max:
                            raise _too_large()
                        if time.monotonic() > deadline:
                            raise _unreachable()
                        h.update(chunk)
                        f.write(chunk)
        except httpx.HTTPError as e:
            _remove(dest)
            log.warning("Hub AASX 받기 중 끊김: %s", type(e).__name__)
            raise _unreachable() from None
        except RegistrationError:
            _remove(dest)
            raise
        if total == 0:
            _remove(dest)
            raise RegistrationError(502, "registration.hub_bad_response", "Hub 가 빈 파일을 주었다")
        log.info("Hub AASX 받음: key=%s size=%d sha256=%s", instance_key, total, h.hexdigest())
        return dest


def make_hub(settings: Settings) -> HubClient:
    """설정 셋(주소 · 로그인 id · 비밀번호)이 다 있을 때만 진짜 클라이언트. 하나라도 비면 「설정 안 됨」 — 가짜 성공을 돌려주지 않는다."""
    if not (settings.hub_url and settings.hub_login_id and settings.hub_login_pw):
        return UnconfiguredHub()
    return HttpHub(settings.hub_url, settings.hub_login_id, settings.hub_login_pw, settings.aasx_max_bytes)
