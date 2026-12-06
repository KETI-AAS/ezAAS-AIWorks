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
    ing = client.app.state.ingestion
    body = (EXAMPLES / "legacy_motor_data.csv").read_bytes()
    ann = (landing / "motor_annotation.xlsx").read_bytes()
    up = ing.uploads.save([("motor_2026_09.csv", io.BytesIO(body))], ("motor_columns.xlsx", io.BytesIO(ann)))
    store = ing.store
    # ① 업로드: legacy/{upload_id}/ 아래 원본(original/)과 UTF-8 사본(converted/)
    u = up.upload_id
    assert store.split(up.raw_location) == (BUCKETS.legacy, f"{u}/original/")
    assert store.split(up.location) == (BUCKETS.legacy, f"{u}/converted/")
    assert store.list_keys(BUCKETS.legacy, f"{u}/") == [
        f"{u}/_annotation/motor_columns.xlsx", f"{u}/_upload.json", f"{u}/converted/motor_2026_09.csv",
        f"{u}/original/motor_2026_09.csv"]

    src = ing.create(CreateSourceRequest(name="motor", config={
        "location": up.location, "pattern": up.pattern, "annotation_uri": up.annotation_uri}))
    src = ing.discover(src.source_id)
    ds = ing.register_group(src.source_id, src.groups[0].group_id, RegisterGroupRequest())
    b = _confirm_motor(service, ds, aas_env)
    out, report = service.generate(b.build_id, GenerateRequest(output_format="csv"))
    assert report.passed

    # ② 표준 데이터: standard/{model_slug}/{build_id}/ 아래 데이터 + 매핑 명세
    std = service.get_build(b.build_id).standard
    std_prefix = f"{out.catalog['model_slug']}/{b.build_id}/"
    assert sorted(store.list_keys(BUCKETS.standard, std_prefix)) == [f"{std_prefix}data.csv", f"{std_prefix}mapping-spec.json"]
    assert std.storage["data_uri"] == out.lineage["standard"]["uri"]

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
    # 계보: 레거시(원본 + 변환 사본) → 표준 → AI-Ready 3단계
    layers = {e["idShort"]: e for e in {e["idShort"]: e for e in sms["DataLineage"]["submodelElements"]}["Layers"]["value"]}
    assert list(layers) == ["Legacy", "Standard", "AIReady"]
    legacy = {p["idShort"]: p["value"] for p in layers["Legacy"]["value"]}
    assert legacy["Layer"] == "legacy" and legacy["Uri"] == up.raw_location and legacy["ConvertedUri"] == up.location
    standard = {p["idShort"]: p["value"] for p in layers["Standard"]["value"]}
    assert standard["Data"] == std.storage["data_uri"] and standard["ContentHash"] == std.content_hash
    # 화면(PR #15) 호환: 옛 이름 raw·standardized 도 같은 값으로 내려간다
    assert cat["layers"]["raw"] == up.raw_location and cat["layers"]["standardized"] == up.location
    # 스키마: 각 컬럼이 모델 입력 semanticId 로 태깅
    cols = sms["DataSchema"]["submodelElements"][0]["value"]
    assert cols and all(c.get("semanticId") for c in cols)

    # 카탈로그 API = ai-ready 버킷의 aas.json 목록
    lst = client.get("/api/v1/catalog/datasets").json()
    assert [e["dataset_id"] for e in lst] == [out.ai_ready_dataset_id]
    assert lst[0]["spec_id"] == out.spec_id and lst[0]["source_layer"] == "legacy"
    assert lst[0]["standard_uri"] == std.storage["data_uri"]
    assert client.get(f"/api/v1/catalog/datasets/{out.ai_ready_dataset_id}/aas").json()["assetAdministrationShells"][0]["id"] == cat["aas_id"]
    lay = client.get("/api/v1/catalog/layout").json()
    assert set(lay["buckets"]) == {"landing", "legacy", "standard", "ai-ready"}
