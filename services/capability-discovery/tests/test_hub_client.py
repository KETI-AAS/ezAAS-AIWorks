# 가짜로 본 것 · 못 보는 것: 진짜 Hub 가 아니라 이 파일의 가짜 Hub HTTP 서버(로컬 포트)에 진짜 HTTP 로 부른다.
# 로그인 · 받기 · 만료 401 · 로그인 실패(HTTP 200 + result error) · 받기 실패(HTTP 500 JSON) · 잘못된 Content-Type · 상한 ·
# 확장자 두 번 이름 · 설정 빔 · 비밀이 로그에 없음을 본다. 진짜 Hub 의 토큰 검사(서명 · exp · iss)와 진짜 AASX 바이트는 못 본다 — 접속 정보가 온 뒤 검증 때 본다.
import hashlib
import json
import logging
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import httpx
import pytest
from fastapi.testclient import TestClient

from app import main
from app.hub import HttpHub, UnconfiguredHub, make_hub
from app.errors import RegistrationError
from app.register import Deps
from app.settings import MissingSetting, Settings, load_settings
from tests.test_register import HEADERS, Spy, _aasx_with_dataset, _cols, _make_aasx

FAKE_PW = "fake-pw-for-tests-only"
FAKE_JWT = "fake.jwt.value"
TOKEN_BUNDLE = {"target": "fake-target", "payload": {"jwt_access_token": FAKE_JWT}}
AASX_BYTES = b"PK\x03\x04fake-aasx-bytes" * 50


class FakeHub:
    """로그인 · 받기를 흉내 내는 로컬 서버. 모드로 실패 꼴을 고른다."""

    def __init__(self, prefix: str = ""):
        self.prefix = prefix
        self.login_mode = "ok"  # ok | error | empty_data | not_json
        self.download_mode = "ok"  # ok | error500 | bad_type | big | big_no_length | empty
        self.payload = AASX_BYTES  # ok 일 때 주는 바이트
        self.valid_tokens: set[str] = set()  # 받기가 받아 주는 Authorization 값. 비우면 모두 401
        self.logins = 0
        self.downloads: list[dict] = []
        self.big_bytes = 0
        self._n = 0
        hub = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_a):
                pass

            def _send(self, status, body: bytes, ctype="application/json", extra=None):
                self.send_response(status)
                self.send_header("Content-Type", ctype)
                for k, v in (extra or {}).items():
                    self.send_header(k, v)
                if hub.download_mode != "big_no_length":  # 길이 머리글 없이 닫힘으로 끝내는 꼴도 흉내 낸다
                    self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_POST(self):
                raw = self.rfile.read(int(self.headers.get("Content-Length", "0")))
                body = json.loads(raw or b"{}")
                path = self.path.split("?")[0]
                if not path.startswith(hub.prefix):
                    return self._send(404, b"{}")
                path = path[len(hub.prefix):]
                if path == "/login":
                    hub.logins += 1
                    if hub.login_mode == "error":
                        return self._send(200, json.dumps({"result": "error", "msg": "Hub 쪽 문구", "data": ""}).encode())
                    if hub.login_mode == "empty_data":
                        return self._send(200, json.dumps({"result": "ok", "msg": "Login Sucess!!", "data": ""}).encode())
                    if hub.login_mode == "not_json":
                        return self._send(200, b"<html>", "text/html")
                    hub._n += 1
                    data = {**TOKEN_BUNDLE, "payload": {"jwt_access_token": f"{FAKE_JWT}.{hub._n}"}}
                    hub.valid_tokens.add("Bearer " + json.dumps(data, separators=(",", ":")))
                    hub.last_login_body = body
                    return self._send(200, json.dumps({"result": "ok", "msg": "", "data": data}).encode())
                if path == "/basyx/instance/download":
                    auth = self.headers.get("Authorization", "")
                    hub.downloads.append({"auth": auth, "body": body, "query": self.path.partition("?")[2]})
                    if auth not in hub.valid_tokens:
                        return self._send(401, json.dumps({"detail": "Validity of the token has expired"}).encode())
                    cd = {"Content-Disposition": "attachment; filename=hub-x.aasx.aasx"}  # 확장자가 두 번 붙는 Hub 의 버그
                    if hub.download_mode == "error500":
                        return self._send(500, json.dumps({"result": "error", "msg": "내부 오류 세부"}).encode())
                    if hub.download_mode == "bad_type":
                        return self._send(200, b"{}", "application/json")
                    if hub.download_mode == "empty":
                        return self._send(200, b"", "application/asset-administration-shell-package+xml", cd)
                    if hub.download_mode in ("big", "big_no_length"):
                        return self._send(200, b"x" * hub.big_bytes, "application/asset-administration-shell-package+xml", cd)
                    return self._send(200, hub.payload, "application/asset-administration-shell-package+xml", cd)
                return self._send(404, b"{}")

        self._srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self._srv.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True).start()

    @property
    def base(self) -> str:
        return f"http://127.0.0.1:{self._srv.server_address[1]}{self.prefix}"

    def close(self):
        self._srv.shutdown()
        self._srv.server_close()


@pytest.fixture
def hub():
    made = []

    def make(prefix=""):
        h = FakeHub(prefix)
        made.append(h)
        return h

    yield make
    for h in made:
        h.close()


def _client(h: FakeHub, max_bytes=1_000_000, **kw) -> HttpHub:
    return HttpHub(h.base, "fake-id", FAKE_PW, max_bytes, **kw)


@pytest.mark.parametrize("prefix", ["", "/api"])
def test_로그인하고_받는다_이름은_우리가_정한다_주소는_앞머리_그대로(hub, tmp_path, prefix):
    h = hub(prefix)
    path = _client(h).fetch_aasx("42", str(tmp_path))
    assert os.path.basename(path) == "hub-42.aasx"  # Hub 의 filename=...aasx.aasx 를 따르지 않는다
    assert open(path, "rb").read() == AASX_BYTES
    assert h.last_login_body == {"id": "fake-id", "pw": FAKE_PW}
    (d,) = h.downloads
    assert d["body"] == {"name": "hub-42", "source": "db", "model_key": "42"} and d["query"] == "format=aasx"
    assert d["auth"].startswith("Bearer ") and json.loads(d["auth"][len("Bearer "):]) == {
        "target": "fake-target", "payload": {"jwt_access_token": f"{FAKE_JWT}.1"}}  # 응답 data 전체 JSON


def test_토큰은_재사용하고_받기마다_로그인하지_않는다(hub, tmp_path):
    h = hub()
    c = _client(h)
    c.fetch_aasx("1", str(tmp_path))
    c.fetch_aasx("2", str(tmp_path))
    assert h.logins == 1 and len(h.downloads) == 2


def test_만료_401이면_한_번_다시_로그인해_재시도한다(hub, tmp_path):
    h = hub()
    c = _client(h)
    c.fetch_aasx("1", str(tmp_path))
    h.valid_tokens.clear()  # Hub 쪽에서 만료
    path = c.fetch_aasx("1", str(tmp_path))
    assert open(path, "rb").read() == AASX_BYTES
    assert h.logins == 2 and len(h.downloads) == 3  # 성공 1 + 거절 1 + 재시도 1


def test_다시_로그인해도_401이면_더_시도하지_않고_502다(hub, tmp_path):
    h = hub()
    c = _client(h)
    orig = h.valid_tokens

    class Reject(set):  # 새로 발급된 토큰도 받아 주지 않는 Hub
        def add(self, _v):
            pass

    h.valid_tokens = Reject(orig)
    with pytest.raises(RegistrationError) as e:
        c.fetch_aasx("1", str(tmp_path))
    assert (e.value.status, e.value.code) == (502, "registration.hub_login_failed")
    assert h.logins == 2 and len(h.downloads) == 2
    assert os.listdir(tmp_path) == []


@pytest.mark.parametrize("mode", ["error", "empty_data", "not_json"])
def test_로그인_실패는_HTTP_200이어도_502이고_Hub_문구를_싣지_않는다(hub, tmp_path, mode):
    h = hub()
    h.login_mode = mode
    with pytest.raises(RegistrationError) as e:
        _client(h).fetch_aasx("1", str(tmp_path))
    assert (e.value.status, e.value.code, e.value.retryable) == (502, "registration.hub_login_failed", False)
    assert "Hub 쪽 문구" not in e.value.message and FAKE_PW not in e.value.message
    assert h.downloads == []


def test_받기_실패_HTTP_500_JSON은_502이고_파일이_남지_않는다(hub, tmp_path):
    h = hub()
    h.download_mode = "error500"
    with pytest.raises(RegistrationError) as e:
        _client(h).fetch_aasx("1", str(tmp_path))
    assert (e.value.status, e.value.code) == (502, "registration.hub_download_failed")
    assert "내부 오류 세부" not in e.value.message and os.listdir(tmp_path) == []


def test_잘못된_Content_Type은_502이고_파일이_남지_않는다(hub, tmp_path):
    h = hub()
    h.download_mode = "bad_type"
    with pytest.raises(RegistrationError) as e:
        _client(h).fetch_aasx("1", str(tmp_path))
    assert (e.value.status, e.value.code) == (502, "registration.hub_bad_response") and os.listdir(tmp_path) == []


def test_빈_본문은_502다(hub, tmp_path):
    h = hub()
    h.download_mode = "empty"
    with pytest.raises(RegistrationError) as e:
        _client(h).fetch_aasx("1", str(tmp_path))
    assert (e.value.status, e.value.code) == (502, "registration.hub_bad_response") and os.listdir(tmp_path) == []


@pytest.mark.parametrize("mode", ["big", "big_no_length"])
def test_상한을_넘으면_413이고_파일이_남지_않는다(hub, tmp_path, mode):
    h = hub()
    h.download_mode = mode  # big_no_length 는 길이 머리글이 없어 받는 동안 센다
    h.big_bytes = 5_000
    with pytest.raises(RegistrationError) as e:
        _client(h, max_bytes=1_000).fetch_aasx("1", str(tmp_path))
    assert (e.value.status, e.value.code) == (413, "registration.too_large") and os.listdir(tmp_path) == []


def test_상한과_같은_크기는_받는다(hub, tmp_path):
    h = hub()
    path = _client(h, max_bytes=len(AASX_BYTES)).fetch_aasx("1", str(tmp_path))
    assert os.path.getsize(path) == len(AASX_BYTES)


@pytest.mark.parametrize("key", ["", "abc", "0", "-1", "1;2", "01", "1" * 19, "../x"])
def test_인스턴스_키가_양의_정수가_아니면_400이고_Hub를_부르지_않는다(hub, tmp_path, key):
    h = hub()
    with pytest.raises(RegistrationError) as e:
        _client(h).fetch_aasx(key, str(tmp_path))
    assert (e.value.status, e.value.code) == (400, "registration.bad_request")
    assert h.logins == 0 and h.downloads == []


def test_Hub에_닿지_못하면_503_재시도_가능이다(tmp_path):
    def refuse(request):  # 연결 거절(진짜 닫힌 포트는 Windows 에서 2초 넘게 걸려 흉내로 본다)
        raise httpx.ConnectError("refused", request=request)

    c = HttpHub("http://127.0.0.1:9", "fake-id", FAKE_PW, 1000, transport=httpx.MockTransport(refuse))
    with pytest.raises(RegistrationError) as e:
        c.fetch_aasx("1", str(tmp_path))
    assert (e.value.status, e.value.code, e.value.retryable) == (503, "registration.hub_unavailable", True)


def test_전체_시간_상한을_넘으면_503이다(hub, tmp_path):
    h = hub()
    with pytest.raises(RegistrationError) as e:
        _client(h, total_seconds=-1.0).fetch_aasx("1", str(tmp_path))
    assert e.value.code == "registration.hub_unavailable" and os.listdir(tmp_path) == []


def test_비밀번호와_토큰이_로그에_없다(hub, tmp_path, caplog):
    caplog.set_level(logging.DEBUG)
    h = hub()
    _client(h).fetch_aasx("1", str(tmp_path))
    h.login_mode = "error"
    h.valid_tokens.clear()
    with pytest.raises(RegistrationError):
        _client(h).fetch_aasx("1", str(tmp_path))
    text = "\n".join(r.getMessage() for r in caplog.records)
    assert "Hub AASX 받음" in text and "sha256=" in text
    assert FAKE_PW not in text and FAKE_JWT not in text


def test_로그인_응답이_HTML_이면_로그에_형식과_api_앞머리_확인을_남기고_값은_싣지_않는다(hub, tmp_path, caplog):
    # 카드 0235: Hub nginx 는 /api/login 만 백엔드로 보낸다 — 주소에 /api 가 빠지면 화면이 HTML 200 으로 답한다
    caplog.set_level(logging.DEBUG)
    h = hub()
    h.login_mode = "not_json"
    with pytest.raises(RegistrationError):
        _client(h).fetch_aasx("1", str(tmp_path))
    text = "\n".join(r.getMessage() for r in caplog.records)
    assert "JSON 이 아님(형식 text/html)" in text and "/api" in text
    assert FAKE_PW not in text and "fake-id" not in text


# ---- 설정 ----

def _s(url="http://hub.test/api", id_="fake-id", pw=FAKE_PW):
    return Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", url, 1, hub_login_id=id_, hub_login_pw=pw)


@pytest.mark.parametrize("kw", [{"url": ""}, {"id_": ""}, {"pw": ""}])
def test_셋_중_하나라도_비면_설정_안_됨이다(kw):
    assert isinstance(make_hub(_s(**kw)), UnconfiguredHub)


def test_셋이_다_있으면_진짜_클라이언트다():
    assert isinstance(make_hub(_s()), HttpHub)


def test_비밀번호는_Settings_표시에_나오지_않는다():
    assert FAKE_PW not in repr(_s())


def _env(monkeypatch, **extra):
    for k, v in {"AIWORKS_S3_ACCESS_KEY": "a", "AIWORKS_S3_SECRET_KEY": "b", "AIWORKS_DATABASE_URL": "postgresql://x",
                 "AAS_HUB_BASE_URL": "", "REGISTRY_HUB_URL": "", "AAS_HUB_LOGIN_ID": "", "AAS_HUB_LOGIN_PW": "", **extra}.items():
        monkeypatch.setenv(k, v)


def test_환경_변수_셋을_읽고_옛_이름은_별칭이다(monkeypatch):
    _env(monkeypatch, AAS_HUB_BASE_URL="https://hub.test/api/", AAS_HUB_LOGIN_ID="fake-id", AAS_HUB_LOGIN_PW=FAKE_PW)
    s = load_settings()
    assert (s.hub_url, s.hub_login_id, s.hub_login_pw) == ("https://hub.test/api/", "fake-id", FAKE_PW)
    _env(monkeypatch, REGISTRY_HUB_URL="http://old.test:8000")
    assert load_settings().hub_url == "http://old.test:8000"
    _env(monkeypatch, AAS_HUB_BASE_URL="http://new.test", REGISTRY_HUB_URL="http://old.test:8000")
    assert load_settings().hub_url == "http://new.test"  # 새 이름이 이긴다


def test_아무것도_안_주면_빈_값이고_주소_꼴이_틀리면_이름만_대고_멈춘다(monkeypatch):
    _env(monkeypatch)
    assert load_settings().hub_url == "" and load_settings().hub_login_pw == ""
    _env(monkeypatch, AAS_HUB_BASE_URL="ftp://secret-host/x")
    with pytest.raises(MissingSetting) as e:
        load_settings()
    assert "AAS_HUB_BASE_URL" in str(e.value) and "secret-host" not in str(e.value)


# ---- 등록 길(같은 검사 · 같은 저장) ----

@pytest.fixture
def api(hub):
    main._state.clear()

    def build(h: FakeHub, spy: Spy, *, aasx_path: str, **settings_kw):
        s = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", h.base, 100,
                     hub_login_id="fake-id", hub_login_pw=FAKE_PW, hub_aasx_source="hub", **settings_kw)
        main._state["settings"] = s
        main._state["deps"] = Deps(spy, make_hub(s), spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists,
                                   hub_environment_columns=lambda key, include_deleted=False: _cols(aasx_path))  # 서버2 거울 읽기 대역 · 목록 조건 안
        return TestClient(main.app)

    yield build
    main._state.clear()


CSV = "column_name,role,data_type\nx,X,float\ny,Y,int\n"


def _hub_zip_with(name: str, data: bytes) -> bytes:
    """Hub 가 주는 AASX 대역: 첨부 하나(aasx/files/<이름>)만 든 zip. 우리 등록은 이 zip 에서 첨부만 꺼낸다."""
    import io
    import zipfile
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr(f"aasx/files/{name}", data)
    return buf.getvalue()


def test_허브_키로_등록하면_서버2_포장에_Hub_첨부만_보태고_Hub_AASX_는_저장하지_않는다(api, hub, tmp_path):
    from app import aasx
    from app.aasx_pack import bind_environment, pack
    src = _aasx_with_dataset(tmp_path, CSV)  # File 값 /aasx/suppl/a.csv
    h = hub()
    h.payload = _hub_zip_with("a.csv", CSV.encode())
    spy = Spy(None)
    r = api(h, spy, aasx_path=src).post("/model-registrations", content=b"zipbytes", headers={**HEADERS, "X-Hub-Instance-Key": "42"})
    assert r.status_code == 201, r.text
    body = r.json()
    cols = _cols(src)
    expected = pack(bind_environment(*cols[:3]), {"aasx/suppl/a.csv": CSV.encode()})
    digest = hashlib.sha256(expected).hexdigest()
    assert spy.blobs[f"sha256/{digest}"] == expected  # 우리 포장 + 첨부(같은 입력 같은 바이트)
    assert hashlib.sha256(h.payload).hexdigest() not in {k.split("/")[1] for k in spy.uploads}  # Hub 가 준 바이트는 저장하지 않는다
    kw = spy.rows[0]
    assert kw["aasx"].content_hash == digest and kw["aasx"].size_bytes == len(expected) and kw["aasx"].file_name == "hub-42.aasx"
    assert kw["aas_identifier"] == "urn:test:shell:1"
    assert (body["aasx_source"], body["aasx_sha256"], body["aasx_size_bytes"]) == ("mirror+hub", digest, len(expected))
    assert body["hub_attachments"] == {"packed": 1, "unmatched": 0, "unmatched_reasons": {}}
    assert (h.logins, len(h.downloads), h.downloads[0]["body"]["model_key"]) == (1, 1, "42")
    assert kw["dataset"].labeled["_registry"]["annotation"]["target"]["column_name"] == "y"  # 정답 csv 첨부가 읽힌다
    assert aasx.read_supplementary(_stored(spy, digest, tmp_path), "/aasx/suppl/a.csv")[0] == CSV.encode()


def _stored(spy: Spy, digest: str, tmp_path) -> str:
    p = tmp_path / "stored.aasx"
    p.write_bytes(spy.blobs[f"sha256/{digest}"])
    return str(p)


def test_첨부가_없는_AAS_는_Hub_에_닿지_않고_거울_포장_그대로다(api, hub, tmp_path):
    from app.aasx_pack import bind_environment, pack
    src = _make_aasx(tmp_path)
    h = hub()
    spy = Spy(None)
    r = api(h, spy, aasx_path=src).post("/model-registrations", content=b"zipbytes", headers={**HEADERS, "X-Hub-Instance-Key": "42"})
    assert r.status_code == 201, r.text
    packed = pack(bind_environment(*_cols(src)[:3]))
    assert r.json()["aasx_sha256"] == hashlib.sha256(packed).hexdigest() and r.json()["aasx_source"] == "mirror"
    assert r.json()["hub_attachments"] is None
    assert (h.logins, len(h.downloads)) == (0, 0)  # 로그인도 받기도 없다


def test_허브_로그인이_실패하면_첨부_받기_실패로_등록을_막고_밑_까닭이_남는다(api, hub, tmp_path):
    h = hub()
    h.login_mode = "error"
    spy = Spy(None)
    r = api(h, spy, aasx_path=_aasx_with_dataset(tmp_path, CSV)).post(
        "/model-registrations", content=b"z", headers={**HEADERS, "X-Hub-Instance-Key": "42"})
    err = r.json()["error"]
    assert (r.status_code, err["code"], err["reason"]) == (502, "registration.hub_attachments_failed", "hub_login_failed")
    assert err["message"] == "Hub 에서 첨부 파일을 받지 못했습니다 · 잠시 뒤 다시 해 주세요" and err["retryable"] is False
    assert spy.untouched()


def test_받은_파일이_zip_이_아니면_첨부_받기_실패_hub_bad_response_로_막는다(api, hub, tmp_path):
    h = hub()  # 가짜 바이트(zip 아님) — Hub 의 AASX 에서 첨부를 꺼내지 못한다
    spy = Spy(None)
    r = api(h, spy, aasx_path=_aasx_with_dataset(tmp_path, CSV)).post(
        "/model-registrations", content=b"z", headers={**HEADERS, "X-Hub-Instance-Key": "42"})
    err = r.json()["error"]
    assert (r.status_code, err["code"], err["reason"]) == (502, "registration.hub_attachments_failed", "hub_bad_response")
    assert spy.untouched()


def test_AASX_출처_설정은_기본이_mirror_이고_빈_값도_mirror_이며_hub_로_되돌린다(monkeypatch):
    _env(monkeypatch)
    monkeypatch.delenv("AAS_HUB_AASX_SOURCE", raising=False)
    assert load_settings().hub_aasx_source == "mirror"
    for value, want in (("", "mirror"), ("mirror", "mirror"), ("hub", "hub")):
        monkeypatch.setenv("AAS_HUB_AASX_SOURCE", value)
        assert load_settings().hub_aasx_source == want


@pytest.mark.parametrize("bad", ["Mirror", "db", "비밀-값-XYZ"])
def test_AASX_출처_설정이_틀린_값이면_이름만_대고_멈춘다(monkeypatch, bad):
    _env(monkeypatch, AAS_HUB_AASX_SOURCE=bad)
    with pytest.raises(MissingSetting) as e:
        load_settings()
    assert "AAS_HUB_AASX_SOURCE" in str(e.value) and bad not in str(e.value)
