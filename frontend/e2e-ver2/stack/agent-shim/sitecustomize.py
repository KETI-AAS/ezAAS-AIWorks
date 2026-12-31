"""시험 스택 전용: 고치지 않은 전처리 에이전트를 이 PC 에서 돌린다.

에이전트는 http://localhost:11434 가 코드에 박혀 있고 docker 를 직접 부른다. 여기서는 언어 모델이 녹음 서버 뒤에 있고
docker 는 WSL 에 있다. 이 모듈은 그 프로세스의 PYTHONPATH 에만 둔다.
"""

import os
import subprocess
import urllib.request

_llm = os.environ.get("E2E_LLM_URL")
if _llm:
    _Request = urllib.request.Request

    class Request(_Request):
        def __init__(self, url, *a, **k):
            super().__init__(url.replace("http://localhost:11434", _llm), *a, **k)

    urllib.request.Request = Request

_run = subprocess.run
_distro = os.environ.get("E2E_WSL_DISTRO", "Ubuntu-24.04")


def run(cmd, *a, **k):
    if isinstance(cmd, list) and cmd and cmd[0] == "docker":
        cmd = ["wsl.exe", "-d", _distro, "-e", "docker", *cmd[1:]]
    return _run(cmd, *a, **k)


subprocess.run = run
