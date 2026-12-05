#!/usr/bin/env python3
"""Dataset Orchestration PoC 시연 — 두 시나리오를 실행 중인 서비스(API)로 끝까지 돌린다.

  시나리오 1) 통합 데이터 (모델 입력이 한 테이블에 모두 있음)
      수집 → 스키마 탐색 → annotation 해석 → 의미 매핑 → 사용자 확인 → 명세 확정 → AI-Ready 생성·다운로드
  시나리오 2) 원본 raw 대량 데이터 (CV 데이터: 일부 입력만 있음)
      대량 파일 수집(CP949, 날짜별 시간 파일) → 스키마 탐색 → 의미 매핑 → 적합성 판정 → 생성 보류(부족 항목 안내)

사전 준비: docker compose -f docker-compose.poc.yml up  (서비스 + RustFS 실행 중)
실행 예:
  python3 scripts/poc_demo.py                      # 두 시나리오 모두 (데이터 업로드 포함)
  python3 scripts/poc_demo.py --scenario 2 --skip-upload
표준 라이브러리만 사용합니다.
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
SERVICE = HERE.parent
REPO = SERVICE.parent.parent
POC = Path.home() / "poc"

# ------------------------------------------------------------------ 출력
B, G, Y, R, D, X = "\033[1m", "\033[32m", "\033[33m", "\033[31m", "\033[2m", "\033[0m"


def title(s):
    print(f"\n{B}{'═' * 78}\n {s}\n{'═' * 78}{X}")


def step(n, s):
    print(f"\n{B}[{n}] {s}{X}")


def ok(s):
    print(f"   {G}✔{X} {s}")


def warn(s):
    print(f"   {Y}!{X} {s}")


def bad(s):
    print(f"   {R}✘{X} {s}")


def info(s):
    print(f"   {D}{s}{X}")


# ------------------------------------------------------------------ HTTP
class ApiError(Exception):
    def __init__(self, status, body):
        super().__init__(f"HTTP {status}: {body}")
        self.status, self.body = status, body


def call(api, method, path, body=None, params=None, raw=False):
    url = api + path
    if params:
        from urllib.parse import urlencode
        url += "?" + urlencode(params)
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={"Content-Type": "application/json"})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(req, timeout=3600) as r:
            content = r.read()
            return content if raw else (json.loads(content) if content else None)
    except urllib.error.HTTPError as e:
        try:
            detail = json.loads(e.read()).get("detail")
        except Exception:
            detail = None
        raise ApiError(e.code, detail) from None


def timed(fn, *a, **kw):
    t = time.time()
    r = fn(*a, **kw)
    return r, time.time() - t


# ------------------------------------------------------------------ 공통 단계
def upload(local: Path, dest: str):
    script = HERE / "upload_to_s3.sh"
    info(f"{local}  →  s3://landing/{dest}/")
    r = subprocess.run([str(script), str(local), dest], text=True)
    if r.returncode != 0:
        raise SystemExit("업로드 실패 — 위 메시지를 확인하세요")


def register_source(api, name, location, pattern, annotation=None):
    cfg = {"location": location, "pattern": pattern}
    if annotation:
        cfg["annotation_uri"] = annotation
    src = call(api, "POST", "/ingestion/sources", {"name": name, "connector_type": "csv", "config": cfg})
    ok(f"소스 등록: {src['source_id']}  ({location}{pattern})")
    t, sec = timed(call, api, "POST", f"/ingestion/sources/{src['source_id']}/test")
    if not t["ok"]:
        bad(f"연결 테스트 실패: {t['message']}")
        raise SystemExit(1)
    ok(f"연결 테스트: {t['message']}  [{sec:.1f}s]")
    for w in t.get("warnings", []):
        warn(w)
    return src, t


def discover(api, src):
    d, sec = timed(call, api, "POST", f"/ingestion/sources/{src['source_id']}/discover")
    ok(f"스키마 탐색: 그룹 {len(d['groups'])}개  [{sec:.1f}s]")
    for g in d["groups"]:
        cols = ", ".join(c["name"] for c in g["columns"])
        info(f"{g['group_id']}  파일 {g['file_count']}개 · {g['total_bytes'] / 1e6:.1f} MB · [{cols}]")
        if g["type_conflicts"]:
            warn(f"파일마다 자료형이 다르게 추론된 컬럼: {g['type_conflicts']}")
    return d["groups"]


def show_annotation(api, src, gid):
    a = call(api, "GET", f"/ingestion/sources/{src['source_id']}/groups/{gid}/annotation")
    if not a:
        info("annotation 없음")
        return
    ok(f"annotation 적용 컬럼: {', '.join(a['columns'])}")
    for w in a["warnings"]:
        warn(w)


def register_group(api, src, gid, count_rows=True):
    lds, sec = timed(call, api, "POST", f"/ingestion/sources/{src['source_id']}/groups/{gid}/register",
                     {"count_rows": count_rows})
    ref = lds["source_ref"]
    ok(f"레거시 데이터셋 등록: {lds['legacy_dataset_id']}  전체 {lds['record_count']:,}행 · "
       f"파일 {ref['file_count']}개  [{sec:.1f}s]")
    info(f"분석 기준: {ref['profile_basis']} · 시간 컬럼: {lds.get('time_column')}")
    return lds


def parse_aas(api, aas_path: Path):
    env = json.loads(aas_path.read_text(encoding="utf-8"))
    rs = call(api, "POST", "/mapping/requirements/parse", env, params={"include_targets": "true"})
    names = [f"{r['name']}" for r in rs["inputs"]]
    ok(f"모델 요구조건: {rs.get('model_name') or ''} {rs.get('model_version') or ''} → 항목 {len(names)}개: {', '.join(names)}")
    return rs


def build(api, rs, lds):
    b, sec = timed(call, api, "POST", "/mapping/builds",
                   {"requirement_set_id": rs["requirement_set_id"], "legacy_dataset_id": lds["legacy_dataset_id"]})
    ok(f"후보 검색·적합성 판단 완료: {b['build_id']}  [{sec:.1f}s]")
    return b


def show_review(api, b):
    rev = call(api, "GET", f"/mapping/builds/{b['build_id']}/review")
    print(f"   {'입력항목':<14}{'우선추천':<14}{'1순위 후보':<14}{'판정':<20}요약")
    for it in rev["items"]:
        c = it["candidates"]
        top = c["candidates"][0] if c["candidates"] else {}
        print(f"   {it['input_name']:<14}{str(c['primary'] or '-'):<14}{str(top.get('column_name') or '-'):<14}"
              f"{str(top.get('tier') or '후보 없음'):<20}{(top.get('summary') or c['message'])[:60]}")
    return rev


def show_feasibility(api, b):
    f = call(api, "GET", f"/mapping/builds/{b['build_id']}/feasibility")
    color = G if f["inference"] == "feasible" else (Y if f["inference"] == "conditional" else R)
    print(f"   추론: {color}{f['inference_label']}{X}" + (f"   학습: {f['training_label']}" if f.get("training_label") else ""))
    for i in f["inputs"]:
        mark = {"matched": G + "● 일치  ", "probable": Y + "◐ 확인필요", "ambiguous": Y + "◐ 선택필요"}.get(
            i["feasibility"], R + "○ 없음  ")
        notes = "; ".join(i["notes"])[:70]
        print(f"   {mark}{X} {i['name']:<12} ({i['role']:<6}) → {str(i['column'] or '-'):<12} {D}{notes}{X}")
    info(f["summary"])
    return f


# ------------------------------------------------------------------ 시나리오 1
def scenario_1(api, args):
    title("시나리오 1 · 통합 데이터 → AI-Ready 데이터셋 생성")
    info("모델 입력(CU, H2SO4_2, H2O2, C/V SPEED, TEMPERATE)과 정답(A1523)이 한 테이블에 있는 데이터")

    step(1, "데이터 준비·업로드 (원천은 객체 저장소에만 둠, API 로 업로드하지 않음)")
    local = POC / "pcb_integrated"
    if not args.skip_upload:
        local.mkdir(parents=True, exist_ok=True)
        shutil.copy(args.integrated_csv, local / Path(args.integrated_csv).name)
        shutil.copy(args.annotation, local / "annotation.xlsx")
        upload(local, "pcb_integrated")

    step(2, "커넥터: 소스 등록 → 연결 테스트 → 스키마 탐색 → annotation 해석")
    src, _ = register_source(api, "PCB 에칭 통합 데이터", "s3://landing/pcb_integrated/", "*.csv",
                             "s3://landing/pcb_integrated/annotation.xlsx")
    groups = discover(api, src)
    gid = groups[0]["group_id"]
    show_annotation(api, src, gid)
    lds = register_group(api, src, gid)

    step(3, "AAS 모델 요구조건 → 후보 검색 · 요구조건 기반 적합성 판단")
    rs = parse_aas(api, Path(args.aas))
    b = build(api, rs, lds)
    show_feasibility(api, b)
    rev = show_review(api, b)

    step(4, "사용자 확인 (시연에서는 아래 규칙으로 자동 결정)")
    info("우선 추천 → 수락 / 정보 부족(단위 미확인) 1순위 → 선택 + '요구 단위와 동일' 승인 / 후보 없음 → 미매핑")
    decisions = []
    for it in rev["items"]:
        c = it["candidates"]
        top = c["candidates"][0] if c["candidates"] else None
        if c["primary"]:
            decisions.append({"input_id": it["input_id"], "decision": "accept_recommendation"})
            ok(f"{it['input_name']}: 추천 수락 → {c['primary']}")
        elif top and top["tier"] == "needs_review":
            decisions.append({"input_id": it["input_id"], "decision": "select_candidate",
                              "column_name": top["column_name"], "assume_target_unit": True})
            warn(f"{it['input_name']}: {top['column_name']} 선택 (확인 필요 항목: {', '.join(top['unknowns'])})")
        elif not it["is_required_input"]:
            decisions.append({"input_id": it["input_id"], "decision": "leave_unmapped"})
            info(f"{it['input_name']}: 선택 입력 → 미매핑")
        else:
            bad(f"{it['input_name']}: 확정할 후보 없음")
    r = call(api, "POST", f"/mapping/builds/{b['build_id']}/decisions", {"decided_by": args.user, "decisions": decisions})
    if not r["ready_to_confirm"]:
        for i in r["blocking_issues"]:
            bad(i)
        raise SystemExit("확정 불가 — 위 항목을 확인하세요")

    step(5, "매핑 명세 확정 → 명세 컬럼만 원천에서 추출 → 변환·검증 → AI-Ready 생성")
    spec = call(api, "POST", f"/mapping/builds/{b['build_id']}/confirm", {"decided_by": args.user})
    ok(f"매핑 명세: {spec['spec_id']} (hash {spec['spec_hash'][:12]})")
    for e in spec["entries"]:
        t = e.get("transform") or {}
        conv = (t.get("unit_conversion") or {})
        info(f"{e['input_name']:<12} ← {str(e['source_column']):<12} {t.get('source_dtype', '')}→{t.get('target_dtype', '')} "
             f"{('단위 ' + conv.get('source_unit', '') + '→' + conv.get('target_unit', '')) if conv else ''}")
    ds, sec = timed(call, api, "POST", f"/mapping/builds/{b['build_id']}/generate", {"output_format": "csv"})
    checks = ", ".join(k for k, v in ds["validation"]["checks"].items() if v)
    ok(f"AI-Ready 데이터셋: {ds['ai_ready_dataset_id']}  {ds['record_count']:,}행 × {ds['column_count']}열  [{sec:.1f}s]")
    info(f"검증 통과: {checks}")
    POC.mkdir(parents=True, exist_ok=True)
    out = POC / "ai_ready_pcb.csv"
    out.write_bytes(call(api, "GET", f"/mapping/datasets/{ds['ai_ready_dataset_id']}/download", raw=True))
    ok(f"다운로드: {out}")
    for line in out.read_text(encoding="utf-8").splitlines()[:4]:
        info(line)


# ------------------------------------------------------------------ 시나리오 2
def scenario_2(api, args):
    title("시나리오 2 · 원본 raw 대량 데이터(CV) → 수집 · 적합성 판정")
    info("날짜 폴더별 시간 단위 CSV(CP949). 모델 입력 중 일부(C/V SPEED, TEMPERATE)만 포함")

    step(1, "데이터 업로드")
    cv = Path(args.cv_dir).expanduser()
    if not args.skip_upload:
        if not cv.is_dir():
            raise SystemExit(f"{cv} 가 없습니다 — CV 원본 폴더를 복사해 두거나 --cv-dir 로 지정하세요")
        upload(cv, "daeduck_cv")
    else:
        info("업로드 생략 (--skip-upload)")

    step(2, "커넥터: 소스 등록 → 연결 테스트 → 스키마 탐색")
    pattern = args.cv_pattern
    src, t = register_source(api, "대덕전자 CV raw", "s3://landing/daeduck_cv/", pattern)
    try:
        groups = discover(api, src)
    except ApiError as e:
        msg = (e.body or {}).get("message", "") if isinstance(e.body, dict) else str(e.body)
        if e.status != 422 or "한도" not in msg:
            raise
        first = t["sample_files"][0].split("daeduck_cv/")[1].split("/")[0][:6]   # 예: 202408
        pattern = f"{first}*/*.csv"
        warn(f"{msg}")
        warn(f"→ 시연을 위해 첫 달만 등록합니다: pattern={pattern}")
        src, t = register_source(api, f"대덕전자 CV raw ({first})", "s3://landing/daeduck_cv/", pattern)
        groups = discover(api, src)
    g = groups[0]
    rows = call(api, "GET", f"/ingestion/sources/{src['source_id']}/groups/{g['group_id']}/preview", params={"limit": 3})
    ok("미리보기 (CP949 한글 확인):")
    for r in rows:
        info(json.dumps(r, ensure_ascii=False))
    lds = register_group(api, src, g["group_id"])

    step(3, "AAS 모델 요구조건 → 후보 검색 · 적합성 판정")
    rs = parse_aas(api, Path(args.aas))
    b = build(api, rs, lds)
    show_feasibility(api, b)
    show_review(api, b)

    step(4, "생성 시도 → 필수 입력 부족으로 보류 (강제 매핑하지 않음)")
    try:
        call(api, "POST", f"/mapping/builds/{b['build_id']}/confirm", {"decided_by": args.user})
        warn("확정되었습니다 (예상과 다름)")
    except ApiError as e:
        ok(f"생성 보류 (HTTP {e.status}) — 보완이 필요한 항목:")
        for i in (e.body or {}).get("blocking_issues", []):
            info(i)
    info("→ CU · H2SO4_2 · H2O2 가 포함된 통합 데이터(또는 원천에서 결합된 DB 뷰)가 있으면 시나리오 1과 같이 생성 가능")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--api", default="http://localhost:8002/api/v1")
    p.add_argument("--scenario", choices=["1", "2", "all"], default="all")
    p.add_argument("--aas", default=str(REPO / "test/data/pcb_etching_AAS_with_concepts.json"))
    p.add_argument("--integrated-csv", default=str(REPO / "test/data/pre_complete_after_20250901.csv"))
    p.add_argument("--annotation", default=str(REPO / "test/data/pcb_etching_rate_annotation.xlsx"))
    p.add_argument("--cv-dir", default=str(POC / "daeduck_cv"))
    p.add_argument("--cv-pattern", default="**/*.csv")
    p.add_argument("--skip-upload", action="store_true", help="이미 객체 저장소에 올라가 있으면 업로드 생략")
    p.add_argument("--user", default="euna")
    args = p.parse_args()

    try:
        h = json.loads(urllib.request.build_opener(urllib.request.ProxyHandler({}))
                       .open(args.api.split("/api/")[0] + "/health", timeout=5).read())
        ok(f"서비스 연결: {h['service']} ({h['status']})")
    except Exception:
        raise SystemExit("서비스에 연결할 수 없습니다 — docker compose -f docker-compose.poc.yml up 상태인지 확인하세요")
    t0 = time.time()
    try:
        if args.scenario in ("1", "all"):
            scenario_1(args.api, args)
        if args.scenario in ("2", "all"):
            scenario_2(args.api, args)
    except ApiError as e:
        bad(str(e))
        sys.exit(1)
    print(f"\n{B}완료 — 총 {time.time() - t0:.1f}s{X}")


if __name__ == "__main__":
    main()
