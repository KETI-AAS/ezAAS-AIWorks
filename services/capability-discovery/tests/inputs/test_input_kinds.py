# connect-de input-files 의 시험을 capability-discovery 로 옮겼다(라우터 app/inputs).
import asyncio
import hashlib
import os
from pathlib import Path
from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient

from app.inputs import db
from app.inputs import routes as main
from app.main import app as service_app
from app.inputs.db import upsert_input_object as real_upsert  # setup() 이 db.upsert_input_object 를 가짜로 바꾸기 전에 쥔다
from app.inputs.kinds import HEAD_BYTES, detect
from tests.inputs import media
from tests.inputs.test_inference_inputs import FakeStore, env, setup  # noqa: F401  (env 는 픽스처)

H = {"X-Actor-User-Id": "42", "Content-Type": "application/x-zqx"}  # 머리글 형식은 거짓이어도 무시된다
SAMPLES = Path(__file__).resolve().parents[4] / "frontend" / "dev-data" / "samples"


def post(data, name, headers=None):
    h = {**H, **({"X-File-Name": quote(name)} if name is not None else {}), **(headers or {})}
    return TestClient(service_app).post("/inference-inputs", content=data, headers=h)


def test_열한_꼴의_진짜_바이트는_201이고_저장_형식은_서버가_본_값이다(env, monkeypatch):
    cases = [
        (media.png(), "a.png", "image/png"), (media.jpeg(), "a.JPG", "image/jpeg"), (media.jpeg(), "a.jpeg", "image/jpeg"),
        (media.gif(), "a.gif", "image/gif"), (media.bmp(), "a.bmp", "image/bmp"), (media.webp(), "a.webp", "image/webp"),
        (media.wav(), "a.wav", "audio/wav"), (media.mp3_id3(), "a.mp3", "audio/mpeg"), (media.mp3_frame(), "a.mp3", "audio/mpeg"),
        (media.flac(), "a.flac", "audio/flac"), (media.ogg(), "a.ogg", "audio/ogg"), (media.m4a(), "a.m4a", "audio/mp4"),
        (media.csv_ko(), "표.csv", "text/csv"), (media.png(), None, "image/png"),
        (b"ID3,\xea\xb0\x92\n1,2\n", "ID3.csv", "text/csv"),  # 첫 칸이 ID3 인 CSV 는 MP3 가 아니다
    ]
    for data, name, mime in cases:
        store = FakeStore()
        calls = setup(monkeypatch, store)
        r = post(data, name)
        assert r.status_code == 201, (name, r.text)
        assert store.uploaded == [(f"sha256/{hashlib.sha256(data).hexdigest()}", data, mime)], name
        assert calls[0]["content_type"] == mime, name
        assert calls[0]["file_name"] == (name or "upload")
    # 재사용 길(이미 있던 행): content_type 을 서버 값으로 맞추는 UPDATE 가 나간다. 새 행 길에서는 안 나간다.
    for insert_row, reused in [(None, True), ((9,), False)]:
        stmts = []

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

            def execute(self, sql, params=(), _row=insert_row):
                stmts.append((" ".join(sql.split()), params))
                return Cur(_row if sql.lstrip().startswith("INSERT INTO storage_object") else (7,))

        monkeypatch.setattr(db.psycopg, "connect", lambda *a, **kw: Conn())
        got = real_upsert("postgresql://x", bucket="b", key="k", content_hash="h", size_bytes=1,
                                     file_name="a.png", content_type="image/png", actor_id=42)
        sets = [p for s, p in stmts if s.startswith("UPDATE storage_object SET content_type")]
        assert got == ((7 if reused else 9), reused)
        assert sets == ([("image/png", 7, "image/png")] if reused else [])


def asgi_post(chunks, name):
    """TestClient 가 못 보는 것을 보려고 앱을 직접 부른다: 앱이 receive 를 몇 번 불렀나."""
    recv = {"n": 0}
    sent = []

    async def receive():
        i = recv["n"]
        recv["n"] += 1
        if i < len(chunks):
            return {"type": "http.request", "body": chunks[i], "more_body": i < len(chunks) - 1}
        return {"type": "http.disconnect"}

    async def send(m):
        sent.append(m)

    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "POST", "scheme": "http",
             "path": "/inference-inputs", "raw_path": b"/inference-inputs", "query_string": b"", "root_path": "",
             "headers": [(b"x-actor-user-id", b"42"), (b"x-file-name", quote(name).encode())],
             "client": ("127.0.0.1", 1), "server": ("test", 80)}
    asyncio.run(service_app(scope, receive, send))
    status = next(m["status"] for m in sent if m["type"] == "http.response.start")
    return status, recv["n"]


def test_견본_파일은_그대로_올라간다(env, monkeypatch):
    monkeypatch.setenv("REGISTRY_INPUT_MAX_BYTES", "500000000")
    for fname, mime in [("squeezenet-image-classification.png", "image/png"), ("silero-voice-activity.wav", "audio/wav"),
                        ("predictive-maintenance-9000.csv", "text/csv")]:
        if not (SAMPLES / fname).exists():  # 공통 front 에는 connect-de 의 견본 파일(frontend/dev-data)을 들이지 않았다
            pytest.skip("frontend/dev-data/samples 견본 파일이 없다")
        data = (SAMPLES / fname).read_bytes()
        store = FakeStore()
        setup(monkeypatch, store)
        r = post(data, fname)
        assert r.status_code == 201, (fname, r.text)
        assert store.uploaded[0][1] == data and store.uploaded[0][2] == mime


def test_목록_밖은_415이고_저장소도_DB도_부르지_않는다(env, monkeypatch):
    bad = [
        (b"MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xff\xff", "a.exe"), (b"MZ\x90\x00\x03\x00", "a.png"), (b"MZ\x90\x00\x03\x00", "a.csv"),
        (b"hello world\n", "upload"), (b"hello world\n", None),  # 글자 파일은 이름에 .csv 가 있어야 한다
        (b"x" * 12, "a.png"), (media.avi(), "a.wav"), (b"\xff\xf1\x50\x80" + b"\x00" * 20, "a.mp3"),  # AAC 머리는 MP3 가 아니다
        (b"II*\x00\x08\x00\x00\x00" + b"\x00" * 20, "a.tif"), (b"\xff\xfe" + "가".encode("utf-16-le"), "a.csv"),
    ]
    for data, name in bad:
        store = FakeStore()
        calls = setup(monkeypatch, store)
        r = post(data, name)
        assert r.status_code == 415 and r.json()["error"] == {
            "code": "input.unsupported_type", "message": "받지 않는 파일 형식이다(이미지 · 소리 · CSV 만, CSV 는 UTF-8 이어야 한다)", "retryable": False,
        }, name
        assert store.uploaded == [] and store.touched == 0 and calls == [], name


def test_이름의_확장자가_꼴과_다르면_415(env, monkeypatch):
    for data, name in [(media.png(), "a.exe"), (media.wav(), "a.png"), (media.png(), "a.PNG.exe"), (media.csv_ko(), "a.png"), (media.png(), "a.csv"),
                       (media.mp3_id3(), "a.csv"), (media.mp3_frame(), "a.csv"), ("이름,값\n".encode("cp949"), "a.csv")]:  # 진짜 MP3 · CP949 는 .csv 이름으로 통과 못 함
        store = FakeStore()
        calls = setup(monkeypatch, store)
        r = post(data, name)
        assert r.status_code == 415 and r.json()["error"]["code"] == "input.unsupported_type", name
        assert store.uploaded == [] and store.touched == 0 and calls == [], name
    # 이름이 없거나 점으로 끝나면 이름 검사는 건너뛴다
    for name in (None, "scan", "scan."):
        setup(monkeypatch, FakeStore())
        assert post(media.png(), name).status_code == 201, name


def test_순서_빈_파일_400_상한_413_뒤에_415이고_4096바이트_경계가_맞다(env, monkeypatch):
    monkeypatch.setenv("REGISTRY_INPUT_MAX_BYTES", "100000")
    store = FakeStore(present=True)  # 키가 이미 있어도 나쁜 꼴은 415, 좋은 꼴은 서버 값이 DB 로 간다
    calls = setup(monkeypatch, store)
    assert post(b"", "a.png").json()["error"]["code"] == "input.empty"
    assert post(b"y" * 100001, "a.png").json()["error"]["code"] == "input.too_large"  # 선언 크기가 먼저
    assert post(b"MZ" + b"y" * 9000, "a.png").status_code == 415 and calls == []
    # 거절된 큰 본문도 끝까지 읽어 버린 뒤 415(일찍 답하면 브라우저 → 중계가 연결 끊김으로 본다). 임시 파일에는 4096 바이트를 넘게 안 쌓인다.
    kept, real_unlink = [], os.unlink
    monkeypatch.setattr(main.os, "unlink", lambda path: (kept.append(os.path.getsize(path)), real_unlink(path))[1])
    chunks = [b"MZ" + b"y" * 3998] + [b"y" * 4000] * 19  # 80,000 바이트, 상한 안
    status, receives = asgi_post(chunks, "a.png")
    assert status == 415 and receives >= len(chunks) and kept and max(kept) <= HEAD_BYTES and calls == []
    status, receives = asgi_post([b"MZ" + b"y" * 3998] + [b"y" * 4000] * 29, "a.png")  # 상한(100,000)을 넘기면 읽다가 413
    assert status == 413 and receives < 31
    ok = media.png() + b"\x00" * 6000  # 앞 4096 바이트에서 판정(끝까지 가면 판정이 끝에서 일어난 것)
    assert post(ok, "a.png").status_code == 201 and calls[-1]["content_type"] == "image/png" and store.uploaded == []
    # 한글 CSV 의 글자가 4096 바이트 경계에서 잘려도 통과, 경계 뒤가 깨진 UTF-8 이면 거절(경계 안이면 즉시)
    cut = ("x" * (HEAD_BYTES - 1) + "가나다\n").encode()
    assert post(cut, "k.csv").status_code == 201
    assert post(("x" * 10).encode() + b"\xff\xfe" + b"x" * 20, "k.csv").status_code == 415
    assert post(b"x" * 20 + b"\xe4\xb8", "k.csv").status_code == 415  # 파일이 끝났는데 글자가 덜 끝남


def test_가려지지_않는_꼴은_문서대로_다루어진다():
    d = lambda b, ext="": detect(b, ext, complete=True)  # noqa: E731
    assert d(media.avi()) is None and d(media.webp()).name == "webp" and d(media.wav()).name == "wav"
    assert d(b"\xff\xf1\x50\x80\x00") is None  # AAC(ADTS)
    assert d(b"junk" + media.mp3_frame()) is None  # 앞에 쓰레기가 있는 MP3 는 못 가린다
    assert d(b"ID3\x04\x00\x00\x00\x00\x00\x00fLaC").name == "mp3"  # ID3 로 시작하는 FLAC 은 MP3 로 보인다
    assert d(b"II*\x00\x08\x00\x00\x00" + b"\x00" * 20) is None and d(b"MM\x00*" + b"\x00" * 20) is None  # TIFF 는 목록에 없다
    iso = bytearray(media.m4a()); iso[8:12] = b"isom"
    assert d(bytes(iso)) is None and d(media.m4a()).name == "m4a"  # 상표 isom · mp42 는 거절
    assert d(b"a,b\n1,2\n", "csv").name == "csv" and d(b"a,b\n1,2\n", "") is None and d(b"a,b\n", "txt") is None
