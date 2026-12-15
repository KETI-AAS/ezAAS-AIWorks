"""CSV 커넥터: 위치 등록 → 연결 테스트 → 스키마 그룹 → annotation → 샘플 기반 등록 → 명세 컬럼만 추출해 생성."""
import pandas as pd
import pytest

from app.ingestion.connectors import SourceAccessError
from app.ingestion.schemas import CreateSourceRequest, RegisterGroupRequest
from app.mapping.schemas.build import GenerateRequest
from app.mapping.schemas.mapping import DecisionRequest, UserDecision
from app.mapping.schemas.requirement import Attr
from app.mapping.services.pipeline import NotReady

from .conftest import csv_config


def _source(ingestion, landing, **kw):
    src = ingestion.create(CreateSourceRequest(name="motor line3", config=csv_config(landing, **kw)))
    return ingestion.discover(src.source_id)


def _main_group(src):
    return next(g for g in src.groups if g.file_count == 3)


def test_connection_test_and_schema_groups(ingestion, landing):
    src = ingestion.create(CreateSourceRequest(name="m", config=csv_config(landing)))
    t = ingestion.test(src.source_id)
    assert t.ok and t.file_count == 4 and t.total_bytes > 0
    src = ingestion.discover(src.source_id)
    assert src.status == "discovered"
    assert sorted(g.file_count for g in src.groups) == [1, 3]   # 헤더가 같은 파일끼리 묶임
    g = _main_group(src)
    assert [c.name for c in g.columns][:3] == ["Timestamp", "Vib_DE_RMS", "Acc_DE_RMS"]


def test_path_security(ingestion, landing, tmp_path):
    with pytest.raises(SourceAccessError):   # 허용 루트(INGESTION_LOCAL_ROOTS) 밖
        ingestion.create(CreateSourceRequest(name="x", config={"location": str(tmp_path)}))
    with pytest.raises(SourceAccessError):
        ingestion.create(CreateSourceRequest(name="x", config={"location": str(landing / ".." / "x")}))
    with pytest.raises(SourceAccessError):   # 지원하지 않는 스킴
        ingestion.create(CreateSourceRequest(name="x", config={"location": "http://evil/x.csv"}))
    nofile = ingestion.create(CreateSourceRequest(name="x", config={"location": str(landing / "motor"), "pattern": "*.parquet"}))
    r = ingestion.test(nofile.source_id)
    assert not r.ok and "파일이 없습니다" in r.message


def test_annotation_applies_exact_names_only(ingestion, landing):
    src = _source(ingestion, landing)
    ann = ingestion.annotation(src.source_id, _main_group(src).group_id)
    assert ann.has_unit and ann.columns["Vib_DE_RMS"].unit == "m/s"
    assert ann.missing_in_data == ["Motor_RPMM"]
    assert any("Motor_RPMM" in w and "Motor_RPM" in w for w in ann.warnings)
    assert "Motor_RPM" not in ann.columns          # 비슷한 이름은 자동 적용하지 않음


def test_register_uses_sample_only(ingestion, landing, service):
    src = _source(ingestion, landing)
    g = _main_group(src)
    ds = ingestion.register_group(src.source_id, g.group_id, RegisterGroupRequest())
    assert len(service.load_df(ds)) == 30 and ds.record_count == 30
    assert ds.source_ref["row_count_exact"] is False and ds.source_ref["file_count"] == 3
    vib = ds.column("Vib_DE_RMS")
    assert vib.attr(Attr.UNIT).value == "m/s" and vib.attr(Attr.UNIT).status.value == "explicit"  # annotation 단위
    ds2 = ingestion.register_group(src.source_id, g.group_id, RegisterGroupRequest(count_rows=True))
    assert ds2.record_count == 200 and ds2.source_ref["row_count_exact"] is True


def _confirm_motor(service, ds, aas_env):
    rs = service.parse_requirements(aas_env)
    b = service.create_build(rs.requirement_set_id, ds.legacy_dataset_id, top_k=5)
    assert b.candidates["in_01"].primary == "Vib_DE_RMS"
    service.apply_decisions(b.build_id, DecisionRequest(decisions=[
        UserDecision(input_id="in_01", decision="accept_recommendation"),
        UserDecision(input_id="in_02", decision="accept_recommendation"),
        UserDecision(input_id="in_03", decision="accept_recommendation"),
        UserDecision(input_id="in_04", decision="leave_unmapped")]))
    service.confirm(b.build_id, "euna")
    return b


def test_generate_extracts_only_mapped_columns_from_all_files(ingestion, landing, service, aas_env):
    src = _source(ingestion, landing)
    ds = ingestion.register_group(src.source_id, _main_group(src).group_id, RegisterGroupRequest())
    b = _confirm_motor(service, ds, aas_env)
    out, report = service.generate(b.build_id, GenerateRequest(output_format="parquet"))
    assert report.passed, report.issues
    assert out.record_count == 200                              # 샘플(30행)이 아니라 원천 전체
    result = pd.read_parquet(out.stored_path)
    src_all = pd.concat([pd.read_csv(p) for p in sorted((landing / "motor").glob("line3_*.csv"))])
    assert result["DE_Bearing_VibVelocity_RMS"].max() == pytest.approx(src_all["Vib_DE_RMS"].max() * 1000)
    extract = next((service.settings.data_dir / "ingestion" / "extracts").glob("*.parquet"))
    assert set(pd.read_parquet(extract).columns) == {"Vib_DE_RMS", "Temp_Brg_F", "Motor_RPM", "Timestamp"}
    assert out.lineage["source_ref"]["manifest_hash"] == ds.source_ref["manifest_hash"]


def test_source_change_blocks_generation(ingestion, landing, service, aas_env):
    src = _source(ingestion, landing)
    ds = ingestion.register_group(src.source_id, _main_group(src).group_id, RegisterGroupRequest())
    b = _confirm_motor(service, ds, aas_env)
    with open(landing / "motor" / "line3_2026_09_part3.csv", "a", encoding="utf-8") as f:
        f.write("2026-09-03 00:00:00,0.003,2.0,2.5,3.0,140.0,1780,L-03\n")
    with pytest.raises(NotReady):
        service.generate(b.build_id, GenerateRequest())


def test_cp949_csv_auto_encoding(ingestion, landing):
    pytest.importorskip("duckdb_extension_encodings")
    kdir = landing / "korean"
    kdir.mkdir()
    (kdir / "설비A_2026.csv").write_bytes("일시,구동측진동,베어링온도\n2026-09-01 00:00:00,0.003,60.1\n2026-09-01 00:10:00,0.004,60.4\n".encode("cp949"))
    src = ingestion.create(CreateSourceRequest(name="k", config={"location": str(kdir)}))
    t = ingestion.test(src.source_id)
    assert t.ok and "cp949" in t.message, t.message
    src = ingestion.discover(src.source_id)
    assert [c.name for c in src.groups[0].columns] == ["일시", "구동측진동", "베어링온도"]
    ds = ingestion.register_group(src.source_id, src.groups[0].group_id, RegisterGroupRequest())
    assert ds.time_column == "일시"
