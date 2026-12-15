# 무엇을 보고 무엇을 못 보나: 시험 스택의 등록 서비스(HTTP) · 엔진(HTTP) · 시험 PG(psycopg)를 검은 상자로 불러
# 「AASX 올리기 → 등록 → 엔진 준비(ready · real) → 화면 없이 읽기 한 번에 계약이 데이터셋 판 메타에 적힘 →
# 엔진 metadata_form = 저장값 → 메타 한 칸을 바꾸면 다시 쓰기가 되돌림 → 바꾼 칸으로 엔진 접수가
# training.contract_drift 로 거절」 한 번을 본다. 묶음은 엔진이 학습할 수 있는 catboost AI4I 판이다(추론 끝 시험의 sklearn
# 묶음은 엔진이 알고리즘으로 잇지 못해 접수 맞대기에 닿지 않는다). 엔진이 그 판을 학습할 수 없다고 하면 까닭을 대고 실패한다.
# 못 보는 것: 화면(브라우저), Hub 길, 접수가 받아져 학습이 도는 길(거절 길만 본다), 여러 판 · 여러 데이터셋, 학습 결과,
# 학습할 수 없는 판(trainable false)의 거울.
# 필요한 환경 변수가 없으면 건너뛰지 않고 이름을 대며 실패한다. AASX 는 본(REGISTRY_TEST_TRAIN_AASX)의 셸 id 만 새로 바꿔 쓴다.
import hashlib
import json
import os
import re
import tempfile
import time
import urllib.parse
from pathlib import Path

import httpx
import psycopg
import pytest

from tests.integration import deploy_engine_fixture as fx
from tests.integration.test_deploy_engine_prepare import PREPARE_LIMIT, _same, _wait

REST_LIMIT = 30  # 준비를 뺀 나머지 상한(초). 늘리지 않는다
KEY = "aiworks_train_contract"
TRAIN_VARS = (
    "REGISTRY_TEST_SERVICE_URL", "REGISTRY_TEST_DEPLOY_ENGINE_URL", "REGISTRY_TEST_ACTOR_ID",
    "REGISTRY_TEST_DB_URL",  # 시험 스택 PG - 판 메타를 읽고 씨앗 행을 넣고 지운다
    "REGISTRY_TEST_TRAIN_BUNDLE",  # 엔진이 학습할 수 있는 모델 묶음 zip(catboost AI4I)
    "REGISTRY_TEST_TRAIN_AASX",  # 그 묶음과 짝인 AASX 본 - 셸 id 만 돌 때마다 새로
)


def _env() -> dict[str, str]:
    missing = [v for v in TRAIN_VARS if not os.environ.get(v)]
    if missing:
        pytest.fail(f"환경 변수 {', '.join(missing)} 이 없다 - deploy_engine 표시 시험에 필요하다(README 시험 절)", pytrace=False)
    return {v: os.environ[v] for v in TRAIN_VARS}


def _deep_same(got, want) -> int:
    """칸마다 같은지 본다. 같으면 맞댄 끝 칸 수, 다르면 -1."""
    if isinstance(want, dict):
        if not isinstance(got, dict) or set(got) != set(want):
            return -1
        parts = [_deep_same(got[k], want[k]) for k in want]
        return -1 if -1 in parts else sum(parts)
    if isinstance(want, list):
        if not isinstance(got, list) or len(got) != len(want):
            return -1
        parts = [_deep_same(g, w) for g, w in zip(got, want)]
        return -1 if -1 in parts else sum(parts)
    if want is None or isinstance(want, str):
        return 1 if got == want and type(got) is type(want) else -1
    return 1 if _same(got, want) else -1


def _folded_keys(value) -> list[str]:
    """어느 깊이든 열쇠를 접은(소문자 · a-z0-9) 꼴로 모은다."""
    if isinstance(value, dict):
        return [re.sub(r"[^a-z0-9]", "", str(k).lower()) for k in value] + [
            f for v in value.values() for f in _folded_keys(v)]
    if isinstance(value, list):
        return [f for v in value for f in _folded_keys(v)]
    return []


def _stored(conn: psycopg.Connection, composition_id: int, vid: int):
    """짝의 데이터셋 현재 판 메타에서 그 판의 계약(없으면 None)."""
    row = conn.execute(
        f"SELECT v.metadata -> '{KEY}' -> %s FROM aas_composition c JOIN ai_dataset d ON d.ai_dataset_id = c.ai_dataset_id"
        " JOIN dataset_version v ON v.aid_version_id = d.current_dataset_version_id WHERE c.aas_composition_id = %s",
        (str(vid), composition_id)).fetchone()
    return row[0] if row else None


def _drift(conn: psycopg.Connection, composition_id: int, vid: int) -> None:
    """메타의 그 판 계약 한 칸(target.name)만 바꾼다."""
    conn.execute(
        "UPDATE dataset_version SET metadata = jsonb_set(metadata, %s::text[], '\"drifted_target\"'::jsonb)"
        " WHERE aid_version_id = (SELECT d.current_dataset_version_id FROM aas_composition c"
        " JOIN ai_dataset d ON d.ai_dataset_id = c.ai_dataset_id WHERE c.aas_composition_id = %s)",
        ([KEY, str(vid), "target", "name"], composition_id))


def _seed(conn: psycopg.Connection, actor: str, vid: int, columns: int) -> dict[str, int]:
    """AI-Ready 데이터셋 씨앗 행 사슬. 엔진 tests/integration/conftest.py:176-235(ready_dataset)의 꼴이다."""
    ids: dict[str, int] = {}
    tag = hashlib.sha256(f"{vid}-{time.time_ns()}".encode()).hexdigest()
    ids["storage"] = conn.execute(
        "INSERT INTO storage_object (bucket_name, object_key, file_name, size_bytes, content_hash, created_at)"
        " VALUES ('aas-datasets', %s, 'data.csv', 1, %s, now()) RETURNING storage_object_id",
        (f"ready/de-train-contract-{tag[:16]}", tag)).fetchone()[0]
    ids["legacy"] = conn.execute(
        "INSERT INTO legacy_dataset (app_user_id, storage_object_id) VALUES (%s, %s) RETURNING legacy_dataset_id",
        (int(actor), ids["storage"])).fetchone()[0]
    ids["build"] = conn.execute(
        "INSERT INTO dataset_build (legacy_dataset_id, ai_model_version_id) VALUES (%s, %s) RETURNING dataset_build_id",
        (ids["legacy"], vid)).fetchone()[0]
    ids["ready"] = conn.execute(
        "INSERT INTO ai_ready_dataset (dataset_build_id, storage_object_id, format, record_count, name, version, column_count)"
        " VALUES (%s, %s, 'csv', 1, 'de-train-contract', 'seed', %s) RETURNING ai_ready_dataset_id",
        (ids["build"], ids["storage"], columns)).fetchone()[0]
    return ids


def _unseed(db_url: str, ids: dict[str, int]) -> None:
    with psycopg.connect(db_url, connect_timeout=5, autocommit=True) as conn:
        for table, col, key in (("ai_ready_dataset", "ai_ready_dataset_id", "ready"), ("dataset_build", "dataset_build_id", "build"),
                                ("legacy_dataset", "legacy_dataset_id", "legacy"), ("storage_object", "storage_object_id", "storage")):
            if key in ids:
                conn.execute(f"DELETE FROM {table} WHERE {col} = %s", (ids[key],))


def _body(reg: dict, form: dict, ready: int) -> dict:
    """접수 몸통 꼴: 엔진 tests/integration/test_train_shape_submit.py:49-58(_body). 값만 계약에서 따온다."""
    return {"aas_composition_id": reg["aas_composition_id"], "ai_ready_dataset_id": ready,
            "ai_model_version_id": form["ai_model_version_id"], "algorithm": form["algorithm"],
            "target_name": form["target"]["name"], "problem_type": form["problem_type"],
            "split": {"train_ratio": 0.8, "test_ratio": 0.2}}


class _Run:
    """한 번의 시험이 쓰는 주소 · 머리글 · 단계별 초. HTTP 한 번의 결과를 검사하는 손도 여기 둔다."""

    def __init__(self, env: dict[str, str], http: httpx.Client) -> None:
        self.svc, self.engine = env["REGISTRY_TEST_SERVICE_URL"].rstrip("/"), env["REGISTRY_TEST_DEPLOY_ENGINE_URL"].rstrip("/")
        self.actor_id = env["REGISTRY_TEST_ACTOR_ID"]
        self.actor = {"X-Actor-User-Id": self.actor_id}
        self.http, self.steps, self._t = http, [], time.monotonic()

    def mark(self, name: str) -> None:
        now = time.monotonic()
        self.steps.append((name, round(now - self._t, 1)))
        self._t = now

    def report(self) -> str:
        return " · ".join(f"{n} {s}초" for n, s in self.steps)

    def fail(self, msg: str) -> None:
        pytest.fail(f"{msg} [걸린 시간: {self.report()}]", pytrace=False)

    def check(self, r: httpx.Response, status: int, what: str) -> dict:
        if r.status_code != status:
            self.fail(f"{what}: {r.status_code} (기대 {status}) {r.text[:600]}")
        return r.json()


def _register(run: _Run, bundle: bytes, template: Path) -> dict:
    """올리기 → 등록 (test_deploy_engine_prepare 와 같은 길). AASX 는 본의 셸 id 만 새로."""
    shell_id, _ = fx.fresh_identity()
    with tempfile.TemporaryDirectory() as tmp:
        aasx = fx.reshell_aasx(template, Path(tmp) / "aas.aasx", shell_id=shell_id).read_bytes()
    digest = hashlib.sha256(aasx).hexdigest()
    run.check(run.http.post(f"{run.svc}/aasx-uploads", content=aasx, headers={**run.actor, "X-File-Name": "aas.aasx"}), 201, "AASX 올리기")
    reg = run.check(run.http.post(f"{run.svc}/model-registrations", content=bundle, headers={
        **run.actor, "X-Aasx-Sha256": digest, "X-Model-Name": urllib.parse.quote("de 시험 학습 계약"),
        "X-Task-Type": "classification", "X-Python-Version": "3.12", "X-File-Name": "bundle.zip"}), 201, "등록")
    if reg["prepare_error"] is not None or not (reg["prepare"] or {}).get("job_id"):
        run.fail(f"등록은 됐으나 엔진 준비가 시작되지 않았다: prepare={reg['prepare']} prepare_error={reg['prepare_error']}")
    return reg


def _await_ready(run: _Run, vid: int) -> None:
    """엔진 판 상태가 끝날 때까지. ready · real 이 아니면 그 상태와 까닭을 대고 실패한다."""
    view, ended = _wait(lambda: run.http.get(f"{run.de}/model-versions/{vid}", headers=run.actor).json(),
                        lambda v: (v.get("prepare") or {}).get("status") in ("succeeded", "failed"), PREPARE_LIMIT)
    prep, ready = view.get("prepare") or {}, view.get("readiness") or {}
    if not ended or prep.get("provenance") != "real" or ready.get("state") != "ready":
        run.fail(f"ready(real) 가 아니다(끝남={ended}): prepare.status={prep.get('status')} provenance={prep.get('provenance')} "
                 f"state={ready.get('state')} missing={ready.get('missing')} conflicts={ready.get('conflicts')}")


def _assert_mirror(run: _Run, db: psycopg.Connection, reg: dict) -> dict:
    """화면 없이 읽기 한 번 → 계약이 적힘 → 엔진 metadata_form = 저장값. metadata_form 을 돌려준다."""
    vid = reg["ai_model_version_id"]
    row = run.check(run.http.get(f"{run.svc}/model-registrations/{vid}", headers=run.actor), 200, "등록 읽기")
    if row.get("train_contract") != {"present": True, "notice": None}:
        run.fail(f"읽기 한 번에 계약이 적히지 않았다: train_contract={row.get('train_contract')}")
    run.mark("읽기")
    form = run.check(run.http.get(f"{run.de}/model-versions/{vid}/train-contract", headers=run.actor), 200, "엔진 학습 계약")["metadata_form"]
    stored = _stored(db, reg["aas_composition_id"], vid)
    cells = _deep_same(stored, form)
    print(f"[맞댄 끝 칸] {cells}")
    assert cells > 0, f"저장값이 metadata_form 과 칸마다 같지 않다(칸 수 {cells}): stored={json.dumps(stored, ensure_ascii=False)[:400]}"
    assert "params" not in stored, "저장값에 params 열쇠가 있다"
    assert "targetvariable" not in _folded_keys(stored), "저장값 어느 깊이에 targetvariable 로 접히는 열쇠가 있다"
    assert stored["ai_model_version_id"] == vid, stored
    return form


def _assert_resync_repairs(run: _Run, db: psycopg.Connection, reg: dict, form: dict) -> None:
    """메타 한 칸을 바꾼 뒤 등록 서비스 다시 쓰기 → written · 저장값이 다시 metadata_form 과 같다."""
    vid = reg["ai_model_version_id"]
    _drift(db, reg["aas_composition_id"], vid)
    out = run.check(run.http.post(f"{run.svc}/model-registrations/{vid}/train-contract", headers=run.actor), 200, "계약 다시 쓰기")
    if out.get("status") != "written":
        run.fail(f"다시 쓰기 status 가 written 이 아니다: {out}")
    again = _deep_same(_stored(db, reg["aas_composition_id"], vid), form)
    assert again > 0, f"다시 쓴 저장값이 metadata_form 과 다르다(칸 수 {again})"


def _assert_drift_rejected(run: _Run, db: psycopg.Connection, reg: dict, form: dict, seeded: dict) -> None:
    """씨앗 + 메타 한 칸 변경 → 접수 400 · training.contract_drift (거절 길만, 잡이 생기는 길은 없다)."""
    if form.get("trainable") is not True:  # 엔진은 학습 못 하는 판을 맞대기 앞에서 model_not_trainable 로 거절한다
        run.fail(f"고른 판이 학습할 수 없다(reason={form.get('reason')}, algorithm={form.get('algorithm')}) — 접수 맞대기에 "
                 "닿지 못한다. REGISTRY_TEST_TRAIN_BUNDLE 이 엔진이 학습할 수 있는 묶음(catboost AI4I)인지 본다")
    seeded.update(_seed(db, run.actor_id, reg["ai_model_version_id"], len(form["features"]) + 1))
    _drift(db, reg["aas_composition_id"], reg["ai_model_version_id"])
    bad = run.http.post(f"{run.de}/train-runs", json=_body(reg, form, seeded["ready"]), headers=run.actor)
    try:
        code = (bad.json().get("error") or {}).get("code")
    except ValueError:
        code = None
    if bad.status_code != 400 or code != "training.contract_drift":
        run.fail(f"접수가 contract_drift 로 거절되지 않았다: {bad.status_code} code={code} "
                 f"(다른 코드면 앞 검사에서 막힌 것 - 씨앗 · 몸통 확인) {bad.text[:400]}")


@pytest.mark.deploy_engine
def test_올리기_뒤_계약이_메타에_적히고_어긋나면_엔진이_거절하고_다시_쓰면_되돌린다(request):
    env = _env()
    db_url, bundle = env["REGISTRY_TEST_DB_URL"], Path(env["REGISTRY_TEST_TRAIN_BUNDLE"]).read_bytes()
    template = Path(env["REGISTRY_TEST_TRAIN_AASX"])
    seeded: dict[str, int] = {}
    with httpx.Client(timeout=30) as http:
        run = _Run(env, http)
        try:
            with psycopg.connect(db_url, connect_timeout=5, autocommit=True) as db:
                reg = _register(run, bundle, template)
                vid = reg["ai_model_version_id"]
                run.mark("올리기·등록")
                _await_ready(run, vid)
                run.mark("준비")
                form = _assert_mirror(run, db, reg)
                run.mark("맞대기")
                _assert_resync_repairs(run, db, reg, form)
                run.mark("되돌리기")
                _assert_drift_rejected(run, db, reg, form, seeded)
                run.mark("접수 거절")
                _assert_resync_repairs(run, db, reg, form)  # 바꾼 칸을 되돌려 둔다
                run.mark("다시 되돌리기")
                rest = sum(s for n, s in run.steps if n != "준비")
                assert rest <= REST_LIMIT, f"준비를 뺀 나머지가 {REST_LIMIT}초를 넘었다: {run.report()}"
        finally:
            if seeded:
                _unseed(db_url, seeded)  # 넣은 씨앗 행을 지운다
            line = f"[deploy_engine 시험 단계별 초] {run.report()}"
            reporter = request.config.pluginmanager.get_plugin("terminalreporter")
            if reporter is not None:
                reporter.write_line(line)
            request.node.user_properties.append(("steps", run.report()))
