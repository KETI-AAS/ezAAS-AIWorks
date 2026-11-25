# 카드 0155: Hub 내려받기 길을 설정으로 켬. 가짜로 본 것 · 못 보는 것: 진짜 Hub 가 아니라 끝 시험용 가짜 Hub(tests/e2e_fake_hub.py)를
# 로컬 포트에 띄워 진짜 HTTP 로 부른다. 저장소 · DB 는 가짜(Spy). 진짜 Hub 의 AASX 꼴(첨부 수 · 크기 · 관계 꼴)은 기준 4 의 실제 한 건에서 본다.
# 보는 것: 시작 때 hub 인데 접속 설정이 비면 이름만 대고 멈춤 · 설정 갈래 · 첨부(aasx/files + aas-suppl)가 저장한 AASX 에 그대로 남음 ·
# annotation 정답 열이 읽힘 · 응답의 AASX 출처 · 로그인 실패 · 크기 상한 · Hub 응답 없음 · 재기 스크립트가 값 · 이름을 찍지 않음.
import hashlib
import io
import json
import logging
import zipfile

import httpx
import pytest
from fastapi.testclient import TestClient

from app import main
from app.hub import make_hub
from app.register import Deps
from app.settings import MissingSetting, Settings, check_hub_source, load_settings
from tests import e2e_fake_hub, hub_measure_one
from tests.test_hub_client import FAKE_PW, _env
from tests.test_register import HEADERS, Spy, _aasx_with_dataset, _make_aasx
from tests.test_register_mirror import _cols, _register

FAKE_URL_HOST = "fake-hub-host.invalid"
CSV = "column_name,role,data_type\nx,X,float\ny,Y,int\n"


# ---- 시작 때 설정 검사 ----

def _settings(**kw) -> Settings:
    return Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", kw.pop("hub_url", ""), 100, **kw)


def test_mirror_면_Hub_설정이_없어도_시작하고_낱말은_mirror(monkeypatch):
    assert check_hub_source(_settings()) == "mirror"
    assert check_hub_source(_settings(hub_aasx_source="mirror", hub_login_pw=FAKE_PW)) == "mirror"


def test_hub_이고_셋이_다_있으면_hub(monkeypatch):
    s = _settings(hub_url=f"http://{FAKE_URL_HOST}/api", hub_login_id="fake-id", hub_login_pw=FAKE_PW, hub_aasx_source="hub")
    assert check_hub_source(s) == "hub"


@pytest.mark.parametrize("drop", ["AAS_HUB_BASE_URL", "AAS_HUB_LOGIN_ID", "AAS_HUB_LOGIN_PW"])
def test_hub_인데_하나라도_비면_빈_이름만_대고_멈춘다_값은_적지_않는다(monkeypatch, drop):
    full = {"AAS_HUB_BASE_URL": f"http://{FAKE_URL_HOST}/api", "AAS_HUB_LOGIN_ID": "fake-id", "AAS_HUB_LOGIN_PW": FAKE_PW}
    _env(monkeypatch, AAS_HUB_AASX_SOURCE="hub", **{k: ("" if k == drop else v) for k, v in full.items()})
    with pytest.raises(MissingSetting) as e:
        check_hub_source(load_settings())
    text = str(e.value)
    assert drop in text and all(n not in text for n in full if n != drop)
    assert FAKE_PW not in text and FAKE_URL_HOST not in text and "fake-id" not in text


def test_옛_이름_REGISTRY_HUB_URL_도_주소로_친다(monkeypatch):
    _env(monkeypatch, AAS_HUB_AASX_SOURCE="hub", REGISTRY_HUB_URL=f"http://{FAKE_URL_HOST}", AAS_HUB_LOGIN_ID="fake-id", AAS_HUB_LOGIN_PW=FAKE_PW)
    assert check_hub_source(load_settings()) == "hub"


def test_서비스_시작_hub_인데_비밀번호가_없으면_서지_않는다(monkeypatch):
    _env(monkeypatch, AAS_HUB_AASX_SOURCE="hub", AAS_HUB_BASE_URL=f"http://{FAKE_URL_HOST}", AAS_HUB_LOGIN_ID="fake-id")
    main._state.clear()
    try:
        with pytest.raises(MissingSetting) as e:
            with TestClient(main.app):
                pass
        assert "AAS_HUB_LOGIN_PW" in str(e.value)
    finally:
        main._state.clear()


@pytest.mark.parametrize("source,word", [("hub", "hub(Hub 에서 받음)"), ("mirror", "mirror(서버2 사본으로 만듦)"), ("", "mirror(서버2 사본으로 만듦)")])
def test_서비스_시작_로그는_출처_낱말만_적고_값은_적지_않는다(monkeypatch, caplog, source, word):
    _env(monkeypatch, AAS_HUB_AASX_SOURCE=source, AAS_HUB_BASE_URL=f"http://{FAKE_URL_HOST}/api", AAS_HUB_LOGIN_ID="fake-id",
         AAS_HUB_LOGIN_PW=FAKE_PW)
    main._state.clear()
    try:
        with caplog.at_level(logging.INFO, logger="model-registry"):
            with TestClient(main.app) as c:
                assert c.get("/health").status_code == 200
    finally:
        main._state.clear()
    assert f"허브 인스턴스 AASX 출처: {word}" in caplog.text
    assert FAKE_PW not in caplog.text and FAKE_URL_HOST not in caplog.text and "fake-id" not in caplog.text


# ---- 가짜 Hub 로 등록 ----

@pytest.fixture
def fake_hub(tmp_path):
    made = []

    def make(src: str | None = None, annotation: bytes | None = e2e_fake_hub.DEFAULT_ANNOTATION.encode(), prefix: str = ""):
        pkg = e2e_fake_hub.Package(src or _aasx_with_dataset(tmp_path, CSV), annotation)
        h = e2e_fake_hub.FakeHub(pkg, prefix=prefix, login_id="fake-id", login_pw=FAKE_PW).start_thread()
        made.append(h)
        return h

    yield make
    for h in made:
        h.close()


@pytest.fixture
def api():
    main._state.clear()

    def build(h: e2e_fake_hub.FakeHub, spy: Spy, listed=lambda key, include_deleted=False: ("listed",), **settings_kw):
        # listed: 거울 읽기(db_hub.get_environment_columns) 대역 — Hub 길도 목록 조건을 이 읽기로 본다(0156 구멍 막음)
        s = _settings(hub_url=h.base, hub_login_id="fake-id", hub_login_pw=FAKE_PW, hub_aasx_source="hub", **settings_kw)
        main._state["settings"] = s
        main._state["deps"] = Deps(spy, make_hub(s), spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists,
                                   hub_environment_columns=listed)
        return TestClient(main.app)

    yield build
    main._state.clear()


def _last(h: e2e_fake_hub.FakeHub) -> dict:
    return httpx.get(h.root + "/__e2e/last", timeout=5).json()


@pytest.mark.parametrize("prefix", ["", "/api"])
def test_허브_키로_등록하면_첨부_든_AASX_가_그대로_저장되고_정답_열이_읽힌다(api, fake_hub, prefix):
    h = fake_hub(prefix=prefix)
    spy = Spy(None)
    r = api(h, spy).post("/model-registrations", content=b"zipbytes", headers={**HEADERS, "X-Hub-Instance-Key": "634"})
    assert r.status_code == 201, r.text
    body = r.json()
    served = _last(h)
    assert (body["aasx_source"], body["aasx_sha256"], body["aasx_size_bytes"]) == ("hub", served["sha256"], served["size_bytes"])
    stored = spy.blobs[f"sha256/{served['sha256']}"]  # 같은 저장 길(내용 해시 키) · 받은 바이트 그대로
    assert hashlib.sha256(stored).hexdigest() == served["sha256"]
    with zipfile.ZipFile(io.BytesIO(stored)) as z:
        assert z.read(e2e_fake_hub.ANNOTATION_PART) == e2e_fake_hub.DEFAULT_ANNOTATION.encode()  # 첨부가 aasx/files 아래 그대로
        assert "relationships/aas-suppl" in z.read("aasx/_rels/data.json.rels").decode()
    row = spy.rows[0]
    assert row["aasx"].file_name == "hub-634.aasx" and row["aasx"].content_hash == served["sha256"]
    assert row["aas_identifier"] == served["shell_id"]
    annotation = row["dataset"].labeled["_registry"]["annotation"]
    assert annotation["file"] == "/" + e2e_fake_hub.ANNOTATION_PART and annotation["target"]["column_name"] == "machine_failure"
    assert body["dataset"]["notes"] == []


def test_같은_AASX_바이트를_두_번_받으면_같은_해시라_저장소에는_한_번만_올린다(api, fake_hub, tmp_path):
    # 중복 판정은 지금 그대로 — AASX 묶음 해시가 저장 키다. 가짜 Hub 는 받을 때마다 새 셸 id 로 묶으므로 여기서는 바이트를 고정한다.
    h = fake_hub()
    fixed, _ = h.package.build("fixed")
    h.package.build = lambda tail: (fixed, "urn:test:shell:1-fixed")
    spy = Spy(None)
    client = api(h, spy)
    for _ in range(2):
        assert client.post("/model-registrations", content=b"zipbytes", headers={**HEADERS, "X-Hub-Instance-Key": "634"}).status_code == 201
    digest = hashlib.sha256(fixed).hexdigest()
    assert spy.rows[0]["aasx"].content_hash == spy.rows[1]["aasx"].content_hash == digest
    assert len(spy.uploads) == 2  # 묶음 하나 + AASX 하나


def test_거울_갈래의_응답_출처는_mirror_이고_저장_꼴은_그대로(tmp_path):
    cols = _cols(_make_aasx(tmp_path))
    spy = Spy()
    res = _register(spy, cols, tmp_path)
    assert res["aasx_source"] == "mirror" and res["aasx_sha256"] == spy.rows[0]["aasx"].content_hash
    assert res["aasx_size_bytes"] == spy.rows[0]["aasx"].size_bytes and spy.fetched == 0


@pytest.mark.parametrize("mode,status,code,message", [
    ({"login": "error"}, 502, "registration.hub_login_failed", "Hub 로그인에 실패했다"),
    ({"download": "big"}, 413, "registration.too_large", "Hub 의 AASX 파일이 너무 크다"),
    ({"download": "drop"}, 503, "registration.hub_unavailable", "Hub 에 닿지 못했다"),
    ({"download": "error500"}, 502, "registration.hub_download_failed", "Hub 가 AASX 를 주지 못했다(HTTP 500)"),
])
def test_가짜_Hub_실패_모드는_지금_오류_글이고_올리지도_행을_쓰지도_않는다(api, fake_hub, mode, status, code, message):
    h = fake_hub()
    httpx.post(h.root + "/__e2e/mode", json=mode, timeout=5).raise_for_status()
    spy = Spy(None)
    r = api(h, spy).post("/model-registrations", content=b"z", headers={**HEADERS, "X-Hub-Instance-Key": "634"})
    err = r.json()["error"]
    assert (r.status_code, err["code"]) == (status, code) and err["message"].startswith(message)
    assert spy.untouched()


def _not_in_list(key, include_deleted=False):
    from app.errors import RegistrationError
    raise RegistrationError(404, "registration.hub_instance_not_in_list", "허브 목록 조건 밖의 인스턴스다")


@pytest.mark.parametrize("listed,status,code", [
    (_not_in_list, 404, "registration.hub_instance_not_in_list"),  # 지움 · fail · AI 서브모델 없음(db_hub 가 던짐)
    (lambda key, include_deleted=False: None, 404, "registration.hub_instance_not_found"),  # 동기화 표에 없음
    (None, 500, "registration.mirror_not_wired"),  # 확인할 길이 없으면 Hub 에 닿지 않는다
])
def test_Hub_길도_목록_조건_밖이면_Hub_에_닿지_않고_거절한다(api, fake_hub, listed, status, code):
    h = fake_hub()
    spy = Spy(None)
    r = api(h, spy, listed=listed).post("/model-registrations", content=b"z", headers={**HEADERS, "X-Hub-Instance-Key": "634"})
    assert (r.status_code, r.json()["error"]["code"]) == (status, code)
    seen = _last(h)
    assert (seen["logins"], seen["downloads"]) == (0, 0)  # 로그인도 내려받기도 없음
    assert spy.untouched()


def test_Hub_주소에_아무도_없으면_503_hub_unavailable(api, fake_hub):
    h = fake_hub()
    h.close()  # 포트를 닫은 뒤 부른다
    spy = Spy(None)
    r = api(h, spy).post("/model-registrations", content=b"z", headers={**HEADERS, "X-Hub-Instance-Key": "634"})
    assert (r.status_code, r.json()["error"]["code"], r.json()["error"]["retryable"]) == (503, "registration.hub_unavailable", True)
    assert spy.untouched()


# ---- 가짜 Hub 자체 ----

def test_가짜_Hub_는_첨부가_없으면_시작하지_않는다(tmp_path):
    with pytest.raises(SystemExit):
        e2e_fake_hub.Package(_make_aasx(tmp_path), None)


def test_가짜_Hub_는_원본_zip_의_첨부를_그대로_옮긴다(tmp_path):
    pkg = e2e_fake_hub.Package(_aasx_with_dataset(tmp_path, CSV), None)  # File 값 /aasx/suppl/a.csv
    data, shell_id = pkg.build("t1")
    facts = e2e_fake_hub.describe(data)
    assert [a["path"] for a in facts["attachments"]] == [] and facts["suppl_relationships"] == 1  # aasx/files 밖 자리
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        assert z.read("aasx/suppl/a.csv") == CSV.encode()
    assert shell_id == "urn:test:shell:1-t1"


# ---- 실제 한 건 재기 스크립트(기준 4 용) — 가짜 Hub 에만 댄다 ----

def test_재기_스크립트는_셈만_찍고_값_주소_셸_id_첨부_이름은_찍지_않는다(fake_hub, monkeypatch, capsys):
    h = fake_hub(prefix="/api")
    monkeypatch.setenv("AAS_HUB_BASE_URL", h.base)
    monkeypatch.setenv("AAS_HUB_LOGIN_ID", "fake-id")
    monkeypatch.setenv("AAS_HUB_LOGIN_PW", FAKE_PW)
    hub_measure_one.main(["measure", "--key", "634"])
    out = capsys.readouterr().out
    facts = json.loads(out.strip().splitlines()[-1])  # 앞줄은 시험 안에서 걸린 서비스 로그(stdout) — 스크립트만 돌리면 결과 한 줄
    served = _last(h)
    assert facts["sha256"] == served["sha256"] and facts["size_bytes"] == served["size_bytes"]
    assert facts["attachments"] == 1 and facts["annotation_named"] == 1 and facts["suppl_relationships"] == 1
    assert facts["attachment_exts"] == {".csv": 1} and facts["ours"].startswith("ok ") and facts["annotation"] == "target"
    for secret in (FAKE_PW, "fake-id", "127.0.0.1", served["shell_id"], "_Annotation", "urn:"):
        assert secret not in out


def test_재기_스크립트는_접속_설정이_비면_이름만_대고_멈춘다(monkeypatch, capsys):
    for n in ("AAS_HUB_BASE_URL", "AAS_HUB_LOGIN_ID", "AAS_HUB_LOGIN_PW"):
        monkeypatch.setenv(n, "")
    monkeypatch.setenv("AAS_HUB_LOGIN_ID", "fake-id")
    with pytest.raises(SystemExit) as e:
        hub_measure_one.main(["measure", "--key", "634"])
    assert "AAS_HUB_BASE_URL" in str(e.value) and "AAS_HUB_LOGIN_PW" in str(e.value) and "fake-id" not in str(e.value)


def test_재기_스크립트는_리포_안에_남기기를_거절한다(monkeypatch):
    with pytest.raises(SystemExit) as e:
        hub_measure_one.main(["measure", "--key", "634", "--keep", str(hub_measure_one.REPO / "x.aasx")])
    assert "리포 밖" in str(e.value)


def test_가짜_Hub_명령줄은_뜬_주소와_첨부_수_한_줄을_찍는다(tmp_path, monkeypatch, capsys):
    def stop(self, poll_interval=0.5):
        raise KeyboardInterrupt

    monkeypatch.setattr(e2e_fake_hub._Server, "serve_forever", stop)
    monkeypatch.setattr("sys.argv", ["e2e_fake_hub", "--aasx", _aasx_with_dataset(tmp_path, CSV), "--port", "0", "--prefix", "/api",
                                     "--annotation", "default"])
    with pytest.raises(SystemExit) as e:
        e2e_fake_hub.main()
    assert e.value.code == 0
    line = json.loads(capsys.readouterr().out.strip().splitlines()[-1])
    assert line["attachments"] == 1 and line["fake_hub"].startswith("http://127.0.0.1:") and line["fake_hub"].endswith("/api")
