# 학습 번호로 등록(POST /train-runs/{id}/registration)의 순서 · 쓰기 0 · 거절 옮기기를 가짜 엔진 · 저장소 · DB 로 본다.
# 이 시험이 못 보는 것: 실제 엔진(스트림 · 머리글 · 오류 몸통의 진짜 모양) · 실제 저장소 · 실제 DB 제약. 그 겹은
# de.py 의 받기 · 잇기 어댑터를 가짜로 갈아 끼우므로 여기서 돌지 않는다(끝 시험과 통합 시험이 본다). AASX 읽기는 진짜 코드가 돈다.
import dataclasses
import hashlib

import pytest
from fastapi.testclient import TestClient

from app import main
from app.deploy_engine import ArtifactResult, EngineFailure, LinkResult
from app.errors import RegistrationError
from app.register import Deps
from app.settings import Settings
from tests.test_register import Spy, _make_aasx

HEADERS = {"X-Actor-User-Id": "7", "X-Model-Name": "%EB%AA%A8%EB%8D%B8", "X-Task-Type": "Classification"}
BUNDLE = b"bundle-bytes"


class TrainSpy(Spy):
    """호출 순서(calls)를 기록하는 가짜 어댑터 한 벌. tweak 은 받은 결과를 시험이 원하는 꼴로 바꾼다."""

    def __init__(self, aasx_path, *, verdict="passed", produced=None):
        super().__init__(aasx_path)
        self.calls, self.verdict, self.produced, self.tweak = [], verdict, produced, {}
        self.aasx_bytes = open(aasx_path, "rb").read()
        self.rows_error = None  # register_rows 가 낼 RegistrationError
        self.found = None  # find_registration_by_aas 가 돌려줄 값
        self.link_result = LinkResult(True)
        self.linked = []

    def fetch_artifact(self, job_id, kind, actor, dest):
        self.calls.append(f"fetch:{kind}")
        raw = self.aasx_bytes if kind == "aasx" else BUNDLE
        with open(dest, "wb") as f:
            f.write(raw)
        digest = hashlib.sha256(raw).hexdigest()
        res = ArtifactResult(True, sha256=digest, size=len(raw), claimed_sha256=digest, verdict=self.verdict,
                             produced_version_id=self.produced)
        return self.tweak.get(kind, lambda r: r)(res)

    def upload(self, path, key, content_type):
        self.calls.append("upload")
        super().upload(path, key, content_type)

    def register_rows(self, db_url, **kw):
        self.calls.append("rows")
        if self.rows_error:
            raise self.rows_error
        return super().register_rows(db_url, **kw)

    def find_by_aas(self, shell_id, label, content_hash=None):
        self.calls.append("find")
        self.find_args = (shell_id, label, content_hash)
        return self.found

    def link_produced(self, job_id, version_id, actor):
        self.calls.append("link")
        self.linked.append((job_id, version_id, actor))
        return self.link_result

    def prepare(self, version_id, actor):
        self.calls.append("prepare")
        return super().prepare(version_id, actor)

    def writes(self):
        return {"uploads": dict(self.uploads), "rows": list(self.rows), "linked": list(self.linked),
                "prepared": "prepare" in self.calls}


@pytest.fixture
def client(tmp_path):
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 100)

    def build(**kw):
        spy = TrainSpy(_make_aasx(tmp_path), **kw)
        main._state["deps"] = Deps(
            spy, spy, spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists,
            fetch_artifact=spy.fetch_artifact, link_produced=spy.link_produced, find_registration_by_aas=spy.find_by_aas,
        )
        return spy, TestClient(main.app)

    yield build
    main._state.clear()


def _post(c, job=31, **headers):
    return c.post(f"/train-runs/{job}/registration", headers=HEADERS | headers)


def _same_hash(version_hash):
    return {"ai_model_version_id": 2, "ai_model_id": 1, "aas_composition_id": 3, "aas_instance_id": 4,
            "ai_dataset_id": 8, "content_hash": version_hash}


_ORDER = ["fetch:aasx", "fetch:bundle", "upload", "upload", "rows"]


@pytest.mark.parametrize(
    "state,status,order",
    [
        ("created", 201, _ORDER + ["link", "prepare"]),
        ("resumed", 200, _ORDER + ["find", "link", "prepare"]),  # 같은 AAS 의 같은 묶음 판: 새 행 없이 잇는다
        ("conflict", 409, _ORDER + ["find"]),  # 같은 AAS 의 다른 묶음 판: 지금의 409 그대로, 잇기도 준비도 없음
    ],
)
def test_등록은_받기_저장소_행_잇기_준비_순서이고_이어하기는_새_행_없이_같은_순서로_간다(client, state, status, order):
    spy, c = client()
    if state != "created":
        spy.rows_error = RegistrationError(409, "registration.aas_already_registered", "중복")
        spy.found = _same_hash(hashlib.sha256(BUNDLE).hexdigest() if state == "resumed" else "f" * 64)
    r = _post(c)
    assert r.status_code == status
    assert spy.calls == order  # 잇기 앞에 준비가 있으면 빨강
    if state == "conflict":
        assert r.json()["error"]["code"] == "registration.aas_already_registered" and not spy.linked
        return
    assert r.json()["state"] == state and spy.linked == [(31, 2, 7)]
    assert len(spy.uploads) == 2 and all(k.startswith("sha256/") for k in spy.uploads)
    body = r.json()
    assert body["ai_model_version_id"] == 2 and body["prepare"] == {"job_id": 9, "status": "queued"}
    assert body["prepare_error"] is None and body["dataset"]["name"] == "urn:test:dataset:1"
    assert len(spy.rows) == (1 if state == "created" else 0)
    if state == "created":
        kw = spy.rows[0]
        assert (kw["name"], kw["task_type"]) == ("모델", "Classification") and kw["aas_identifier"] == "urn:test:shell:1"
        assert kw["bundle"].content_hash == hashlib.sha256(BUNDLE).hexdigest()


def test_이어하기_찾기는_받은_묶음의_해시를_함께_건넨다(client):
    spy, c = client()
    spy.rows_error = RegistrationError(409, "registration.aas_already_registered", "중복")
    spy.found = _same_hash(hashlib.sha256(BUNDLE).hexdigest())
    assert _post(c).status_code == 200
    assert spy.find_args == ("urn:test:shell:1", "2.1", hashlib.sha256(BUNDLE).hexdigest())  # 모델의 첫 판이 아니라 이 묶음의 판을 찾게


@pytest.mark.parametrize("verdict", ["passed", "not_set"])
def test_이미_이어진_학습은_쓰기_0이고_같은_판_번호를_200으로_준다(client, verdict):
    spy, c = client(verdict=verdict, produced=12)
    r = _post(c)
    assert r.status_code == 200
    assert r.json()["state"] == "already" and r.json()["ai_model_version_id"] == 12
    assert spy.calls == ["fetch:aasx"]  # 묶음도 받지 않는다
    assert spy.writes() == {"uploads": {}, "rows": [], "linked": [], "prepared": False}


@pytest.mark.parametrize("produced", [None, 5])
def test_문턱_미달은_쓰기_잇기_준비_0이고_409_reason_below_threshold(client, produced):
    spy, c = client(verdict="below_threshold", produced=produced)
    r = _post(c)
    assert r.status_code == 409
    assert r.json()["error"] == {"code": "registration.train_not_registrable", "message": "문턱 미달 학습은 등록하지 않는다",
                                 "retryable": False, "reason": "below_threshold"}
    assert spy.calls == ["fetch:aasx"]
    assert spy.writes() == {"uploads": {}, "rows": [], "linked": [], "prepared": False}


@pytest.mark.parametrize("produced", [None, 5])
@pytest.mark.parametrize("verdict", [None, "verdict_from_the_future"])
def test_판정_머리글이_없거나_모르는_값이면_쓰기_잇기_준비_0이고_409_reason_verdict_unknown(client, verdict, produced):
    spy, c = client(verdict=verdict, produced=produced)
    r = _post(c)
    assert r.status_code == 409
    assert r.json()["error"] == {"code": "registration.train_not_registrable", "message": "판정을 알 수 없는 학습은 등록하지 않는다",
                                 "retryable": False, "reason": "verdict_unknown"}
    assert spy.calls == ["fetch:aasx"]  # 묶음도 받지 않는다
    assert spy.writes() == {"uploads": {}, "rows": [], "linked": [], "prepared": False}


def _wrong_hash(res):
    return dataclasses.replace(res, claimed_sha256="0" * 64)


def _no_hash(res):
    return dataclasses.replace(res, claimed_sha256=None)


@pytest.mark.parametrize("kind,tweak", [("bundle", _wrong_hash), ("aasx", _wrong_hash), ("bundle", _no_hash)])
def test_받은_해시가_엔진_해시와_다르거나_없으면_502이고_쓰기_0(client, kind, tweak):
    spy, c = client()
    spy.tweak[kind] = tweak
    r = _post(c)
    assert (r.status_code, r.json()["error"]["code"], r.json()["error"]["retryable"]) == (
        502, "registration.artifact_hash_mismatch", False)
    assert spy.writes() == {"uploads": {}, "rows": [], "linked": [], "prepared": False}


def _fail(status, code, reason=None):
    return EngineFailure(status, code, reason)


@pytest.mark.parametrize(
    "stage,failure,status,code,retryable,reason",
    [
        ("fetch", _fail(404, "training.artifact_missing"), 404, "registration.train_artifact_missing", False, None),
        ("fetch", _fail(404, "training.artifact_gone"), 404, "registration.train_artifact_gone", False, None),
        ("fetch", _fail(404, "job.not_found"), 404, "registration.train_not_found", False, None),
        ("fetch", _fail(409, "training.not_registrable", "bundle_missing"), 409, "registration.train_not_registrable",
         False, "bundle_missing"),
        ("fetch", _fail(503, "engine.storage_unavailable"), 503, "registration.deploy_engine_unreachable", True, None),
        ("fetch", _fail(None, None), 503, "registration.deploy_engine_unreachable", True, None),
        ("fetch", _fail(500, "engine.internal_error"), 502, "registration.deploy_engine_rejected", False, None),
        ("link", _fail(409, "training.not_registrable", "already_linked"), 409, "registration.train_not_registrable",
         False, "already_linked"),
        ("link", _fail(404, "job.not_found"), 404, "registration.train_not_found", False, None),
        ("link", _fail(None, None), 503, "registration.deploy_engine_unreachable", True, None),
    ],
)
def test_엔진_오류는_낱말_상태_재시도_가능으로_옮기고_잇기가_거절되면_준비를_부르지_않는다(
    client, stage, failure, status, code, retryable, reason
):
    spy, c = client()
    if stage == "fetch":
        main._state["deps"] = dataclasses.replace(
            main._state["deps"], fetch_artifact=lambda *a: ArtifactResult(False, failure=failure))
    else:
        spy.link_result = LinkResult(False, failure)
    r = _post(c)
    err = r.json()["error"]
    assert r.status_code == status and err["code"] == code and err["retryable"] is retryable
    assert err.get("reason") == reason
    assert ("Retry-After" in r.headers or "retry-after" in r.headers) is retryable
    assert "prepare" not in spy.calls
    if stage == "fetch":
        assert spy.writes() == {"uploads": {}, "rows": [], "linked": [], "prepared": False}
    else:
        assert len(spy.rows) == 1  # 행은 두고(다시 누르면 이어서 잇는다), 준비만 부르지 않는다


# ── 그 학습의 데이터셋 이어받기(0278) — 가짜 이음. 진짜 행 · 엔진이 보는 칸은 tests/integration/test_train_register_db.py 가 본다
_ENTRY = {"state": "linked", "legacy_dataset_id": 1, "dataset_build_id": 12, "ai_ready_dataset_id": 13, "storage_object_id": 14}


def _wire_inherit(spy, error=None):
    """client 가 만든 Deps 에 이어받기 · 실패 표시를 단다. 부른 인자는 (asked, marked)."""
    asked, marked = [], []

    def inherit(job_id, version_id):
        spy.calls.append("inherit")
        asked.append((job_id, version_id))
        if error:
            raise error
        return _ENTRY

    main._state["deps"] = dataclasses.replace(
        main._state["deps"], inherit_training_dataset=inherit, mark_link_failed=marked.append)
    return asked, marked


@pytest.mark.parametrize("state", ["created", "resumed"])
def test_학습_결과_판은_엔진_잇기_전에_그_학습의_데이터셋을_이어받고_응답에_싣는다(client, state):
    spy, c = client()
    if state == "resumed":
        spy.rows_error = RegistrationError(409, "registration.aas_already_registered", "중복")
        spy.found = _same_hash(hashlib.sha256(BUNDLE).hexdigest())
    asked, marked = _wire_inherit(spy)
    body = _post(c).json()
    assert body["training_dataset"] == _ENTRY and asked == [(31, 2)] and marked == []
    assert spy.calls[-3:] == ["inherit", "link", "prepare"]  # 잇기 뒤에 두면 답만 끊긴 학습은 영영 못 이어받는다


def test_이어받기가_실패해도_등록은_201_link_failed_이고_표시를_남기며_로그에_값이_없다(client, caplog):
    spy, c = client()
    asked, marked = _wire_inherit(spy, RuntimeError("비밀 값"))
    r = _post(c)
    assert r.status_code == 201 and r.json()["training_dataset"] == {"state": "link_failed"}
    assert asked == [(31, 2)] and marked == [2] and spy.calls[-2:] == ["link", "prepare"]
    assert "RuntimeError" in caplog.text and "비밀 값" not in caplog.text


def test_이미_이어진_학습은_이어받기도_부르지_않고_배선이_없으면_not_wired(client):
    spy, c = client(produced=12)
    asked, _ = _wire_inherit(spy)
    assert _post(c).json()["training_dataset"] is None and asked == []
    _, c = client()
    assert _post(c).json()["training_dataset"] == {"state": "not_linked", "reason": "not_wired"}


def test_get_deps_의_이어받기_람다는_접속_문자열_학습_번호_판_번호를_넘긴다(monkeypatch):
    from app import db_training_dataset

    calls = []
    monkeypatch.setattr(db_training_dataset, "inherit_from_train_run", lambda *a: calls.append(a) or _ENTRY)
    main._state.clear()
    main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 1)
    try:
        assert main.get_deps().inherit_training_dataset(31, 7) == _ENTRY
    finally:
        main._state.clear()
    assert calls == [("postgresql://x", 31, 7)]


def test_학습_결과를_등록한_답의_데이터셋_이름도_저장된_이름이다(client):
    spy, c = client()
    write = spy.register_rows
    main._state["deps"] = dataclasses.replace(
        main._state["deps"], register_rows=lambda url, **kw: dataclasses.replace(write(url, **kw), dataset_name="먼저 등록한 이름"))
    assert _post(c).json()["dataset"]["name"] == "먼저 등록한 이름"
