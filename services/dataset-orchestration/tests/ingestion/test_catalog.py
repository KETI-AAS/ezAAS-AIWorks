"""AAS 카탈로그 + 버킷 체계: 업로드(raw·standardized) → 매핑 확정 → 생성 시 ai-ready/{model}/{id}/ 에 데이터·AAS·명세 적재."""
import io
import json

import pandas as pd
from fastapi.testclient import TestClient

from app.ingestion.config import IngestionSettings
from app.ingestion.schemas import CreateSourceRequest, RegisterGroupRequest
from app.main import create_app
from app.mapping.schemas.build import GenerateRequest
from app.storage_layout import BUCKETS

from ..conftest import EXAMPLES
from .test_csv_connector import _confirm_motor


def test_generate_publishes_dataset_aas_to_ai_ready_bucket(service, aas_env, landing):
    client = TestClient(create_app(service, IngestionSettings(s3_endpoint="")))
    from app.ingestion.routes import svc as ingestion

    ing = ingestion()
    body = (EXAMPLES / "legacy_motor_data.csv").read_bytes()
    ann = (landing / "motor_annotation.xlsx").read_bytes()
    up = ing.uploads.save([("motor_2026_09.csv", io.BytesIO(body))], ("motor_columns.xlsx", io.BytesIO(ann)))
    store = ing.store
    # 업로드: 원본은 raw, 표준화 CSV 는 standardized (각자 upload_id 아래)
    assert store.split(up.raw_location)[0] == BUCKETS.raw
    assert store.split(up.location) == (BUCKETS.standardized, f"{up.upload_id}/")
    assert store.list_keys(BUCKETS.raw, f"{up.upload_id}/") == [
        f"{up.upload_id}/_annotation/motor_columns.xlsx", f"{up.upload_id}/_upload.json", f"{up.upload_id}/motor_2026_09.csv"]

    src = ing.create(CreateSourceRequest(name="motor", config={
        "location": up.location, "pattern": up.pattern, "annotation_uri": up.annotation_uri}))
    src = ing.discover(src.source_id)
    ds = ing.register_group(src.source_id, src.groups[0].group_id, RegisterGroupRequest())
    b = _confirm_motor(service, ds, aas_env)
    out, report = service.generate(b.build_id, GenerateRequest(output_format="csv"))
    assert report.passed

    # 생성: ai-ready/{model_slug}/{dataset_id}/ 아래 3개 파일
    cat = out.catalog
    prefix = f"{cat['model_slug']}/{out.ai_ready_dataset_id}/"
    assert sorted(store.list_keys(BUCKETS.ai_ready, prefix)) == [f"{prefix}aas.json", f"{prefix}data.csv", f"{prefix}mapping-spec.json"]
    assert pd.read_csv(cat["data_uri"]).shape[0] == out.record_count

    env = json.loads(store.get_bytes(BUCKETS.ai_ready, f"{prefix}aas.json"))
    sms = {sm["idShort"]: sm for sm in env["submodels"]}
    assert set(sms) == {"AIDatasetForManufacturing", "DataSchema", "DataLineage"}
    shell = env["assetAdministrationShells"][0]
    assert shell["id"] == cat["aas_id"] and len(shell["submodels"]) == 3
    # 계보: 원천은 standardized 계층, 원본(raw) 위치까지 추적
    layers = {e["idShort"]: e for e in sms["DataLineage"]["submodelElements"]}["Layers"]["value"]
    source = {p["idShort"]: p["value"] for p in layers[0]["value"]}
    assert source["Layer"] == "standardized" and source["Uri"] == up.raw_location
    # 스키마: 각 컬럼이 모델 입력 semanticId 로 태깅
    cols = sms["DataSchema"]["submodelElements"][0]["value"]
    assert cols and all(c.get("semanticId") for c in cols)

    # 카탈로그 API = ai-ready 버킷의 aas.json 목록
    lst = client.get("/api/v1/catalog/datasets").json()
    assert [e["dataset_id"] for e in lst] == [out.ai_ready_dataset_id]
    assert lst[0]["spec_id"] == out.spec_id and lst[0]["source_layer"] == "standardized"
    assert client.get(f"/api/v1/catalog/datasets/{out.ai_ready_dataset_id}/aas").json()["assetAdministrationShells"][0]["id"] == cat["aas_id"]
    lay = client.get("/api/v1/catalog/layout").json()
    assert set(lay["buckets"]) == {"landing", "raw", "standardized", "ai-ready"}
