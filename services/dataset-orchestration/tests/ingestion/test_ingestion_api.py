"""HTTP API: 커넥터 유형 → 소스 생성 → 테스트 → 탐색 → 등록 → (매핑) → 생성."""
from .conftest import csv_config


def test_ingestion_to_ai_ready_via_api(ing_client, landing, aas_env):
    c = ing_client
    types = c.get("/api/v1/ingestion/connector-types").json()
    assert types[0]["type"] == "csv" and "location" in types[0]["config_schema"]["properties"]

    src = c.post("/api/v1/ingestion/sources", json={"name": "motor", "connector_type": "csv",
                                                     "config": csv_config(landing)})
    assert src.status_code == 201, src.text
    sid = src.json()["source_id"]
    assert c.post(f"/api/v1/ingestion/sources/{sid}/test").json()["ok"]
    groups = c.post(f"/api/v1/ingestion/sources/{sid}/discover").json()["groups"]
    gid = next(g["group_id"] for g in groups if g["file_count"] == 3)
    assert len(c.get(f"/api/v1/ingestion/sources/{sid}/groups/{gid}/preview?limit=5").json()) == 5
    lds = c.post(f"/api/v1/ingestion/sources/{sid}/groups/{gid}/register", json={}).json()
    lid = lds["legacy_dataset_id"]

    rid = c.post("/api/v1/mapping/requirements/parse", json=aas_env).json()["requirement_set_id"]
    bid = c.post("/api/v1/mapping/builds", json={"requirement_set_id": rid, "legacy_dataset_id": lid}).json()["build_id"]
    r = c.post(f"/api/v1/mapping/builds/{bid}/decisions", json={"decisions": [
        {"input_id": "in_01", "decision": "accept_recommendation"},
        {"input_id": "in_02", "decision": "accept_recommendation"},
        {"input_id": "in_03", "decision": "accept_recommendation"},
        {"input_id": "in_04", "decision": "leave_unmapped"}]})
    assert r.json()["ready_to_confirm"], r.text
    assert c.post(f"/api/v1/mapping/builds/{bid}/confirm", json={}).status_code == 201
    g = c.post(f"/api/v1/mapping/builds/{bid}/generate", json={"output_format": "csv"})
    assert g.status_code == 200, g.text
    assert g.json()["record_count"] == 200


def test_local_path_outside_roots_is_rejected(ing_client, tmp_path):
    r = ing_client.post("/api/v1/ingestion/sources", json={"name": "x", "config": {"location": "/etc"}})
    assert r.status_code == 422 and "허용된 경로" in r.json()["detail"]["message"]
