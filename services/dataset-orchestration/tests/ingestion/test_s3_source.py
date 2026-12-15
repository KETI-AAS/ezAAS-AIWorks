"""객체 저장소(s3://) 원천 — MinIO 대신 moto S3 서버로 검증. moto / httpfs 가 없으면 건너뜀."""
import pandas as pd
import pytest

from app.ingestion.config import IngestionSettings
from app.ingestion.schemas import CreateSourceRequest, RegisterGroupRequest
from app.ingestion.service import IngestionService
from app.mapping.schemas.build import GenerateRequest

from .test_csv_connector import _confirm_motor

moto_server = pytest.importorskip("moto.server")


@pytest.fixture()
def s3(landing, monkeypatch):
    monkeypatch.setenv("NO_PROXY", "127.0.0.1,localhost")
    monkeypatch.setenv("no_proxy", "127.0.0.1,localhost")
    try:
        import duckdb

        from app.ingestion.duck import _ensure_httpfs

        _ensure_httpfs(duckdb.connect())
    except Exception:
        pytest.skip("DuckDB httpfs 확장을 사용할 수 없음")
    server = moto_server.ThreadedMotoServer(ip_address="127.0.0.1", port=0)
    server.start()
    host, port = server.get_host_and_port()
    boto3 = pytest.importorskip("boto3")
    from botocore.config import Config

    cli = boto3.client("s3", endpoint_url=f"http://{host}:{port}", aws_access_key_id="test",
                       aws_secret_access_key="test", region_name="us-east-1",
                       config=Config(proxies={}, s3={"addressing_style": "path"}))
    cli.create_bucket(Bucket="landing")
    for p in sorted((landing / "motor").glob("*.csv")):
        cli.put_object(Bucket="landing", Key=f"motor/{p.name}", Body=p.read_bytes())
    cli.put_object(Bucket="landing", Key="motor_annotation.xlsx", Body=(landing / "motor_annotation.xlsx").read_bytes())
    yield f"{host}:{port}"
    server.stop()


def test_s3_source_end_to_end(s3, service, aas_env):
    st = IngestionSettings()
    st.s3_endpoint, st.s3_access_key, st.s3_secret_key = s3, "test", "test"
    st.sample_rows = 30
    ing = IngestionService(st, service, service.settings.data_dir)
    src = ing.create(CreateSourceRequest(name="motor@minio", config={
        "location": "s3://landing/motor/", "pattern": "line3_*.csv",
        "annotation_uri": "s3://landing/motor_annotation.xlsx"}))
    t = ing.test(src.source_id)
    assert t.ok and t.file_count == 3, t.message
    src = ing.discover(src.source_id)
    assert len(src.groups) == 1 and src.groups[0].files[0].path.startswith("s3://landing/motor/")
    ds = ing.register_group(src.source_id, src.groups[0].group_id, RegisterGroupRequest())
    assert ds.column("Vib_DE_RMS").metadata.unit == "m/s"
    b = _confirm_motor(service, ds, aas_env)
    out, report = service.generate(b.build_id, GenerateRequest(output_format="parquet"))
    assert report.passed and out.record_count == 200
    assert pd.read_parquet(out.stored_path).shape == (200, 4)
    # 카탈로그: ai-ready 버킷 {model}/{dataset_id}/ 아래 데이터·AAS·명세
    assert out.catalog["data_uri"].startswith("s3://ai-ready/") and out.catalog["aas_uri"].endswith(f"/{out.ai_ready_dataset_id}/aas.json")
    assert [e["dataset_id"] for e in ing.catalog.list()] == [out.ai_ready_dataset_id]


def test_s3_requires_endpoint(service, landing):
    ing = IngestionService(IngestionSettings(s3_endpoint=""), service, service.settings.data_dir)
    src = ing.create(CreateSourceRequest(name="x", config={"location": "s3://landing/motor/"}))
    r = ing.test(src.source_id)
    assert not r.ok and "AIWORKS_S3_ENDPOINT" in r.message


def test_upload_goes_to_object_storage(s3, service, landing):
    """S3 설정이 있으면 업로드 파일도 객체 저장소(legacy/{id}/original·converted)에 적재되고 s3:// 위치로 읽힌다."""
    import io

    st = IngestionSettings()
    st.s3_endpoint, st.s3_access_key, st.s3_secret_key = s3, "test", "test"
    ing = IngestionService(st, service, service.settings.data_dir)
    body = (landing / "motor" / "line3_2026_09_part1.csv").read_bytes()
    res = ing.uploads.save([("line3.csv", io.BytesIO(body))])
    assert res.storage == "s3" and res.location.startswith("s3://legacy/up_") and res.location.endswith("/converted/")
    assert res.raw_location.startswith("s3://legacy/up_") and res.raw_location.endswith("/original/")
    src = ing.create(CreateSourceRequest(name="up", config={"location": res.location, "pattern": res.pattern}))
    t = ing.test(src.source_id)
    assert t.ok and t.file_count == 1, t.message
    src = ing.discover(src.source_id)
    ds = ing.register_group(src.source_id, src.groups[0].group_id, RegisterGroupRequest(count_rows=True))
    assert ds.record_count == 70
