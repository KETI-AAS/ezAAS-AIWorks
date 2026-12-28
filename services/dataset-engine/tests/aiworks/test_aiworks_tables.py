"""AI Works 테이블 기록 통합 테스트 — 실제 PostgreSQL 이 필요하다.

AIWORKS_TEST_DATABASE_URL 이 있을 때만 실행한다. 공통 스키마(aiworks)를 건드리지 않도록
같은 구조의 임시 스키마를 만들어 쓰고, 끝나면 지운다.

  AIWORKS_TEST_DATABASE_URL=postgresql://aas:...@127.0.0.1:55432/aas poetry run pytest tests/aiworks -q
"""
from __future__ import annotations

import json
import os
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

DSN = os.getenv("AIWORKS_TEST_DATABASE_URL", "")
pytestmark = pytest.mark.skipif(not DSN, reason="AIWORKS_TEST_DATABASE_URL 미설정 — AI Works 테이블 통합 테스트 생략")

TABLES = ["app_user", "storage_object", "ai_model", "model_version", "ai_dataset", "dataset_version",
          "aas_composition", "aas_instance", "legacy_dataset", "dataset_build", "ai_ready_dataset", "audit_log"]
USER = "data-user@aiworks.test"


@pytest.fixture()
def schema():
    psycopg = pytest.importorskip("psycopg")
    from psycopg import sql

    name = f"aiworks_test_{uuid.uuid4().hex[:8]}"
    with psycopg.connect(DSN, autocommit=True) as conn:
        conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(name)))
        for t in TABLES:  # 열·기본값·identity·CHECK·고유 인덱스를 그대로 복제 (FK 는 복제되지 않음)
            conn.execute(sql.SQL("CREATE TABLE {}.{} (LIKE aiworks.{} INCLUDING ALL)").format(
                sql.Identifier(name), sql.Identifier(t), sql.Identifier(t)))
        try:
            yield name
        finally:
            conn.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(name)))


def _q(schema: str, query: str, params: tuple = ()):
    import psycopg
    from psycopg import sql

    with psycopg.connect(DSN) as conn, conn.cursor() as cur:
        cur.execute(sql.SQL("SET search_path TO {}").format(sql.Identifier(schema)))
        cur.execute(query, params)
        return cur.fetchall() if cur.description else None


def _seed(schema: str, aas_id: str) -> int:
    _q(schema, "INSERT INTO app_user (email, created_at) VALUES (%s, now())", (USER,))
    so = _q(schema, "INSERT INTO storage_object (bucket_name, object_key, file_name, size_bytes, created_at) "
                    "VALUES ('aas-models', 'models/motor/1.0/model.bin', 'model.bin', 1, now()) "
                    "RETURNING storage_object_id")[0][0]
    mid = _q(schema, "INSERT INTO ai_model (name, task_type, product_aas_identifier) VALUES ('motor', 'regression', %s) "
                     "RETURNING ai_model_id", (aas_id,))[0][0]
    vid = _q(schema, "INSERT INTO model_version (ai_model_id, storage_object_id, storage, content_hash, contact_information, "
                     "kind_of_learning, inputs, outputs, training_results, details, ai_type_specific_information) "
                     "VALUES (%s, %s, 's3://aas-models/models/motor/1.0/', %s, '{}', '{}', '{}', '{}', '{}', '{}', '{}') "
                     "RETURNING ai_model_version_id", (mid, so, "0" * 64))[0][0]
    _q(schema, "UPDATE ai_model SET current_model_version_id = %s WHERE ai_model_id = %s", (vid, mid))
    return vid


@pytest.fixture()
def aiworks_client(tmp_path, schema, monkeypatch):
    monkeypatch.setenv("AIWORKS_DATABASE_URL", DSN)
    monkeypatch.setenv("AIWORKS_DB_SCHEMA", schema)
    monkeypatch.setenv("AIWORKS_CURRENT_USER_EMAIL", USER)
    monkeypatch.setenv("AIWORKS_ALLOW_LOCAL_STORE", "1")  # 시험은 RustFS 대신 로컬 폴더 저장소 (같은 버킷 구조)
    from app.main import create_app
    from app.mapping.config import Settings
    from app.mapping.services.pipeline import MappingService

    s = Settings()
    s.data_dir = tmp_path / "data"
    return TestClient(create_app(MappingService(s)))


def _to_confirmed(c, schema, aas_env, legacy_bytes, legacy_meta) -> tuple[int, str, str]:
    vid = _seed(schema, aas_env["assetAdministrationShells"][0]["id"])

    rid = c.post("/api/v1/mapping/requirements/parse", json=aas_env).json()["requirement_set_id"]
    r = c.post("/api/v1/mapping/legacy-datasets", files={"file": ("legacy_motor_data.csv", legacy_bytes, "text/csv")},
               data={"metadata": legacy_meta})
    assert r.status_code == 201, r.text
    lid = r.json()["legacy_dataset_id"]
    r = c.post("/api/v1/mapping/builds", json={"requirement_set_id": rid, "legacy_dataset_id": lid, "top_k": 5})
    assert r.status_code == 201, r.text
    bid = r.json()["build_id"]
    r = c.post(f"/api/v1/mapping/builds/{bid}/decisions", json={"decisions": [
        {"input_id": "in_01", "decision": "accept_recommendation"},
        {"input_id": "in_02", "decision": "accept_recommendation"},
        {"input_id": "in_03", "decision": "accept_recommendation"},
        {"input_id": "in_04", "decision": "leave_unmapped"}]})
    assert r.status_code == 200, r.text
    assert c.post(f"/api/v1/mapping/builds/{bid}/confirm", json={}).status_code == 201
    return vid, lid, bid


def _object(schema: str, so_id: int) -> tuple:
    return _q(schema, "SELECT bucket_name, object_key, object_type, content_hash IS NOT NULL, size_bytes > 0 "
                      "FROM storage_object WHERE storage_object_id = %s", (so_id,))[0]


def test_every_step_is_recorded(aiworks_client, schema, aas_env, legacy_bytes, legacy_meta):
    c = aiworks_client
    vid, lid, bid = _to_confirmed(c, schema, aas_env, legacy_bytes, legacy_meta)
    g = c.post(f"/api/v1/mapping/builds/{bid}/generate",   # 기존 화면 호환: 한 번에 ② → ③
               json={"output_format": "csv", "processing": {"missing_values": "drop_rows"}})
    assert g.status_code == 200, g.text

    # legacy_dataset: 사용자 ②, 원본 storage_object, 컬럼 스키마
    (ld,) = _q(schema, "SELECT legacy_dataset_id, app_user_id, storage_object_id, record_count, column_schema, "
                       "connection_config->>'service_id' FROM legacy_dataset")
    uid = _q(schema, "SELECT app_user_id FROM app_user WHERE email = %s", (USER,))[0][0]
    assert ld[1] == uid and ld[2] is not None and ld[3] == 200 and len(ld[4]) > 0 and ld[5] == lid
    lo = _object(schema, ld[2])   # ① 원본은 legacy/{id}/original/ 에, 해시·크기와 함께
    assert lo[0] == "legacy" and "/original/" in lo[1] and lo[2] == "legacy_raw" and lo[3] and lo[4]

    # dataset_build: 모델 버전, 단계, 매핑 명세, 전처리·미리보기 결과
    (b,) = _q(schema, "SELECT dataset_build_id, legacy_dataset_id, ai_model_version_id, current_step, mapping_result, "
                      "preprocessing_result, preview_result, completed_at, standard_storage_object_id FROM dataset_build")
    assert b[1] == ld[0] and b[2] == vid and b[3] == "completed" and b[7] is not None
    assert b[4]["build_id"] == bid and b[4]["spec"]["entries"] and b[4]["states"]["in_01"]["status"] == "confirmed"
    assert b[5]["passed"] is True and b[5]["processing"]["missing_values"] == "drop_rows"
    assert b[6]["record_count"] == 198 and b[6]["sample_rows"]
    so = _object(schema, b[8])    # ② 표준 데이터 파일 → standard 버킷
    assert so[0] == "standard" and so[1].endswith(f"/{bid}/data.csv") and so[2] == "standard" and so[3] and so[4]
    assert b[5]["standard"]["storage_object_id"] == b[8] and b[5]["standard"]["record_count"] == 198
    assert b[5]["specialized"]["steps"] == []          # ③ 특화 전처리는 아직 없음 (그대로 넘김)
    spec_so = _object(schema, b[4]["spec_storage_object_id"])
    assert spec_so[0] == "standard" and spec_so[1].endswith("/mapping-spec.json")

    # ai_ready_dataset + 파일 storage_object
    (a,) = _q(schema, "SELECT a.dataset_build_id, a.record_count, a.format, so.object_type, so.content_hash, "
                      "so.bucket_name, a.aas_storage_object_id FROM ai_ready_dataset a JOIN storage_object so USING (storage_object_id)")
    assert a[:6] == (b[0], 198, "csv", "ai_ready", g.json()["content_hash"], "ai-ready")
    aas = _object(schema, a[6])   # ③ 데이터셋 AAS(카탈로그) 파일
    assert aas[0] == "ai-ready" and aas[1].endswith("/aas.json") and aas[2] == "dataset_aas" and aas[3] and aas[4]

    # audit_log: 각 단계가 사용자 ② 이름으로, 대상 행 번호와 함께
    logs = {r[0]: r for r in _q(schema, "SELECT action, actor_app_user_id, target_table, target_id FROM audit_log")}
    for action, table in [("upload.stored", "storage_object"), ("legacy.registered", "legacy_dataset"),
                          ("build.created", "dataset_build"), ("build.decisions", "dataset_build"),
                          ("spec.confirmed", "dataset_build"), ("standard.generated", "dataset_build"),
                          ("dataset.generated", "ai_ready_dataset")]:
        assert action in logs, action
        assert logs[action][1] == uid and logs[action][2] == table and logs[action][3] is not None, logs[action]


def test_unregistered_model_is_rejected(aiworks_client, schema, aas_env, legacy_bytes, legacy_meta):
    """모델이 ai_model 에 없으면 빌드를 만들지 않고 409 와 사유를 돌려준다 (파일에도 남기지 않음)."""
    c = aiworks_client
    _q(schema, "INSERT INTO app_user (email, created_at) VALUES (%s, now())", (USER,))
    rid = c.post("/api/v1/mapping/requirements/parse", json=aas_env).json()["requirement_set_id"]
    lid = c.post("/api/v1/mapping/legacy-datasets", files={"file": ("m.csv", legacy_bytes, "text/csv")},
                 data={"metadata": legacy_meta}).json()["legacy_dataset_id"]
    r = c.post("/api/v1/mapping/builds", json={"requirement_set_id": rid, "legacy_dataset_id": lid})
    assert r.status_code == 409 and "등록되어 있지 않아" in json.dumps(r.json(), ensure_ascii=False)
    assert _q(schema, "SELECT count(*) FROM dataset_build")[0][0] == 0


def test_model_registered_with_product_uri_is_found_by_shell_id(aiworks_client, schema, aas_env, legacy_bytes, legacy_meta):
    """모델 등록(RegistryEngine)처럼 ai_model 에는 제품 URI 를, 셸 id 는 aas_instance 에 둔 경우도 모델을 찾는다."""
    c = aiworks_client
    shell_id = aas_env["assetAdministrationShells"][0]["id"]
    vid = _seed(schema, "urn:product:motor:v1")  # 제품 URI — 셸 id 와 다르다
    uid = _q(schema, "SELECT app_user_id FROM app_user WHERE email = %s", (USER,))[0][0]
    mid = _q(schema, "SELECT ai_model_id FROM model_version WHERE ai_model_version_id = %s", (vid,))[0][0]
    did = _q(schema, "INSERT INTO ai_dataset (name, task_type, product_aas_identifier) VALUES ('motor data', 'regression', 'urn:product:motor-data:v1') RETURNING ai_dataset_id")[0][0]
    cid = _q(schema, "INSERT INTO aas_composition (app_user_id, ai_dataset_id, ai_model_id) VALUES (%s, %s, %s) "
                     "RETURNING aas_composition_id", (uid, did, mid))[0][0]
    _q(schema, "INSERT INTO aas_instance (aas_composition_id, aas_identifier, aas_json) VALUES (%s, %s, '{}') "
               "RETURNING aas_instance_id", (cid, shell_id))

    rid = c.post("/api/v1/mapping/requirements/parse", json=aas_env).json()["requirement_set_id"]
    lid = c.post("/api/v1/mapping/legacy-datasets", files={"file": ("m.csv", legacy_bytes, "text/csv")},
                 data={"metadata": legacy_meta}).json()["legacy_dataset_id"]
    r = c.post("/api/v1/mapping/builds", json={"requirement_set_id": rid, "legacy_dataset_id": lid})
    assert r.status_code == 201, r.text
    assert _q(schema, "SELECT ai_model_version_id FROM dataset_build")[0][0] == vid


def test_missing_user_is_rejected(aiworks_client, schema, legacy_bytes, legacy_meta):
    r = aiworks_client.post("/api/v1/mapping/legacy-datasets",
                            files={"file": ("m.csv", legacy_bytes, "text/csv")}, data={"metadata": legacy_meta})
    assert r.status_code == 409 and "seed_aiworks" in r.text


def test_standard_then_ai_ready_as_separate_calls(aiworks_client, schema, aas_env, legacy_bytes, legacy_meta):
    """② 표준 데이터와 ③ AI-Ready 를 따로 부르면, 그 사이에 DB 에는 표준 단계까지만 남는다."""
    c = aiworks_client
    _, _, bid = _to_confirmed(c, schema, aas_env, legacy_bytes, legacy_meta)
    assert c.post(f"/api/v1/mapping/builds/{bid}/ai-ready", json={}).status_code == 409   # 표준 데이터 전

    r = c.post(f"/api/v1/mapping/builds/{bid}/standard", json={"processing": {"missing_values": "drop_rows"}})
    assert r.status_code == 200, r.text
    assert r.json()["record_count"] == 198 and r.json()["storage"]["data_uri"]
    (b,) = _q(schema, "SELECT current_step, standard_storage_object_id FROM dataset_build")
    assert b[0] == "standard_ready" and b[1] is not None
    assert _q(schema, "SELECT count(*) FROM ai_ready_dataset")[0][0] == 0

    r = c.post(f"/api/v1/mapping/builds/{bid}/ai-ready", json={"output_format": "csv"})
    assert r.status_code == 200, r.text
    assert r.json()["lineage"]["standard"]["uri"]
    assert _q(schema, "SELECT current_step FROM dataset_build")[0][0] == "completed"
    assert _q(schema, "SELECT count(*) FROM ai_ready_dataset WHERE aas_storage_object_id IS NOT NULL")[0][0] == 1


def test_files_are_removed_when_db_record_fails(aiworks_client, schema, aas_env, legacy_bytes, legacy_meta):
    """DB 기록이 실패한 단계의 파일은 저장소에 남지 않는다 (경로 없는 파일 방지)."""
    from app.storage_layout import BUCKETS

    c = aiworks_client
    _, _, bid = _to_confirmed(c, schema, aas_env, legacy_bytes, legacy_meta)
    store = c.app.state.ingestion.store
    rec = c.app.state.mapping.repo.recorder
    orig = rec.on_build

    def failing(build, rs, spec=None):
        if build.standard is not None:
            raise RuntimeError("DB down")
        return orig(build, rs, spec)

    rec.on_build = failing
    with pytest.raises(RuntimeError):
        c.post(f"/api/v1/mapping/builds/{bid}/standard", json={})
    assert [k for k in store.list_keys(BUCKETS.standard) if f"/{bid}/" in k] == []
    assert _q(schema, "SELECT standard_storage_object_id FROM dataset_build")[0][0] is None


def _contract(schema: str, vid: int, target: str) -> None:
    """RegistryEngine 이 짝 데이터셋의 현재 판에 적는 학습 계약과 같은 자리 · 같은 꼴."""
    mid = _q(schema, "SELECT ai_model_id FROM model_version WHERE ai_model_version_id = %s", (vid,))[0][0]
    did = _q(schema, "INSERT INTO ai_dataset (name, task_type, product_aas_identifier) VALUES ('d', 'classification', 'urn:d') "
                     "RETURNING ai_dataset_id")[0][0]
    meta = {"aiworks_train_contract": {str(vid): {"target": {"name": target}}, str(vid + 1): {"target": {"name": "other"}}}}
    dv = _q(schema, "INSERT INTO dataset_version (aid_id, storage, content_hash, size_information, metadata) "
                    "VALUES (%s, 's3://d/', %s, '{}', %s) RETURNING aid_version_id", (did, "0" * 64, json.dumps(meta)))[0][0]
    _q(schema, "UPDATE ai_dataset SET current_dataset_version_id = %s WHERE ai_dataset_id = %s", (dv, did))
    _q(schema, "INSERT INTO aas_composition (app_user_id, ai_model_id, ai_dataset_id) "
               "SELECT app_user_id, %s, %s FROM app_user", (mid, did))


def _parsed_targets(client, env: dict) -> list[str]:
    r = client.post("/api/v1/mapping/requirements/parse?include_targets=true", json=env)
    assert r.status_code == 201, r.text
    return [i["name"] for i in r.json()["inputs"] if i["role"] == "target"]


def test_training_target_comes_from_train_contract(aiworks_client, schema):
    """출력 둘인 모델: 계약이 정한 정답만 요구한다. 계약이 AAS 의 TargetVariable 보다 먼저다."""
    path = Path(__file__).parents[1] / "mapping" / "fixtures" / "trained_model_aas.json"
    env = json.loads(path.read_text(encoding="utf-8"))
    _seed(schema, "urn:other-model")
    assert _parsed_targets(aiworks_client, env) == ["y"]  # 미등록 모델: AAS 의 TargetVariable
    vid = _q(schema, "UPDATE ai_model SET product_aas_identifier = %s RETURNING current_model_version_id",
             (env["assetAdministrationShells"][0]["id"],))[0][0]
    assert _parsed_targets(aiworks_client, env) == ["y"]  # 계약이 아직 없음: TargetVariable
    _contract(schema, vid, "probability")  # 두 출처가 갈리게 해 어느 쪽을 읽었는지 가른다
    assert _parsed_targets(aiworks_client, env) == ["probability"]
