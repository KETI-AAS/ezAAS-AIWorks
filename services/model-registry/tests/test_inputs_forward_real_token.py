# 0282: 서버 사이 비밀(0279)을 켠 두 서비스를 이어 본다 — 등록 서비스가 넘길 때 같은 비밀을 붙이지 않으면 입력 파일 서비스가 401 로 끊는다.
# (저장소 · DB 에 닿기 전에 답하는 길만 — 사용자 머리글 400 은 토큰 검사를 지난 뒤에야 나온다.) 표시 input_files.
import httpx
import pytest

from tests.test_inputs_forward_real import running_stack

pytestmark = pytest.mark.input_files

TOKEN = "test-relay-secret-0282"
BODY = b"a,b" + bytes([10]) + b"1,2" + bytes([10])


@pytest.fixture(scope="module")
def token_stack():
    with running_stack(TOKEN) as st:
        yield st


def test_입력_파일_서비스도_토큰을_요구한다_시험_전제(token_stack):
    r = httpx.post(f"{token_stack['inputs']}/inference-inputs", content=b"", headers={"X-Actor-User-Id": "42"}, timeout=30)
    assert r.status_code == 401 and r.json()["error"]["code"] == "relay.unauthorized"


def test_토큰을_붙인_요청은_넘김을_지나_입력_파일_서비스의_검사까지_닿는다(token_stack):
    # 사용자 머리글이 없으니 입력 파일 서비스가 400 input.bad_actor 로 답한다 — 401 이 아니라 400 이면 두 곳의 토큰 검사를 모두 지났다
    h = {"X-File-Name": "a.csv", "X-Aiworks-Relay-Token": TOKEN}
    direct = httpx.post(f"{token_stack['inputs']}/inference-inputs", content=BODY, headers=h, timeout=30)
    via = httpx.post(f"{token_stack['registry']}/inference-inputs", content=BODY, headers=h, timeout=30)
    assert (direct.status_code, via.status_code) == (400, 400), (direct.text, via.text)
    assert via.json()["error"]["code"] == "input.bad_actor"


def test_토큰이_없으면_등록_서비스에서_401로_끝나고_토큰을_위조해_들어올_수_없다(token_stack):
    r = httpx.post(f"{token_stack['registry']}/inference-inputs", content=b"", headers={"X-Actor-User-Id": "42"}, timeout=30)
    assert r.status_code == 401
    r = httpx.post(f"{token_stack['registry']}/inference-inputs", content=b"", headers={"X-Actor-User-Id": "42", "X-Aiworks-Relay-Token": "wrong"}, timeout=30)
    assert r.status_code == 401
