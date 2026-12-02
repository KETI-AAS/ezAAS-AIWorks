# 로그 꼴 · 요청 ID · 감사 허용 목록. 가짜 저장소 · 가짜 DB 연결이라 실제 audit_log 행은 못 본다(model-registry 의 pg 시험이 본다).
import io
import json
import logging
import uuid

import pytest
from fastapi.testclient import TestClient

from app import audit, db, main
from app.logsetup import _JsonFormatter, current_request_id, request_id_var
from app.request_id import RequestIdApp
from tests import media
from tests.test_inference_inputs import FakeStore, H, env  # noqa: F401  (env 는 픽스처)

KEYS = ["ts", "level", "service", "logger", "trace_id", "job", "event", "msg"]


def _capture(name: str) -> tuple[logging.Logger, io.StringIO]:
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(_JsonFormatter("input-files"))
    lg = logging.getLogger(name)
    lg.handlers, lg.propagate = [handler], False
    lg.setLevel(logging.INFO)
    return lg, stream


def test_한_레코드는_JSON_한_줄이고_아홉_키가_순서대로_나가며_줄바꿈이_줄을_쪼개지_못한다():
    lg, stream = _capture("input-files.t1")
    lg.info("upload_done size=7\r\n가짜줄" + chr(0x2028) + "또" + chr(0x85))
    try:
        raise ValueError("값 든 글\n둘째 줄")
    except ValueError:
        lg.exception("save_failed code=x")
    lines = stream.getvalue().splitlines()  # splitlines 는 U+0085 · U+2028 에서도 나눈다 — 한 줄로 나가야 한다
    assert len(lines) == 2
    first, second = (json.loads(line) for line in lines)
    assert list(first) == KEYS and list(second) == KEYS + ["exc"]
    assert (first["service"], first["job"], first["trace_id"], first["level"]) == ("input-files", "-", "-", "INFO")
    assert first["event"] == "upload_done" and first["msg"].startswith("upload_done size=7\r\n")
    assert second["event"] == "save_failed" and second["level"] == "ERROR"
    assert "Traceback" in second["exc"] and "ValueError" in second["exc"]
    assert first["ts"].endswith("Z") and "." in first["ts"]


def test_요청_ID는_맞는_UUID면_소문자로_받고_틀리면_새로_만들며_응답_머리글과_로그_trace_id가_같다():
    lg, stream = _capture("input-files.t2")
    probe = RequestIdApp()

    @probe.get("/p")
    def _p():
        lg.info("probe_seen")
        return {"rid": request_id_var.get()}

    @probe.get("/boom")
    def _boom():
        raise RuntimeError("x")

    good = str(uuid.uuid4())
    with TestClient(probe, raise_server_exceptions=False) as c:
        r = c.get("/p", headers={"X-Request-ID": good.upper()})
        assert r.headers["x-request-id"] == good and r.json()["rid"] == good
        assert json.loads(stream.getvalue().splitlines()[-1])["trace_id"] == good
        assert c.get("/p", headers={"X-Trace-Id": good}).headers["x-request-id"] == good
        for bad in ("abc", good + "\n", "{" + good[:-1] + "}", good.replace("-", "_", 1), good[:-1] + "٣"):
            r = c.get("/p", headers={"X-Request-ID": bad.encode("utf-8")})
            new = r.headers["x-request-id"]
            assert new != good and str(uuid.UUID(new)) == new == r.json()["rid"], bad
        boom = c.get("/boom", headers={"X-Request-ID": good})  # 처리 못 한 예외의 500 에도 머리글이 붙는다
        assert boom.status_code == 500 and boom.headers["x-request-id"] == good
    assert request_id_var.get() == "-"  # 요청이 끝나면 풀린다


def test_올리기_길의_DB_부름까지_요청_ID가_따라가고_감사_한_행이_같은_연결에서_쓰인다(env, monkeypatch):  # noqa: F811
    seen = []

    class Cur:
        def __init__(self, row):
            self.row = row

        def fetchone(self):
            return self.row

    class Conn:
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def execute(self, sql, params=()):
            seen.append((sql.split()[0] + " " + sql.split()[2], params, current_request_id()))
            return Cur((7,))

    monkeypatch.setattr(db.psycopg, "connect", lambda *a, **kw: Conn())
    main._state["store"] = FakeStore()
    rid = str(uuid.uuid4())
    r = TestClient(main.app).post("/inference-inputs", content=media.png(), headers={**H, "X-Request-ID": rid})
    assert r.status_code == 201 and r.headers["x-request-id"] == rid
    (insert_obj, insert_audit) = seen  # 같은 연결(트랜잭션)에서 행 → 감사 순서
    assert insert_obj[0] == "INSERT storage_object" and insert_audit[0] == "INSERT audit_log"
    assert insert_audit[2] == rid  # 스레드풀 안에서도 번호가 보인다
    actor, action, table, target, request_id, detail = insert_audit[1]
    assert (actor, action, table, target, request_id) == (42, "input.upload", "storage_object", 7, rid)
    assert detail.obj == {"reused": False, "size_bytes": len(media.png())}  # 파일 이름 · 해시 없음


def test_감사_detail은_허용_낱말만_받고_밖의_키_값은_ValueError():
    audit._checked({"reused": True, "size_bytes": 50})
    for bad in ({"file_name": "a.png"}, {"reused": "파일 이름.png"}, {"size_bytes": "A" * 41}, {"size_bytes": [1]},
                {"reused": "x\ny"}):
        with pytest.raises(ValueError):
            audit._checked(bad)
