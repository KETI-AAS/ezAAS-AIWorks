"""끝 시험(e2e)용 — 등록 서비스가 객체 저장소에 둔 AASX(sha256/<해시>)를 내려받아 첨부가 File 값 경로에 들어 있는지 본다(카드 0155).

화면 시험(frontend/e2e/register-hub-fake.spec.ts)은 저장소에 닿을 수 없으므로 이 스크립트를 자식 프로세스로 부른다. 접속 값은 등록 서비스가 쓰는 것과 같은
환경 변수(load_settings)에서만 읽고 찍지 않는다 — 시험 스택의 환경으로 돌린다(사람 스택 저장소에 대고 돌리지 않는다).
pytest 가 모으지 않는 이름이다(test_ 로 시작하지 않음).
쓰는 법: .venv/Scripts/python.exe -m tests.e2e_check_stored_aasx --sha <64자 hex> --path <패키지 안 경로>... [--annotation-file <File 값>]
출력: 한 줄 JSON {"sha256_ok", "present": {경로: true|false}, "suppl_relationships", "annotation"}. 기대한 경로가 하나라도 없으면 종료 코드 1.
"""
import argparse
import hashlib
import json
import os
import sys
import tempfile
import zipfile

from app import aasx, annotation
from app.settings import load_settings
from app.store import ObjectStore


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sha", required=True)
    ap.add_argument("--path", action="append", default=[], help="들어 있어야 할 패키지 안 경로(앞 / 없이)")
    ap.add_argument("--annotation-file", help="File 값 — 이 값으로 정답 표를 읽어 본다")
    a = ap.parse_args()
    if len(a.sha) != 64 or any(c not in "0123456789abcdef" for c in a.sha):
        sys.exit("--sha 는 소문자 hex 64 자")
    store = ObjectStore(load_settings())
    with tempfile.TemporaryDirectory(prefix="e2e-stored-") as tmp:
        dest = os.path.join(tmp, "stored.aasx")
        if not store.download(f"sha256/{a.sha}", dest):
            sys.exit("저장소에 그 AASX 가 없다")
        with open(dest, "rb") as f:
            digest = hashlib.sha256(f.read()).hexdigest()
        with zipfile.ZipFile(dest) as z:
            names = {n.lstrip("/") for n in z.namelist()}
            suppl = sum(z.read(i).decode("utf-8", "replace").count("relationships/aas-suppl") for i in z.infolist() if i.filename.endswith(".rels"))
        out: dict = {"sha256_ok": digest == a.sha, "present": {p: p in names for p in a.path}, "suppl_relationships": suppl}
        if a.annotation_file:
            data, issue = aasx.read_supplementary(dest, a.annotation_file)
            got = annotation.read_annotation(data, a.annotation_file) if data is not None else None
            out["annotation"] = "target" if got is not None and got.target is not None else (got.issue if got is not None else issue)
        print(json.dumps(out, ensure_ascii=False))
        if not out["sha256_ok"] or not all(out["present"].values()):
            sys.exit(1)


if __name__ == "__main__":
    main()
