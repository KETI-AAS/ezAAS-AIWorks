# Hub 에서 AASX 받기. Hub 주소 · API · 인증이 오기 전에는 진짜 클라이언트가 없다.
from typing import Protocol

from .errors import RegistrationError
from .settings import Settings


class HubClient(Protocol):
    def fetch_aasx(self, instance_key: str, dest_dir: str) -> str:
        """instance_key 의 AASX 를 dest_dir 에 받고 .aasx 파일 경로를 돌려준다."""
        ...


class UnconfiguredHub:
    def fetch_aasx(self, instance_key: str, dest_dir: str) -> str:
        """Hub 접속 정보가 없으므로 언제나 실패한다."""
        raise RegistrationError(503, "registration.hub_not_configured", "Hub 접속 정보가 아직 없다", retryable=False)


def make_hub(settings: Settings) -> HubClient:
    """Hub 클라이언트를 만든다."""
    # Hub 주소 · API · 인증이 주어지기 전까지 진짜 클라이언트는 없다. 가짜 성공을 돌려주지 않는다.
    return UnconfiguredHub()
