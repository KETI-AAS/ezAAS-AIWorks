"""PCB 식각(pcb_etching) 시연 — front 화면이 부르는 순서 그대로 front 서버의 /api 중계를 거쳐 끝까지 돌린다.

    data     학습 데이터: 모델 AAS → 요구조건 → 원천 파일 올리기 → 소스 · 발견 · 레거시 등록 → 의미 매핑 → 확정
             → 표준 데이터 → 공통 · 특화 전처리(전처리 에이전트) → AI-Ready 데이터셋 → AI Works 테이블 확인
    prepare  모델 띄우기 준비(DeployEngine prep 워커) → 준비 상태
    infer    온라인 추론 한 줄(PCB 원천 파일 첫 줄의 입력 다섯 칸)
    train    AI-Ready 데이터셋으로 학습(DeployEngine train 워커) → 결과

쓰임(저장소 루트에서, RegistryEngine 가상 환경의 파이썬으로 — httpx · psycopg 가 있다):
    set -a; . ./.env; set +a
    services/registry-engine/.venv/bin/python scripts/e2e/pcb_flow.py data [--model-version 1]
결과 원문은 .local/e2e/ 아래 JSON 으로 남는다(git 제외).
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

import subprocess
import urllib.parse

import httpx
import psycopg

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "test" / "data" / "pcb_etching" / "model"
SOURCE_CSV = DATA / "pre_complete_before_20250901.csv"
OUT = ROOT / ".local" / "e2e"
FRONT = f"http://127.0.0.1:{os.environ.get('AIWORKS_FRONT_PORT', '8280')}"
DE_ENGINE = "/api/dataset-engine"
MODEL_FILE = DATA / "CatBoost_best.cbm"
HUB_KEY = os.environ.get("PCB_HUB_INSTANCE_KEY", "900000001")  # 모델허브(로컬 사본)의 PCB 식각 AAS
ORIGIN = {"Origin": FRONT}


def save(name: str, obj) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{name}.json").write_text(json.dumps(obj, ensure_ascii=False, indent=2, default=str), encoding="utf-8")


def step(msg: str) -> None:
    print(f"\n▶ {msg}", flush=True)


def ok(r: httpx.Response, what: str):
    if r.status_code >= 400:
        print(f"  ✗ {what}: HTTP {r.status_code} {r.text[:600]}")
        sys.exit(1)
    return r.json() if r.headers.get("content-type", "").startswith("application/json") else r.content


def run_data(c: httpx.Client, version_id: int, task: str) -> dict:
    step(f"모델 {version_id} 의 등록된 AAS 읽기 (RegistryEngine 카탈로그)")
    model = ok(c.get(f"/api/catalog/models/{version_id}"), "카탈로그 모델")
    env = model.get("environment")
    if not isinstance(env, dict):
        print(f"  ✗ AAS 원문 없음: {model.get('environment_omitted')}"); sys.exit(1)
    print(f"  모델: {model.get('name')} · task {model.get('task') or task}")

    step("요구조건 읽기 (DatasetEngine)")
    rs = ok(c.post(f"{DE_ENGINE}/mapping/requirements/parse", params={"include_targets": "true"}, json=env), "요구조건")
    print(f"  입력 {[i['name'] for i in rs['inputs']]}")
    save("data-1-requirements", rs)

    step(f"원천 파일 올리기: {SOURCE_CSV.name}")
    with SOURCE_CSV.open("rb") as f:
        up = ok(c.post(f"{DE_ENGINE}/ingestion/uploads", files=[("files", (SOURCE_CSV.name, f, "text/csv"))]), "업로드")
    print(f"  저장소 {up['storage']} · 표 {len(up['tables'])}개 · {up['location']}")
    save("data-2-upload", up)

    step("소스 만들기 · 연결 시험 · 발견 · 레거시 등록")
    config = {"location": up["location"], "pattern": up["pattern"], "annotation_uri": up.get("annotation_uri")}
    src = ok(c.post(f"{DE_ENGINE}/ingestion/sources", json={"name": SOURCE_CSV.name, "connector_type": "csv", "config": config}), "소스")
    ok(c.post(f"{DE_ENGINE}/ingestion/sources/{src['source_id']}/test"), "연결 시험")
    disc = ok(c.post(f"{DE_ENGINE}/ingestion/sources/{src['source_id']}/discover"), "발견")
    group = disc["groups"][0]
    legacy = ok(c.post(f"{DE_ENGINE}/ingestion/sources/{src['source_id']}/groups/{group['group_id']}/register", json={"count_rows": True}), "레거시 등록")
    print(f"  레거시 {legacy['legacy_dataset_id']} · {legacy['record_count']}행 × {legacy['column_count']}열")

    step("의미 매핑 빌드 · 검토 · 추천 받아들이기 · 확정")
    build = ok(c.post(f"{DE_ENGINE}/mapping/builds", json={"requirement_set_id": rs["requirement_set_id"], "legacy_dataset_id": legacy["legacy_dataset_id"]}), "빌드")
    bid = build["build_id"]
    review = ok(c.get(f"{DE_ENGINE}/mapping/builds/{bid}/review"), "검토")
    decisions = []
    for it in review["items"]:
        primary = it["candidates"]["primary"]
        cands = it["candidates"]["candidates"]
        if primary:
            decisions.append({"input_id": it["input_id"], "decision": "accept_recommendation"})
            print(f"  {it['input_name']:<12} → {primary} (추천 받아들임)")
        elif cands:
            # 화면에서 사용자가 「검토 필요」 후보를 직접 고르는 것과 같다(정보가 모자란 칸은 확인했다고 표시)
            top = cands[0]
            col = top.get("column_name") or top.get("column")
            decisions.append({"input_id": it["input_id"], "decision": "select_candidate", "column_name": col,
                              "assume_target_unit": "단위" in (top.get("unknowns") or []),
                              "acknowledge_mismatch": top.get("tier") == "suspected_mismatch",
                              "comment": f"PCB 시연 — 사용자 확인({top.get('summary')})"})
            print(f"  {it['input_name']:<12} → {col} (검토 필요 후보를 사용자가 고름: {top.get('summary')})")
        else:
            decisions.append({"input_id": it["input_id"], "decision": "leave_unmapped", "comment": "PCB 시연 — 후보 없음"})
            print(f"  {it['input_name']:<12} → (후보 없음)")
    review = ok(c.post(f"{DE_ENGINE}/mapping/builds/{bid}/decisions", json={"decisions": decisions, "decided_by": "pcb-e2e"}), "결정")
    if not review.get("ready_to_confirm"):
        print(f"  ✗ 확정 불가: {review.get('blocking_issues')}"); save("data-3-review", review); sys.exit(1)
    spec = ok(c.post(f"{DE_ENGINE}/mapping/builds/{bid}/confirm", json={"decided_by": "pcb-e2e"}), "확정")
    print(f"  명세 {spec['spec_id']}")

    step("표준 데이터 → 공통 · 특화 전처리(전처리 에이전트, Gemma) → AI-Ready 데이터셋  (몇 분 걸린다)")
    t0 = time.time()
    ds = ok(c.post(f"{DE_ENGINE}/mapping/builds/{bid}/generate",
                   json={"output_format": "csv", "catalog_key": f"reg-{version_id}", "name": f"reg-{version_id}-ai-ready-pcb-e2e", "task": task}),
            "생성")
    sp = (ds.get("lineage") or {}).get("specialized") or {}
    print(f"  {time.time() - t0:.0f}초 · {ds['ai_ready_dataset_id']} · {ds['record_count']}행 × {ds['column_count']}열")
    print(f"  전처리 상태 {sp.get('status')} · 실행 {sp.get('agent_run_id')} · 품질 {((sp.get('common') or {}).get('quality_criteria'))}")
    print(f"  특화: 모양 {(sp.get('specialized') or {}).get('output_shape')} · 검증 {(sp.get('specialized') or {}).get('validation_passed')} · 시도 {(sp.get('specialized') or {}).get('attempts')}")
    print(f"  올린 전처리 파일 {sorted((ds.get('catalog') or {}).get('preprocessing', {}))}")
    save("data-4-ai-ready", ds)

    step("AI Works 테이블 확인")
    with psycopg.connect(os.environ["AIWORKS_DATABASE_URL"]) as db:
        row = db.execute("""
            SELECT a.ai_ready_dataset_id, a.record_count, a.column_count, b.current_step,
                   b.preprocessing_result -> 'specialized' ->> 'status',
                   b.preprocessing_result -> 'specialized' -> 'storage_object_ids'
              FROM ai_ready_dataset a JOIN dataset_build b USING (dataset_build_id)
             WHERE b.mapping_result ->> 'build_id' = %s""", (bid,)).fetchone()
        print(f"  ai_ready_dataset {row[0]} · {row[1]}행 × {row[2]}열 · 빌드 단계 {row[3]} · 전처리 {row[4]}")
        ids = list((row[5] or {}).values())
        objs = db.execute("SELECT object_type, bucket_name, object_key FROM storage_object WHERE storage_object_id = ANY(%s)", (ids,)).fetchall()
        print(f"  전처리 storage_object {len(objs)}행 — 예: {objs[0][1]}/{objs[0][2]}" if objs else "  ✗ 전처리 storage_object 없음")
    return {"build_id": bid, "ai_ready_dataset_id": ds["ai_ready_dataset_id"], "db_ai_ready_dataset_id": row[0]}


def run_register(c: httpx.Client, ai_ready_id: str) -> dict:
    """등록 화면(모델 파일 하나 + 데이터셋 파일)과 같은 요청 — 묶음은 front 코드로 짓는다(scripts/e2e/build-bundle.mts)."""
    step(f"모델허브 인스턴스 {HUB_KEY} 의 AAS · 추론 칸 (front 의 inferenceFromAas 와 같은 값)")
    hub = ok(c.get(f"/api/hub-instances/{HUB_KEY}/environment"), "허브 AAS")
    print(f"  {hub['environment']['assetAdministrationShells'][0]['idShort']}")
    fields = {"modality": {"value": "tabular", "source": "aas"}, "output_target": {"value": "A1523", "source": "aas"},
              "output_dimensions": {"value": ["A1523"], "source": "aas"}, "problem": {"value": "regression", "source": "aas"},
              "class_values": {"value": [], "source": "screen"}}

    step(f"데이터셋 파일 = AI-Ready 데이터셋 {ai_ready_id} (입력 5칸 + 정답 A1523)")
    csv = OUT / "pcb-ai-ready.csv"
    csv.write_bytes(ok(c.get(f"{DE_ENGINE}/mapping/datasets/{ai_ready_id}/download"), "AI-Ready 내려받기"))
    entry = OUT / "entry.py"
    entry.write_bytes(ok(c.get("/api/bundle-entry"), "실행 코드 본"))
    bundle = OUT / "CatBoost_best.zip"
    built = subprocess.run(["npx", "-y", "tsx", "--tsconfig", "tsconfig.json", str(ROOT / "scripts/e2e/build-bundle.mts"),
                            str(MODEL_FILE), str(csv), str(entry), str(bundle), "A1523", "regression", "CatBoost"],
                           cwd=ROOT / "frontend", capture_output=True, text=True)
    if built.returncode:
        print(f"  ✗ 묶음 짓기 실패: {built.stderr[-600:]}"); sys.exit(1)
    print(f"  묶음 {json.loads(built.stdout.strip().splitlines()[-1])['columns']} → {bundle.name}")

    step("데이터셋 파일 올리기 (RegistryEngine → RustFS · storage_object)")
    up = ok(c.post("/api/dataset-uploads", content=csv.read_bytes(),
                   headers={**ORIGIN, "Content-Type": "text/csv", "X-File-Name": urllib.parse.quote(csv.name)}), "데이터셋 올리기")
    print(f"  sha256 {up['sha256'][:12]}… · storage_object {up['storage_object_id']}")

    step("모델 등록 (같은 AAS 의 실패한 판이 있으면 그 판을 대신한다)")
    q = urllib.parse.quote
    r = c.post("/api/model-registrations", content=bundle.read_bytes(), headers={
        **ORIGIN, "Content-Type": "application/zip", "X-File-Name": bundle.name, "X-Hub-Instance-Key": HUB_KEY,
        "X-Model-Name": q("PCB 식각 공정 식각률 예측 모델"), "X-Task-Type": q("Regression"),
        "X-Inference-Fields": q(json.dumps(fields, separators=(",", ":"))),
        "X-Dataset-Title": q("PCB 식각 공정 데이터셋"), "X-Dataset-Sha256": up["sha256"]})
    reg = ok(r, "등록")
    save("register", reg)
    vid = reg.get("ai_model_version_id") or reg.get("version_id")
    print(f"  등록 판 {vid} · 응답 키 {sorted(reg)[:12]}")
    return {"version_id": vid}


def run_prepare(c: httpx.Client, vid: int) -> dict:
    step(f"모델 판 {vid} 띄우기 준비 (DeployEngine prep 워커 · 에이전트가 시험 컨테이너를 띄운다)")
    job = ok(c.post(f"/api/model-registrations/{vid}/prepare", headers=ORIGIN), "준비 요청")
    print(f"  잡 {job}")
    actor = {"X-Actor-User-Id": os.environ.get("DEPLOY_ENGINE_DEV_ACTOR_USER_ID", "1")}
    de = f"http://127.0.0.1:{os.environ.get('DEPLOY_ENGINE_PORT', '8283')}"
    last = None
    for _ in range(180):
        st = httpx.get(f"{de}/model-versions/{vid}", headers=actor, timeout=30).json()
        prep = st.get("prepare") or {}
        now = (prep.get("status"), (prep.get("error") or {}).get("code"))
        if now != last:
            print(f"  준비 {now[0]} {now[1] or ''}")
            last = now
        if prep.get("status") in ("succeeded", "failed", "cancelled", "ready", "needs_review"):
            break
        time.sleep(5)
    save(f"prepare-{vid}", st)
    print(f"  준비 결과 {json.dumps(st, ensure_ascii=False)[:500]}")
    return st


def run_infer(c: httpx.Client, vid: int) -> dict:
    step(f"모델 판 {vid} 온라인 추론 (front 중계 → DeployEngine predict)")
    import csv as _csv
    with (OUT / "pcb-ai-ready.csv").open() as f:
        first = next(_csv.DictReader(f))
    inputs = {k: float(v) for k, v in first.items() if k != "A1523"}
    actor = {"X-Actor-User-Id": os.environ.get("DEPLOY_ENGINE_DEV_ACTOR_USER_ID", "1")}
    de = f"http://127.0.0.1:{os.environ.get('DEPLOY_ENGINE_PORT', '8283')}"
    # 추론 몸통은 짝(aas_composition) 번호를 요구한다. 판을 현재 판으로 가진 모델의 가장 최근 짝을 쓴다
    with psycopg.connect(os.environ["AIWORKS_DATABASE_URL"]) as db:
        row = db.execute(
            "select c.aas_composition_id from aas_composition c"
            " join ai_model m on m.ai_model_id = c.ai_model_id"
            " where m.current_model_version_id = %s order by c.aas_composition_id desc limit 1",
            (vid,),
        ).fetchone()
    body = {"aas_composition_id": row[0], "rows": [inputs]}
    # 꺼진 모델은 첫 요청에 깨어난다(503 retryable). 깨어날 때까지 10분까지 다시 묻는다
    deadline = time.time() + 600
    while True:
        r = httpx.post(f"{de}/model-versions/{vid}/predict", json=body, headers=actor, timeout=900)
        retry = r.status_code == 503 and r.json().get("error", {}).get("retryable")
        if not retry or time.time() > deadline:
            break
        print(f"  {r.json()['error']['code']} — 5초 뒤 다시")
        time.sleep(5)
    print(f"  입력 {inputs} · 정답 {first['A1523']}")
    print(f"  HTTP {r.status_code} {r.text[:600]}")
    save(f"infer-{vid}", {"status": r.status_code, "body": r.text})
    return {"status": r.status_code}


def run_train(c: httpx.Client, vid: int, ard: int) -> dict:
    """학습 화면이 하는 대로: 학습 계약 읽기 → POST /api/deploy-engine/train-runs → 끝까지 지켜보기 → 결과로 모델 판 등록."""
    import uuid
    step(f"모델 판 {vid} 로 재학습 (front 중계 → DeployEngine 학습 워커 · 에이전트 학습 컨테이너)")
    contract = c.get(f"/api/deploy-engine/model-versions/{vid}/train-contract").json()
    if not contract.get("trainable"):
        raise SystemExit(f"  학습할 수 없는 판: {contract.get('reason')}")
    with psycopg.connect(os.environ["AIWORKS_DATABASE_URL"]) as db:
        comp = db.execute(
            "select c.aas_composition_id from aas_composition c join ai_model m on m.ai_model_id = c.ai_model_id"
            " where m.current_model_version_id = %s order by c.aas_composition_id desc limit 1",
            (vid,),
        ).fetchone()[0]
    # 화면 기본값 그대로(설정 칸을 안 바꾸면 hyperparameters 는 {} 이고 엔진이 기본값을 채운다)
    body = {
        "aas_composition_id": comp,
        "ai_model_version_id": vid,
        "ai_ready_dataset_id": int(ard),
        "algorithm": contract["algorithm"],
        "hyperparameters": {},
        "target_name": contract["target"]["name"],
        "problem_type": contract["problem_type"],
        "split": {"method": "random", "train_ratio": 0.7, "valid_ratio": 0.15, "test_ratio": 0.15, "random_seed": 42},
        "requested_gpus": 0,
        "validation": None,
    }
    r = c.post("/api/deploy-engine/train-runs", json=body, headers={"Idempotency-Key": str(uuid.uuid4())})
    print(f"  넣기 HTTP {r.status_code} {r.text[:300]}")
    r.raise_for_status()
    job = r.json()["job_id"]
    deadline = time.time() + 30 * 60
    last = None
    while time.time() < deadline:
        st = c.get(f"/api/deploy-engine/train-runs/{job}").json()
        if st.get("status") != last:
            last = st.get("status")
            print(f"  학습 {job} {last} {json.dumps(st.get('error'), ensure_ascii=False) if st.get('error') else ''}")
        if last in ("succeeded", "failed", "canceled", "cancelled"):
            break
        time.sleep(5)
    save(f"train-{job}", st)
    out = {"train_run_id": job, "status": last}
    if last != "succeeded":
        return out
    rep = c.get(f"/api/deploy-engine/train-runs/{job}/report")
    save(f"train-{job}-report", rep.json() if rep.status_code == 200 else {"status": rep.status_code, "body": rep.text})
    print(f"  보고서 HTTP {rep.status_code} {rep.text[:600]}")
    reg = c.post(
        f"/api/train-runs/{job}/registration",
        headers={"X-Model-Name": urllib.parse.quote("PCB 식각 재학습 모델"), "X-Task-Type": urllib.parse.quote("Regression")},
    )
    print(f"  결과 등록 HTTP {reg.status_code} {reg.text[:600]}")
    save(f"train-{job}-registration", {"status": reg.status_code, "body": reg.text})
    out["registration"] = reg.status_code
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["data", "register", "prepare", "infer", "train"])
    ap.add_argument("--ai-ready", help="register: 데이터셋 파일로 쓸 AI-Ready 데이터셋 id(없으면 data 결과)")
    ap.add_argument("--model-version", type=int, default=1)
    ap.add_argument("--task", default="Regression")
    a = ap.parse_args()
    with httpx.Client(base_url=FRONT, timeout=40 * 60) as c:
        if a.what == "data":
            res = run_data(c, a.model_version, a.task)
            save("data-result", res)
            print(f"\n✓ 학습 데이터 흐름 끝: {res}")
        elif a.what == "register":
            ard = a.ai_ready or json.loads((OUT / "data-result.json").read_text())["ai_ready_dataset_id"]
            print(f"\n✓ 등록 끝: {run_register(c, ard)}")
        elif a.what == "prepare":
            run_prepare(c, a.model_version)
        elif a.what == "infer":
            run_infer(c, a.model_version)
        elif a.what == "train":
            if not a.ai_ready:
                raise SystemExit("train: --ai-ready 로 학습에 쓸 AI-Ready 데이터셋 id 를 주세요")
            print(f"\n✓ 학습 끝: {run_train(c, a.model_version, a.ai_ready)}")


if __name__ == "__main__":
    main()
