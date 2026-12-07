"""끝 시험(e2e)용 가짜 Hub(카드 0155). 진짜 Hub 에 닿지 않는다 — 127.0.0.1 의 한 포트에서 Hub 의 두 길만 흉내 낸다.

  POST <앞머리>/login                                   몸 {id, pw} → HTTP 200 {result: ok, data: {...}} (실패도 HTTP 200 + result error — 진짜 Hub 와 같은 꼴)
  POST <앞머리>/basyx/instance/download?format=aasx     Authorization: Bearer <data JSON> · 몸 {name, source: db, model_key} → AASX 바이트

받기가 주는 AASX(진짜 Hub 와 같은 꼴 — 카드 0156 2-1): --aasx 로 준 파일의 AAS 자료(우리 읽기 aasx.read_environment)를 받을 때마다 셸 id 에 꼬리를 붙여
새로 묶는다. 첨부는 `aasx/files/<이름>` 에 두고 File 값을 그 경로로 바꾼다 — 첨부는 (1) 원본 zip 안에서 File 값이 가리키는 파일 · (2) --annotation 을 주면
AnnotationFile 값의 이름으로 그 CSV · (3) --attach 이름[=파일] · (4) --dup 이름(같은 이름을 다른 폴더에도 한 번 더 둔다 — 이름이 겹침). 첨부마다 명세 부분에서
aas-suppl 관계를 단다. --stored-name 이름 을 주면 그 첨부는 진짜 Hub 의 인스턴스 첨부처럼 `aasx/files/<32자 16진>_<이름>` 에 둔다(카드 0235 — 나머지는 원래 이름). 첨부가 하나도 없으면 시작하지 않는다. 등록 서비스는 이 AASX 를 저장하지 않고 첨부만 꺼낸다.
시험이 고르는 모드(앞머리와 상관없는 길):
  POST /__e2e/mode  {"login": "ok"|"error", "download": "ok"|"big"|"drop"|"error500", "big_bytes": n}
      big: Content-Length 를 big_bytes(기본 10^12)로 알리고 몇 바이트 뒤 끊는다 → 등록 서비스의 AASX 상한(413)
      drop: 응답 없이 연결을 닫는다 → 등록 서비스의 「Hub 에 닿지 못했다」(503)
  POST /__e2e/reset  로그인 · 받기 셈과 마지막 AASX 를 비운다
  GET  /__e2e/last  마지막으로 준 AASX 의 {sha256, size_bytes, entries, attachments: [{path, size_bytes}], suppl_relationships, shell_id, logins, downloads, served}
로그인 id · 비밀번호는 이 가짜만의 시험 값(환경 변수 E2E_FAKE_HUB_ID · E2E_FAKE_HUB_PW, 기본 e2e-fake-id · e2e-fake-pw)이다 — 진짜 계정이 아니다.
pytest 가 모으지 않는 이름이다(test_ 로 시작하지 않음).
쓰는 법: .venv/Scripts/python.exe -m tests.e2e_fake_hub --aasx <파일> [--port 18190] [--prefix /api] [--annotation <csv|default>] [--attach 이름[=파일]]... [--dup 이름]... [--stored-name 이름]...
출력: 뜨면 한 줄 JSON {"fake_hub": "<주소>", "attachments": n}. 받기마다 한 줄(키 · 바이트 · sha256 · 첨부 수).
"""
import argparse
import hashlib
import io
import json
import os
import posixpath
import sys
import threading
import time
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from xml.sax.saxutils import quoteattr

from app import aasx, dataset, nameplate

AASX_TYPE = "application/asset-administration-shell-package+xml"
REL = "http://admin-shell.io/aasx/relationships/"
DEFAULT_ANNOTATION = (
    "column_name,role,data_type,unit,description,categories\n"
    "air_temperature_k,X,float,K,air temperature,\n"
    "machine_failure,Y,int,,machine failure flag,0|1\n"
)
_TYPES = {"csv": "text/csv", "json": "application/json", "xml": "application/xml", "rels": "application/vnd.openxmlformats-package.relationships+xml",
          "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "png": "image/png", "pdf": "application/pdf", "txt": "text/plain"}


def _walk_files(node, out: list) -> None:
    if isinstance(node, dict):
        if node.get("modelType") == "File":
            out.append(node)
        for v in node.values():
            _walk_files(v, out)
    elif isinstance(node, list):
        for v in node:
            _walk_files(v, out)


def _dataset_submodel(env: dict) -> dict:
    found = nameplate.find_submodel(env, semantic_ids=dataset.DATASET_SEMANTIC_IDS, id_shorts=dataset.DATASET_ID_SHORTS,
                                    missing_code="fake_hub.dataset_missing", label="데이터셋")
    return next(sm for sm in env["submodels"] if sm.get("id") == found["id"])


def _rels(items: list[tuple[str, str, str]]) -> str:
    body = "".join(f"<Relationship Type={quoteattr(t)} Target={quoteattr(target)} Id={quoteattr(rid)}/>" for t, target, rid in items)
    return f'<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{body}</Relationships>'


def _content_types(parts: list[str]) -> str:
    exts = sorted({posixpath.splitext(p)[1].lstrip(".").lower() for p in parts} - {""})
    defaults = "".join(f"<Default Extension={quoteattr(e)} ContentType={quoteattr(_TYPES.get(e, 'application/octet-stream'))}/>" for e in exts)
    return ('<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            f'{defaults}<Override PartName="/aasx/aasx-origin" ContentType="text/plain"/></Types>')


def _base(value: str) -> str:
    return posixpath.basename((value or "").strip().replace("\\", "/"))


def stored_name(name: str) -> str:
    """진짜 Hub 의 인스턴스 첨부 디스크 이름 꼴 `<32자 소문자 16진>_<원래 이름>`(Hub aasInstanceModule.py 598 은 uuid4().hex).
    시험이 되풀이되게 16진은 이름에서 정한다 — md5 는 보안 용도가 아니라 32자 16진을 얻으려는 것이다."""
    return f"{hashlib.md5(name.encode('utf-8')).hexdigest()}_{name}"


class Package:
    """원본 AASX 에서 셸 자료 · 첨부를 한 번 읽어 두고, 받을 때마다 새 셸 id 로 묶는다(File 값은 첨부가 있으면 /aasx/files/<zip 안 이름> 으로 바꾼다).
    stored 에 든 이름은 진짜 Hub 의 인스턴스 첨부처럼 zip 안 이름이 stored_name(이름) 이다(카드 0235) — 나머지는 원래 이름(Hub 의 모델 · 서브모델 첨부 꼴)."""

    def __init__(self, src: str, annotation: bytes | None = None, attach: dict[str, bytes] | None = None, dup: list[str] | None = None,
                 stored: list[str] | None = None):
        self.env = aasx.read_environment(src)["environment"]
        self.attachments: dict[str, bytes] = {}  # 이름(basename) → 바이트. Hub 안에서는 aasx/files/<zip 안 이름>
        self.dups = list(dup or [])
        self.stored = set(stored or [])
        files: list[dict] = []
        _walk_files(self.env, files)
        if annotation is not None:  # AnnotationFile 값의 이름으로 그 CSV 를 둔다 — 원본이 가리키던 표는 쓰지 않는다
            notes: list[dict] = []
            _walk_files(_dataset_submodel(self.env), notes)
            named = [_base(f.get("value")) for f in notes if f.get("idShort") == "AnnotationFile"]
            named = [n for n in named if n and n.lower() not in ("-", "none", "null")]
            if not named:
                raise SystemExit("--annotation 을 줬지만 --aasx 의 데이터셋 서브모델에 값이 있는 AnnotationFile(File) 요소가 없다")
            self.attachments[named[0]] = annotation
        with zipfile.ZipFile(src) as z:
            names = {n.lstrip("/"): n for n in z.namelist()}
            for f in files:
                value = (f.get("value") or "").strip()
                path = posixpath.normpath(value.lstrip("/")) if value else ""
                if path and path in names and not path.startswith("_rels") and _base(path) not in self.attachments:
                    self.attachments[_base(path)] = z.read(names[path])
        self.attachments.update(attach or {})
        if not self.attachments:
            raise SystemExit("--aasx 의 File 값이 가리키는 첨부가 zip 안에 하나도 없다 — --annotation <csv> 또는 --attach 이름 으로 하나를 넣는다")
        missing = sorted(self.stored - set(self.attachments))
        if missing:
            raise SystemExit(f"--stored-name 의 이름이 첨부에 없다: {', '.join(missing)}")

    def zip_name(self, name: str) -> str:
        return stored_name(name) if name in self.stored else name

    def _parts(self) -> dict[str, bytes]:
        parts = {f"aasx/files/{self.zip_name(n)}": d for n, d in self.attachments.items()}
        for n in self.dups:  # 같은 이름이 둘 — 등록 서비스는 이 이름을 짝 맞추지 않는다
            parts[f"aasx/files/dup/{n}"] = self.attachments.get(n, b"dup")
        return parts

    def build(self, tail: str) -> tuple[bytes, str]:
        env = json.loads(json.dumps(self.env))
        shell = env["assetAdministrationShells"][0]
        shell["id"] = f"{shell['id']}-{tail}"
        rewritten: list[dict] = []
        _walk_files(env, rewritten)
        for f in rewritten:  # 진짜 Hub 처럼: 첨부가 있는 File 값은 /aasx/files/<zip 안 이름> 으로
            if _base(f.get("value")) in self.attachments:
                f["value"] = "/aasx/files/" + self.zip_name(_base(f["value"]))
        parts = self._parts()
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("[Content_Types].xml", _content_types(["aasx/aasx-origin", "aasx/data.json", *parts]))
            z.writestr("_rels/.rels", _rels([(REL + "aasx-origin", "/aasx/aasx-origin", "R1")]))
            z.writestr("aasx/aasx-origin", "Intentionally empty.")
            z.writestr("aasx/_rels/aasx-origin.rels", _rels([(REL + "aas-spec", "/aasx/data.json", "R2")]))
            z.writestr("aasx/data.json", json.dumps(env, ensure_ascii=False))
            z.writestr("aasx/_rels/data.json.rels",
                       _rels([(REL + "aas-suppl", "/" + p, f"S{i}") for i, p in enumerate(parts, start=1)]))
            for p, data in parts.items():
                z.writestr(p, data)
        return buf.getvalue(), shell["id"]


class _Server(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):  # drop 모드로 끊은 연결 등 — 까닭 이름 한 줄만(값 없음)
        print(json.dumps({"fake_hub_error": type(sys.exc_info()[1]).__name__}), file=sys.stderr, flush=True)


class FakeHub:
    def __init__(self, package: Package, *, port: int = 0, prefix: str = "", login_id: str = "e2e-fake-id", login_pw: str = "e2e-fake-pw", echo: bool = False):
        self.package, self.prefix, self.echo = package, prefix.rstrip("/"), echo
        self.login_id, self.login_pw = login_id, login_pw
        self.mode = {"login": "ok", "download": "ok", "big_bytes": 10**12}
        self.tokens: set[str] = set()
        self.last: dict = {}
        self.logins = self.downloads = 0
        self.served = 0  # 200 으로 AASX 를 준 수(토큰 만료 401 · 실패 모드는 세지 않음)
        self._lock = threading.Lock()
        hub = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *_a):
                pass

            def _send(self, status: int, body: bytes, ctype: str = "application/json", length: int | None = None):
                self.send_response(status)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(body) if length is None else length))
                self.send_header("Connection", "close")
                self.end_headers()
                self.wfile.write(body)
                self.close_connection = True

            def _json(self, status: int, obj) -> None:
                self._send(status, json.dumps(obj, ensure_ascii=False).encode())

            def _body(self) -> dict:
                raw = self.rfile.read(int(self.headers.get("Content-Length") or 0))
                try:
                    return json.loads(raw or b"{}")
                except ValueError:
                    return {}

            def do_GET(self):
                if self.path == "/__e2e/last":
                    with hub._lock:
                        return self._json(200, {**hub.last, "logins": hub.logins, "downloads": hub.downloads, "served": hub.served})
                return self._json(404, {})

            def do_POST(self):
                body = self._body()
                path, _, query = self.path.partition("?")
                if path == "/__e2e/mode":
                    with hub._lock:
                        hub.mode.update({k: v for k, v in body.items() if k in hub.mode})
                        if body.get("login") == "error":
                            hub.tokens.clear()  # 이미 받은 토큰도 무르게 — 등록 서비스는 401 뒤 다시 로그인하다 실패한다
                        return self._json(200, dict(hub.mode))
                if path == "/__e2e/reset":  # 로그인 · 받기 셈을 0 으로 — 「Hub 에 닿지 않음」 을 보기 전에
                    with hub._lock:
                        hub.logins = hub.downloads = 0
                        hub.served = 0
                        hub.last = {}
                    return self._json(200, {"logins": 0, "downloads": 0})
                if not path.startswith(hub.prefix):
                    return self._json(404, {})
                path = path[len(hub.prefix):]
                if path == "/login":
                    with hub._lock:
                        hub.logins += 1
                        ok = hub.mode["login"] == "ok" and body.get("id") == hub.login_id and body.get("pw") == hub.login_pw
                        if not ok:
                            return self._json(200, {"result": "error", "msg": "가짜 Hub 로그인 거절", "data": ""})
                        data = {"target": "fake-hub", "payload": {"jwt_access_token": f"fake.jwt.{hub.logins}"}}
                        hub.tokens.add("Bearer " + json.dumps(data, ensure_ascii=True, separators=(",", ":")))
                    return self._json(200, {"result": "ok", "msg": "", "data": data})
                if path == "/basyx/instance/download":
                    with hub._lock:
                        hub.downloads += 1
                        authorized = self.headers.get("Authorization", "") in hub.tokens
                        mode = dict(hub.mode)
                    if not authorized:
                        return self._json(401, {"detail": "Validity of the token has expired"})
                    if query != "format=aasx" or body.get("source") != "db" or not str(body.get("model_key", "")).isdigit():
                        return self._json(400, {"result": "error", "msg": "가짜 Hub: 받기 몸 꼴이 다르다"})
                    if mode["download"] == "drop":
                        self.close_connection = True
                        self.connection.close()
                        return None
                    if mode["download"] == "error500":
                        return self._json(500, {"result": "error", "msg": "가짜 Hub 내부 오류"})
                    if mode["download"] == "big":
                        return self._send(200, b"PK" * 512, AASX_TYPE, length=int(mode["big_bytes"]))
                    data, shell_id = hub.package.build(time.strftime("%Y%m%d%H%M%S") + f"-{hub.downloads}")
                    facts = describe(data)
                    with hub._lock:
                        hub.last = {**facts, "shell_id": shell_id, "model_key": str(body["model_key"])}
                        hub.served += 1
                    if hub.echo:
                        print(json.dumps({"download": body["model_key"], "size_bytes": facts["size_bytes"], "sha256": facts["sha256"],
                                          "attachments": len(facts["attachments"])}), flush=True)
                    return self._send(200, data, AASX_TYPE)
                return self._json(404, {})

        self.server = _Server(("127.0.0.1", port), Handler)

    @property
    def root(self) -> str:
        """앞머리 없는 주소 — 시험 모드 길(/__e2e/...)은 여기에 붙는다."""
        return f"http://127.0.0.1:{self.server.server_address[1]}"

    @property
    def base(self) -> str:
        """등록 서비스의 AAS_HUB_BASE_URL 로 줄 주소(앞머리 포함)."""
        return self.root + self.prefix

    def start_thread(self) -> "FakeHub":
        threading.Thread(target=self.server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True).start()
        return self

    def close(self) -> None:
        self.server.shutdown()
        self.server.server_close()


def describe(data: bytes) -> dict:
    """AASX 바이트의 셈만(값은 싣지 않는다): sha256 · 크기 · 항목 수 · aasx/files 아래 첨부 · aas-suppl 관계 수."""
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        infos = z.infolist()
        suppl = 0
        for i in infos:
            if i.filename.endswith(".rels"):
                suppl += z.read(i).decode("utf-8", "replace").count("relationships/aas-suppl")
        files = [{"path": i.filename, "size_bytes": i.file_size} for i in infos if i.filename.lstrip("/").startswith("aasx/files/")]
    return {"sha256": hashlib.sha256(data).hexdigest(), "size_bytes": len(data), "entries": len(infos),
            "attachments": files, "suppl_relationships": suppl}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--aasx", required=True)
    ap.add_argument("--port", type=int, default=18190)
    ap.add_argument("--prefix", default="")
    ap.add_argument("--annotation", help="AnnotationFile 로 넣을 CSV 파일. 'default' 면 이 파일의 작은 견본 CSV")
    ap.add_argument("--attach", action="append", default=[], help="이름[=파일] — aasx/files/<이름> 첨부를 더한다(파일이 없으면 이름만 든 작은 바이트)")
    ap.add_argument("--dup", action="append", default=[], help="이름 — 같은 이름을 aasx/files/dup/ 에도 두어 이름이 겹치게 한다")
    ap.add_argument("--stored-name", action="append", default=[], dest="stored",
                    help="이름 — 그 첨부를 진짜 Hub 인스턴스 첨부처럼 aasx/files/<32자 16진>_<이름> 에 둔다")
    a = ap.parse_args()
    annotation = None
    if a.annotation == "default":
        annotation = DEFAULT_ANNOTATION.encode()
    elif a.annotation:
        with open(a.annotation, "rb") as f:
            annotation = f.read()
    attach: dict[str, bytes] = {}
    for item in a.attach:
        name, _, path = item.partition("=")
        attach[name] = open(path, "rb").read() if path else f"e2e attachment {name}".encode()
    hub = FakeHub(Package(a.aasx, annotation, attach, a.dup, a.stored), port=a.port, prefix=a.prefix,
                  login_id=os.environ.get("E2E_FAKE_HUB_ID", "e2e-fake-id"), login_pw=os.environ.get("E2E_FAKE_HUB_PW", "e2e-fake-pw"), echo=True)
    print(json.dumps({"fake_hub": hub.base, "attachments": len(hub.package.attachments)}), flush=True)
    try:
        hub.server.serve_forever(poll_interval=0.2)
    except KeyboardInterrupt:
        pass
    finally:
        hub.server.server_close()
    sys.exit(0)


if __name__ == "__main__":
    main()
