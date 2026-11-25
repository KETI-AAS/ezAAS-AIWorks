"""Hub 실제 한 건 재기(카드 0155 기준 4) — 사람이 접속 값을 준 뒤 개발 관제가 한 번 돌린다. 시험 안에서는 가짜 Hub 에만 댄다.

두 갈래(어느 쪽이든 Hub 에 닿는 길은 로그인 → POST /basyx/instance/download?format=aasx 하나뿐이다):
  measure  --key N            이 PC 에서 HttpHub 로 한 번 받아 셈만 찍는다(등록하지 않는다).
  register --key N --bundle Z 등록 서비스(--registry-url, 기본 http://127.0.0.1:8102)에 X-Hub-Instance-Key 로 등록을 부른다
                              — 서비스가 Hub 에서 받는다. 응답의 번호 · aasx_source · aasx_sha256 · 크기 · 데이터셋 알림만 찍는다.
접속 값은 환경 변수로만 받는다: AAS_HUB_BASE_URL · AAS_HUB_LOGIN_ID · AAS_HUB_LOGIN_PW(measure 만 — register 는 서비스가 가진 값을 쓴다).
값 · 주소 · 셸 id · 첨부 파일 이름은 찍지 않는다(첨부는 확장자 · 크기만, 이름에 annotation 이 든 수만 센다). 받은 AASX 는 임시 폴더에서 읽고 버린다.
--keep <경로> 를 주면 받은 AASX 를 그 자리에 남긴다(리포 안은 거절 — 대외비 자료).
pytest 가 모으지 않는 이름이다(test_ 로 시작하지 않음).
쓰는 법: .venv/Scripts/python.exe -m tests.hub_measure_one measure --key 634
"""
import argparse
import hashlib
import json
import os
import posixpath
import shutil
import sys
import tempfile
import time
import zipfile
from pathlib import Path

import httpx

from app import aasx, annotation, dataset
from app.errors import RegistrationError
from app.hub import HttpHub
from app.settings import HUB_LOGIN_NAMES

REPO = Path(__file__).resolve().parents[3]


def _need_env() -> tuple[str, str, str]:
    values = tuple(os.environ.get(n, "").strip() for n in HUB_LOGIN_NAMES)
    missing = [n for n, v in zip(HUB_LOGIN_NAMES, values) if not v]
    if missing:
        sys.exit(f"환경 변수 {', '.join(missing)} 가 없다")
    return values  # type: ignore[return-value]


def package_facts(path: str) -> dict:
    """받은 AASX 의 셈 — sha256 · 크기 · 항목 수 · aasx/files 첨부(확장자 · 크기) · aas-suppl 관계 수. 이름 · 값은 싣지 않는다."""
    data = Path(path).read_bytes()
    with zipfile.ZipFile(path) as z:
        infos = z.infolist()
        suppl = sum(z.read(i).decode("utf-8", "replace").count("relationships/aas-suppl") for i in infos if i.filename.endswith(".rels"))
        files = [i for i in infos if i.filename.lstrip("/").startswith("aasx/files/") and not i.is_dir()]
    exts: dict[str, int] = {}
    for i in files:
        ext = posixpath.splitext(i.filename)[1].lower() or "(없음)"
        exts[ext] = exts.get(ext, 0) + 1
    return {
        "sha256": hashlib.sha256(data).hexdigest(), "size_bytes": len(data), "entries": len(infos),
        "attachments": len(files), "attachment_bytes": sum(i.file_size for i in files), "attachment_exts": exts,
        "annotation_named": sum("annotation" in posixpath.basename(i.filename).lower() for i in files),
        "suppl_relationships": suppl,
    }


def read_facts(path: str) -> dict:
    """우리 읽기(aas_core3) · 데이터셋 · annotation 첨부 읽기 · basyx 읽기(있으면)의 결과 낱말과 셈."""
    out: dict = {}
    try:
        read = aasx.read_environment(path)
    except RegistrationError as e:
        return {"ours": e.code}
    env = read["environment"]
    out["ours"] = f"ok {read['aas_version']}"
    out["submodels"] = len(env["submodels"])
    rows, notes = dataset.extract(env)
    out["dataset"] = "none" if rows is None else (rows.problem or "problem_unknown")
    out["dataset_notes"] = list(notes)
    if rows is not None and rows.annotation_file:
        data, issue = aasx.read_supplementary(path, rows.annotation_file)
        if data is None:
            out["annotation"] = issue
        else:
            got = annotation.read_annotation(data, rows.annotation_file)
            out["annotation"] = "target" if got is not None and got.target is not None else (got.issue if got is not None else "unreadable")
            out["annotation_bytes"] = len(data)
    else:
        out["annotation"] = "no_annotation_file_value"
    try:
        from basyx.aas import model
        from basyx.aas.adapter import aasx as basyx_aasx
    except ImportError:
        out["basyx"] = "not_installed"
        return out
    # basyx 는 읽지 못한 객체를 ERROR 로그에 통째로(셸 id · 값 포함) 찍는다 — 이 스크립트는 셈만 내므로 basyx 로그를 끈다
    import logging

    logging.getLogger("basyx").setLevel(logging.CRITICAL + 1)  # 자식 로거(basyx.aas.adapter…)까지 막는다 — disabled 는 자식에 안 먹음
    try:
        objects, files = model.DictObjectStore(), basyx_aasx.DictSupplementaryFileContainer()
        with basyx_aasx.AASXReader(path) as reader:
            reader.read_into(objects, files)
        out["basyx"] = f"ok objects {len(objects)} files {len(list(iter(files)))}"
    except Exception as e:  # 읽기 실패 까닭 이름만
        out["basyx"] = f"failed {type(e).__name__}"
    return out


def measure(key: str, keep: str | None) -> dict:
    base, login_id, login_pw = _need_env()
    max_bytes = int(os.environ.get("REGISTRY_AASX_MAX_BYTES", "") or 100_000_000)
    hub = HttpHub(base, login_id, login_pw, max_bytes)
    with tempfile.TemporaryDirectory(prefix="hub-measure-") as tmp:
        t0 = time.monotonic()
        try:
            path = hub.fetch_aasx(key, tmp)
        except RegistrationError as e:
            return {"key": key, "error": e.code, "status": e.status, "seconds": round(time.monotonic() - t0, 2)}
        seconds = round(time.monotonic() - t0, 2)
        facts = {"key": key, "seconds": seconds, **package_facts(path), **read_facts(path)}
        if keep:
            shutil.copyfile(path, keep)
            facts["kept"] = True
    return facts


def register(key: str, bundle: str, registry_url: str, actor: str, name: str, task_type: str) -> dict:
    headers = {"Content-Type": "application/zip", "X-Actor-User-Id": actor, "X-Hub-Instance-Key": key,
               "X-Model-Name": name, "X-Task-Type": task_type, "X-File-Name": os.path.basename(bundle)}
    t0 = time.monotonic()
    with open(bundle, "rb") as f:
        r = httpx.post(f"{registry_url.rstrip('/')}/model-registrations", content=f.read(), headers=headers, timeout=300.0)
    seconds = round(time.monotonic() - t0, 2)
    try:
        body = r.json()
    except ValueError:
        body = {}
    if r.status_code != 201:
        return {"key": key, "status": r.status_code, "error": (body.get("error") or {}).get("code"), "seconds": seconds}
    ds = body.get("dataset") or {}
    return {"key": key, "status": 201, "seconds": seconds, "ai_model_version_id": body.get("ai_model_version_id"),
            "aasx_source": body.get("aasx_source"), "aasx_sha256": body.get("aasx_sha256"), "aasx_size_bytes": body.get("aasx_size_bytes"),
            "dataset_notes": ds.get("notes"), "prepare": body.get("prepare"), "prepare_error": body.get("prepare_error")}


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    m = sub.add_parser("measure")
    m.add_argument("--key", required=True)
    m.add_argument("--keep")
    g = sub.add_parser("register")
    g.add_argument("--key", required=True)
    g.add_argument("--bundle", required=True)
    g.add_argument("--registry-url", default="http://127.0.0.1:8102")
    g.add_argument("--actor", required=True)
    g.add_argument("--name", default="hub-measure-0155")
    g.add_argument("--task-type", default="classification")
    a = ap.parse_args(argv)
    if not a.key.isdigit():
        sys.exit("--key 는 양의 정수(instance_seq)")
    if a.cmd == "measure":
        if a.keep and Path(a.keep).resolve().is_relative_to(REPO):
            sys.exit("--keep 은 리포 밖 자리여야 한다")
        print(json.dumps(measure(a.key, a.keep), ensure_ascii=False))
    else:
        print(json.dumps(register(a.key, a.bundle, a.registry_url, a.actor, a.name, a.task_type), ensure_ascii=False))


if __name__ == "__main__":
    main()
