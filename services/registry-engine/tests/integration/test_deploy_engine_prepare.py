# 무엇을 보고 무엇을 못 보나: 시험 스택의 등록 서비스(HTTP)와 엔진(HTTP)을 검은 상자로 불러
# 「AASX 올리기 → 등록 → 엔진 준비(ready · real) → 깨우기 → 온라인 추론 = 직접 예측」 한 번을 본다.
# 못 보는 것: Hub 길(올리기 길만), 화면(브라우저), 여러 모델 · 큰 추론 · 학습, 틀린 입력 쪽 오류 코드.
# 필요한 환경 변수가 없으면 건너뛰지 않고 이유를 말하며 실패한다. 묶음 · facts 는 `python -m tests.integration.deploy_engine_fixture` 가 만든다.
import hashlib
import json
import os
import time
import urllib.parse
from pathlib import Path

import httpx
import pytest

from tests.integration import deploy_engine_fixture as fx

PREPARE_LIMIT = 60  # 개발 지도 7절 통합(DeployEngine) 상한. 늘리지 않는다
WAKE_LIMIT = 60
PREDICT_LIMIT = 30
VARS = ("REGISTRY_TEST_SERVICE_URL", "REGISTRY_TEST_DEPLOY_ENGINE_URL", "REGISTRY_TEST_BUNDLE", "REGISTRY_TEST_FACTS",
        "REGISTRY_TEST_ACTOR_ID")


def _env() -> dict[str, str]:
    missing = [v for v in VARS if not os.environ.get(v)]
    if missing:
        pytest.fail(f"환경 변수 {', '.join(missing)} 이 없다 — deploy_engine 표시 시험에 필요하다(README 시험 절)", pytrace=False)
    return {v: os.environ[v] for v in VARS}


def _same(got, want) -> bool:
    """정수는 형까지 같아야 하고, 실수는 상대 1e-6. 사전이면 열쇠 집합이 같고 칸마다 같다."""
    if isinstance(want, dict):
        return isinstance(got, dict) and set(got) == set(want) and all(_same(got[k], want[k]) for k in want)
    if isinstance(want, bool) or isinstance(got, bool):
        return got is want
    if isinstance(want, int):
        return isinstance(got, int) and got == want
    return isinstance(got, (int, float)) and abs(got - want) <= 1e-6 * max(1.0, abs(want))


def _wait(read, done, limit: float, poll: float = 1.0):
    """done(read()) 가 참이 될 때까지. (마지막 값, 끝났나)."""
    deadline = time.monotonic() + limit
    value = read()
    while not done(value) and time.monotonic() < deadline:
        time.sleep(poll)
        value = read()
    return value, done(value)


@pytest.mark.deploy_engine
def test_올리기부터_추론까지_엔진_답이_직접_예측과_같다(request):
    env = _env()
    svc, engine = env["REGISTRY_TEST_SERVICE_URL"].rstrip("/"), env["REGISTRY_TEST_DEPLOY_ENGINE_URL"].rstrip("/")
    actor = {"X-Actor-User-Id": env["REGISTRY_TEST_ACTOR_ID"]}
    bundle = Path(env["REGISTRY_TEST_BUNDLE"]).read_bytes()
    facts = json.loads(Path(env["REGISTRY_TEST_FACTS"]).read_text(encoding="utf-8"))
    steps: list[tuple[str, float]] = []
    clock = [time.monotonic()]

    def mark(name: str) -> None:
        now = time.monotonic()
        steps.append((name, round(now - clock[0], 1)))
        clock[0] = now

    def report() -> str:
        return " · ".join(f"{n} {s}초" for n, s in steps)

    def fail(msg: str) -> None:
        pytest.fail(f"{msg} [걸린 시간: {report()}]", pytrace=False)

    def check(r: httpx.Response, status: int, what: str) -> dict:
        if r.status_code != status:
            fail(f"{what}: {r.status_code} (기대 {status}) {r.text[:600]}")
        return r.json()

    try:
        with httpx.Client(timeout=30) as http:
            # 1 올리기 - 매번 새 셸 · 판
            shell_id, version = fx.fresh_identity()
            import tempfile
            with tempfile.TemporaryDirectory() as tmp:
                aasx = fx.build_aasx(Path(tmp) / "aas.aasx", shell_id=shell_id, version=version).read_bytes()
            digest = hashlib.sha256(aasx).hexdigest()
            up = check(http.post(f"{svc}/aasx-uploads", content=aasx, headers={**actor, "X-File-Name": "aas.aasx"}),
                       201, "AASX 올리기")
            assert up["aasx_sha256"] == digest and up["shell_id"] == shell_id, up
            assert up["version_label"] == f"{version}.0", up
            assert up["dataset"]["problem"] == "classification" and up["dataset"]["product_aas_identifier"] == fx.DATASET_URI, up
            mark("올리기")

            # 2 등록
            reg = check(http.post(f"{svc}/model-registrations", content=bundle, headers={
                **actor, "X-Aasx-Sha256": digest, "X-Model-Name": urllib.parse.quote("de 시험 AI4I"),
                "X-Task-Type": "classification", "X-Python-Version": "3.12", "X-File-Name": "bundle.zip"}),
                201, "등록")
            vid = reg["ai_model_version_id"]
            if reg["prepare_error"] is not None or not (reg["prepare"] or {}).get("job_id"):
                fail(f"등록은 됐으나 엔진 준비가 시작되지 않았다: prepare={reg['prepare']} prepare_error={reg['prepare_error']}")
            job = reg["prepare"]["job_id"]
            mark("등록")

            # 3 엔진 준비가 끝날 때까지
            last, ended = _wait(lambda: http.get(f"{engine}/prep-jobs/{job}", headers=actor).json(),
                                lambda j: j.get("status") in ("succeeded", "failed"), PREPARE_LIMIT)
            mark("준비")
            if not ended or last.get("status") != "succeeded":
                fail(f"준비 잡이 {PREPARE_LIMIT}초 안에 성공하지 못했다(끝남={ended}): {json.dumps(last, ensure_ascii=False)[:800]}")
            view = check(http.get(f"{engine}/model-versions/{vid}", headers=actor), 200, "모델 상태")
            prep, ready = view.get("prepare") or {}, view.get("readiness") or {}
            if prep.get("provenance") != "real" or ready.get("state") != "ready":
                fail(f"ready(real) 가 아니다: provenance={prep.get('provenance')} state={ready.get('state')} "
                     f"missing={ready.get('missing')} conflicts={ready.get('conflicts')}")

            # 4 깨우기
            check(http.post(f"{engine}/model-versions/{vid}/wake", headers=actor), 202, "깨우기")
            try:
                def serving() -> dict:
                    return http.get(f"{engine}/model-versions/{vid}", headers=actor).json().get("serving") or {}
                state, on = _wait(serving, lambda s: s.get("state") in ("on", "failed"), WAKE_LIMIT)
                mark("깨우기")
                if state.get("state") != "on":
                    fail(f"{WAKE_LIMIT}초 안에 on 이 되지 못했다: {state}")

                # 5 온라인 추론 = 직접 예측
                reply = None
                deadline = time.monotonic() + PREDICT_LIMIT
                while True:
                    reply = http.post(f"{engine}/model-versions/{vid}/predict", headers=actor, json={
                        "aas_composition_id": reg["aas_composition_id"], "rows": facts["rows"]})
                    if reply.status_code != 503 or time.monotonic() > deadline:
                        break
                    time.sleep(2)
                mark("추론")
                body = check(reply, 200, "온라인 추론")
                if body.get("provenance") != "real":
                    fail(f"추론 출처가 real 이 아니다: {body.get('provenance')}")
                got, want = body["predictions"], facts["predictions"]
                if len(got) != len(want):
                    fail(f"답 줄 수가 다르다: 서빙 {len(got)} · 직접 {len(want)}")
                bad = [i for i, (g, w) in enumerate(zip(got, want)) if not _same(g, w)]
                if bad:
                    fail(f"직접 예측과 다른 줄 {bad}: 서빙 {[got[i] for i in bad[:3]]} · 직접 {[want[i] for i in bad[:3]]}")
            finally:
                http.post(f"{engine}/model-versions/{vid}/sleep", headers=actor)
    finally:
        line = f"[deploy_engine 시험 단계별 초] {report()}"
        reporter = request.config.pluginmanager.get_plugin("terminalreporter")
        if reporter is not None:
            reporter.write_line(line)
        request.node.user_properties.append(("steps", report()))
