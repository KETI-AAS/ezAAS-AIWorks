# 카드 0155: hub 길 = 서버2 거울 포장 + 첨부만 Hub(0156 결정). 가짜로 본 것 · 못 보는 것: 진짜 Hub 가 아니라 끝 시험용 가짜 Hub(tests/e2e_fake_hub.py)를
# 로컬 포트에 띄워 진짜 HTTP 로 부른다. 저장소 · DB · 서버2 거울 읽기는 가짜(Spy · 대역 함수). 진짜 Hub 의 AASX 꼴(첨부 수 · 크기 · 관계 꼴)은 기준 4 의 실제 한 건에서 본다.
# 보는 것: 시작 때 hub 인데 접속 설정이 비면 이름만 대고 멈춤 · 설정 갈래 · 우리 포장 안에 첨부가 File 값 경로로 들어감(aas-suppl) · Hub 의 AASX 는 저장 안 함 ·
# annotation 정답 열이 읽힘 · 첨부 없는 AAS 는 Hub 에 닿지 않음 · 못 담은 첨부 셈과 까닭 · 로그인 실패 · 크기 상한 · Hub 응답 없음 → 등록을 막음 ·
# 재기 스크립트가 값 · 이름을 찍지 않음.
import copy
import hashlib
import io
import json
import logging
import re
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
from app.aasx_pack import bind_environment, pack
from tests.test_register import HEADERS, Spy, _aasx_with_dataset, _cols, _make_aasx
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


@pytest.mark.parametrize("source,word", [("hub", "hub(서버2 포장 + 첨부만 Hub)"), ("mirror", "mirror(서버2 사본으로 만듦)"), ("", "mirror(서버2 사본으로 만듦)")])
def test_서비스_시작_로그는_출처_낱말만_적고_값은_적지_않는다(monkeypatch, caplog, source, word):
    _env(monkeypatch, AAS_HUB_AASX_SOURCE=source, AAS_HUB_BASE_URL=f"http://{FAKE_URL_HOST}/api", AAS_HUB_LOGIN_ID="fake-id",
         AAS_HUB_LOGIN_PW=FAKE_PW)
    main._state.clear()
    try:
        with caplog.at_level(logging.INFO, logger="capability-discovery"):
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

    def make(src: str | None = None, annotation: bytes | None = e2e_fake_hub.DEFAULT_ANNOTATION.encode(), prefix: str = "",
             attach: dict | None = None, dup: list | None = None, stored: list | None = None):
        src = src or _aasx_with_dataset(tmp_path, CSV)  # File 값 /aasx/suppl/a.csv — 서버2 쪽 자료도 이 AASX 를 거울 칸 꼴로 편 것
        pkg = e2e_fake_hub.Package(src, annotation, attach, dup, stored)
        h = e2e_fake_hub.FakeHub(pkg, prefix=prefix, login_id="fake-id", login_pw=FAKE_PW).start_thread()
        h.src = src
        made.append(h)
        return h

    yield make
    for h in made:
        h.close()


_DEFAULT = object()


@pytest.fixture
def api():
    main._state.clear()

    def build(h: e2e_fake_hub.FakeHub, spy: Spy, listed=_DEFAULT, **settings_kw):
        # listed: 서버2 거울 읽기(db_hub.get_environment_columns) 대역 — 등록 AASX 의 자료이자 Hub 길의 목록 조건 확인(0156 구멍 막음). 기본은 h.src 를 편 칸
        if listed is _DEFAULT:
            listed = lambda key, include_deleted=False: _cols(h.src)  # noqa: E731
        s = _settings(hub_url=h.base, hub_login_id="fake-id", hub_login_pw=FAKE_PW, hub_aasx_source="hub", **settings_kw)
        main._state["settings"] = s
        main._state["deps"] = Deps(spy, make_hub(s), spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists,
                                   hub_environment_columns=listed)
        return TestClient(main.app)

    yield build
    main._state.clear()


def _last(h: e2e_fake_hub.FakeHub) -> dict:
    return httpx.get(h.root + "/__e2e/last", timeout=5).json()


def _post(client: TestClient, key: str = "634"):
    return client.post("/model-registrations", content=b"zipbytes", headers={**HEADERS, "X-Hub-Instance-Key": key})


@pytest.mark.parametrize("prefix", ["", "/api"])
def test_허브_키로_등록하면_서버2_포장_안에_Hub_첨부가_File_값_경로로_들어가고_Hub_AASX_는_저장하지_않는다(api, fake_hub, prefix):
    h = fake_hub(prefix=prefix)
    spy = Spy(None)
    r = _post(api(h, spy))
    assert r.status_code == 201, r.text
    body = r.json()
    served = _last(h)
    attach = e2e_fake_hub.DEFAULT_ANNOTATION.encode()
    expected = pack(bind_environment(*_cols(h.src)[:3]), {"aasx/suppl/a.csv": attach})  # 서버2 자료 + 첨부, 같은 입력 같은 바이트
    digest = hashlib.sha256(expected).hexdigest()
    assert (body["aasx_source"], body["aasx_sha256"], body["aasx_size_bytes"]) == ("mirror+hub", digest, len(expected))
    assert body["hub_attachments"] == {"packed": 1, "unmatched": 0, "unmatched_reasons": {}}
    assert digest != served["sha256"] and f"sha256/{served['sha256']}" not in spy.blobs  # Hub 가 준 AASX 는 저장하지 않는다
    stored = spy.blobs[f"sha256/{digest}"]
    assert stored == expected
    with zipfile.ZipFile(io.BytesIO(stored)) as z:
        assert z.read("aasx/suppl/a.csv") == attach  # File 값이 가리키는 경로 그대로
        assert "relationships/aas-suppl" in z.read("aasx/_rels/data.json.rels").decode()
    assert (served["logins"], served["downloads"]) == (1, 1)
    row = spy.rows[0]
    assert row["aasx"].file_name == "hub-634.aasx" and row["aasx"].content_hash == digest
    annotation = row["dataset"].labeled["_registry"]["annotation"]
    assert annotation["file"] == "/aasx/suppl/a.csv" and annotation["target"]["column_name"] == "machine_failure"
    assert body["dataset"]["notes"] == []


def test_Hub_인스턴스_첨부_이름_꼴_uuid_앞붙이여도_서버2_File_값_경로로_담긴다(api, fake_hub):
    # 카드 0235: 진짜 Hub 는 인스턴스 첨부를 zip 안 aasx/files/<32자 16진>_<원래 이름> 에 둔다 — 서버2 File 값은 /aasx/suppl/a.csv
    h = fake_hub(stored=["a.csv"], attach={"b.xlsx": b"B"})
    spy = Spy(None)
    r = _post(api(h, spy))
    assert r.status_code == 201, r.text
    served = _last(h)
    paths = sorted(a["path"] for a in served["attachments"])
    assert paths == ["aasx/files/" + e2e_fake_hub.stored_name("a.csv"), "aasx/files/b.xlsx"]
    assert re.fullmatch(r"aasx/files/[0-9a-f]{32}_a\.csv", paths[0])  # 가짜가 진짜 Hub 꼴을 내는지
    body = r.json()
    assert body["hub_attachments"] == {"packed": 1, "unmatched": 0, "unmatched_reasons": {}}  # 서버2 File 값은 a.csv 하나뿐
    attach = e2e_fake_hub.DEFAULT_ANNOTATION.encode()
    expected = pack(bind_environment(*_cols(h.src)[:3]), {"aasx/suppl/a.csv": attach})
    assert body["aasx_sha256"] == hashlib.sha256(expected).hexdigest()  # 앞붙이 꼴로 받아도 원래 이름으로 받은 것과 같은 바이트
    annotation = spy.rows[0]["dataset"].labeled["_registry"]["annotation"]
    assert annotation["target"]["column_name"] == "machine_failure"


def test_같은_자료와_첨부로_두_번_등록하면_같은_해시이고_저장소에는_한_번만_올린다(api, fake_hub):
    # 가짜 Hub 는 받을 때마다 다른 셸 id 로 묶지만 우리 포장은 서버2 자료 + 첨부 바이트만 보므로 같은 바이트다
    h = fake_hub()
    spy = Spy(None)
    client = api(h, spy)
    for _ in range(2):
        assert _post(client).status_code == 201
    assert spy.rows[0]["aasx"].content_hash == spy.rows[1]["aasx"].content_hash
    assert len(spy.uploads) == 3  # 묶음 하나 + AASX 하나 + 주석 파일 하나(0258) — 두 번째 등록은 아무것도 다시 올리지 않는다


def test_첨부가_없는_AAS_는_Hub_에_닿지_않고_거울_포장과_같은_바이트다(api, fake_hub, tmp_path):
    src = _make_aasx(tmp_path)  # File 요소 없음
    h = fake_hub(src=src, annotation=None, attach={"unused.csv": b"x"})  # Hub 에는 첨부가 있어도
    spy = Spy(None)
    r = _post(api(h, spy))
    assert r.status_code == 201, r.text
    packed = pack(bind_environment(*_cols(src)[:3]))
    assert r.json()["aasx_sha256"] == hashlib.sha256(packed).hexdigest() and r.json()["aasx_source"] == "mirror"
    assert r.json()["hub_attachments"] is None
    seen = _last(h)
    assert (seen["logins"], seen["downloads"]) == (0, 0)  # 로그인도 받기도 없다


def _many_files_cols(h: e2e_fake_hub.FakeHub) -> tuple:
    """서버2 쪽 자료: 데이터셋 서브모델의 깊은 컬렉션 안에 File 값 여럿(서버2 꼴 경로 · 맨 이름 · 「-」 · None · 주소 · Hub 에 없는 것 · 이름이 겹치는 것)."""
    cols = copy.deepcopy(_cols(h.src))
    ds = next(sm for sm in cols[1] if sm.get("idShort") == "AIDataset")
    labeled = next(e for e in ds["submodelElements"] if e.get("idShort") == "Labeled")
    classification = next(e for e in labeled["value"] if e.get("idShort") == "Classification")
    next(e for e in classification["value"] if e.get("idShort") == "AnnotationFile")["value"] = "/aas_files/aas/9/a.csv"

    def file_el(name: str, value: str | None) -> dict:
        return {"modelType": "File", "idShort": name, "contentType": "application/octet-stream", **({} if value is None else {"value": value})}

    inner = {"modelType": "SubmodelElementCollection", "idShort": "Deep", "value": [
        {"modelType": "SubmodelElementList", "idShort": "L", "typeValueListElement": "File", "value": [file_el("F0", "b.xlsx")]},
        file_el("Dash", "-"), file_el("TextNone", "None"), file_el("Link", "http://example.invalid/x.png"),
        file_el("Missing", "/aas_files/aas/9/gone.png"), file_el("Twice", "/aas_files/aas/9/dupe.png"), file_el("Blank", None),
    ]}
    classification["value"].append(inner)
    return cols


def test_못_담은_첨부는_막지_않고_셈과_까닭_낱말로_알리며_로그에는_이름이_없다(api, fake_hub, caplog):
    h = fake_hub(annotation=e2e_fake_hub.DEFAULT_ANNOTATION.encode(),
                 attach={"b.xlsx": b"xlsx-bytes", "dupe.png": b"png"}, dup=["dupe.png"])  # 가짜 Hub 의 AASX: a.csv · b.xlsx · dupe.png(둘)
    cols = _many_files_cols(h)
    spy = Spy(None)
    with caplog.at_level(logging.INFO, logger="capability-discovery"):
        r = _post(api(h, spy, listed=lambda key, include_deleted=False: cols))
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["aasx_source"] == "mirror+hub"
    assert body["hub_attachments"] == {"packed": 2, "unmatched": 2, "unmatched_reasons": {"not_in_hub_aasx": 1, "ambiguous_name": 1}}
    stored = spy.blobs[f"sha256/{body['aasx_sha256']}"]
    with zipfile.ZipFile(io.BytesIO(stored)) as z:
        names = set(z.namelist())
        assert z.read("aas_files/aas/9/a.csv") == e2e_fake_hub.DEFAULT_ANNOTATION.encode() and z.read("b.xlsx") == b"xlsx-bytes"
    assert not any(n.endswith(("gone.png", "dupe.png")) for n in names)  # 짝 못 찾은 것 · 모호한 것은 넣지 않는다
    assert spy.rows[0]["dataset"].labeled["_registry"]["annotation"]["target"]["column_name"] == "machine_failure"
    for word in ("gone.png", "dupe.png", "a.csv", "b.xlsx", "urn:test:shell"):
        assert word not in caplog.text  # 로그에는 셈만
    assert "Hub 첨부: 담음 2 · 못 담음 2" in caplog.text


@pytest.mark.parametrize("mode,status,reason,retryable", [
    ({"login": "error"}, 502, "hub_login_failed", False),
    ({"download": "big"}, 502, "too_large", False),
    ({"download": "drop"}, 503, "hub_unavailable", True),
    ({"download": "error500"}, 502, "hub_download_failed", False),
])
def test_가짜_Hub_실패_모드는_첨부_받기_실패로_등록을_막고_밑_까닭을_남기며_올리지도_행을_쓰지도_않는다(api, fake_hub, mode, status, reason, retryable):
    h = fake_hub()
    httpx.post(h.root + "/__e2e/mode", json=mode, timeout=5).raise_for_status()
    spy = Spy(None)
    r = _post(api(h, spy))
    err = r.json()["error"]
    assert (r.status_code, err["code"], err["reason"], err["retryable"]) == (status, "registration.hub_attachments_failed", reason, retryable)
    assert err["message"] == "Hub 에서 첨부 파일을 받지 못했습니다 · 잠시 뒤 다시 해 주세요"
    assert FAKE_PW not in r.text and h.base not in r.text  # 비밀 · Hub 주소는 글에 없다
    assert spy.untouched()


def test_거울_갈래의_응답_출처는_mirror_이고_저장_꼴은_그대로(tmp_path):
    cols = _cols(_make_aasx(tmp_path))
    spy = Spy()
    res = _register(spy, cols, tmp_path)
    assert res["aasx_source"] == "mirror" and res["aasx_sha256"] == spy.rows[0]["aasx"].content_hash and res["hub_attachments"] is None
    assert res["aasx_size_bytes"] == spy.rows[0]["aasx"].size_bytes and spy.fetched == 0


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
    r = _post(api(h, spy, listed=listed))
    assert (r.status_code, r.json()["error"]["code"]) == (status, code)
    seen = _last(h)
    assert (seen["logins"], seen["downloads"]) == (0, 0)  # 로그인도 내려받기도 없음
    assert spy.untouched()


def test_Hub_주소에_아무도_없으면_503_첨부_받기_실패_밑_까닭_hub_unavailable(api, fake_hub):
    h = fake_hub()
    h.close()  # 포트를 닫은 뒤 부른다
    spy = Spy(None)
    r = _post(api(h, spy))
    err = r.json()["error"]
    assert (r.status_code, err["code"], err["reason"], err["retryable"]) == (503, "registration.hub_attachments_failed", "hub_unavailable", True)
    assert spy.untouched()


# ---- 가짜 Hub 자체 ----

def test_가짜_Hub_는_첨부가_없으면_시작하지_않는다(tmp_path):
    with pytest.raises(SystemExit):
        e2e_fake_hub.Package(_make_aasx(tmp_path), None)


def test_가짜_Hub_는_원본_zip_의_첨부를_aasx_files_로_옮기고_File_값을_그_경로로_바꾼다(tmp_path):
    pkg = e2e_fake_hub.Package(_aasx_with_dataset(tmp_path, CSV), None)  # File 값 /aasx/suppl/a.csv
    data, shell_id = pkg.build("t1")
    facts = e2e_fake_hub.describe(data)
    assert [a["path"] for a in facts["attachments"]] == ["aasx/files/a.csv"] and facts["suppl_relationships"] == 1  # 진짜 Hub 꼴
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        assert z.read("aasx/files/a.csv") == CSV.encode()
        assert b'"/aasx/files/a.csv"' in z.read("aasx/data.json")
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
    assert facts["attachments"] == 1 and facts["annotation_named"] == 0 and facts["suppl_relationships"] == 1  # 첨부 이름은 File 값의 이름(a.csv)이라 「annotation」 글자가 없다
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
