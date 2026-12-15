"""사용자 파일 업로드: 형식이 제각각인 파일 → UTF-8 CSV 표준화 → 저장소 적재 → 같은 CSV 커넥터로 탐색·등록."""
import io
import zipfile

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.ingestion.config import IngestionSettings
from app.ingestion.schemas import CreateSourceRequest, RegisterGroupRequest
from app.ingestion.service import IngestionService
from app.ingestion.uploads import UploadError
from app.main import create_app

from .conftest import EXAMPLES


def _csv_bytes(df, encoding="utf-8"):
    return df.to_csv(index=False).encode(encoding)


def _excel_with_title(df) -> bytes:
    """제목 줄 + 빈 줄 아래 표가 있는 시트 + 다른 시트."""
    buf = io.BytesIO()
    with pd.ExcelWriter(buf) as xw:
        df.to_excel(xw, sheet_name="측정값", index=False, startrow=2)
        pd.DataFrame({"메모": ["설비 3호기"]}).to_excel(xw, sheet_name="info", index=False)
    wb_bytes = buf.getvalue()
    # 제목 셀 추가
    from openpyxl import load_workbook

    wb = load_workbook(io.BytesIO(wb_bytes))
    wb["측정값"]["A1"] = "3호기 모터 진동 측정 결과 (2026-09)"
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


@pytest.fixture()
def motor():
    df = pd.read_csv(EXAMPLES / "legacy_motor_data.csv")
    df["설비"] = "3호기 모터"
    return df


@pytest.fixture()
def local_ing(service):
    st = IngestionSettings(s3_endpoint="")
    st.sample_rows = 30
    return IngestionService(st, service, service.settings.data_dir)


def test_upload_mixed_formats_then_discover(local_ing, motor):
    zbuf = io.BytesIO()
    with zipfile.ZipFile(zbuf, "w") as z:
        z.writestr("2026-09/part2.csv", _csv_bytes(motor.iloc[100:150]))
        z.writestr("2026-09/part3.csv", _csv_bytes(motor.iloc[150:]))
        z.writestr("__MACOSX/._part2.csv", b"junk")
        z.writestr("readme.pdf", b"%PDF")
        z.writestr("../../escape.csv", _csv_bytes(motor.iloc[:2]))   # zip-slip 시도 → 안전한 경로로
    res = local_ing.uploads.save(
        [("part1.csv", io.BytesIO(_csv_bytes(motor.iloc[:100], "cp949"))),
         ("batch.zip", io.BytesIO(zbuf.getvalue())),
         ("notes.docx", io.BytesIO(b"x"))],
    )
    assert res.storage == "local" and res.pattern == "**/*.csv"
    assert any("CP949" in w for w in res.warnings)
    assert any("notes.docx" in s for s in res.skipped) and any("readme.pdf" in s for s in res.skipped)
    paths = sorted(t.path for t in res.tables)
    assert all(".." not in p for p in paths) and len(paths) == 4

    src = local_ing.create(CreateSourceRequest(name="up", config={"location": res.location, "pattern": res.pattern}))
    assert local_ing.test(src.source_id).ok
    src = local_ing.discover(src.source_id)
    main = max(src.groups, key=lambda g: g.file_count)
    assert main.file_count == 4                       # 모든 파일이 같은 헤더 → 한 그룹
    ds = local_ing.register_group(src.source_id, main.group_id, RegisterGroupRequest(count_rows=True))
    assert ds.record_count == 202


def test_upload_excel_detects_header_and_sheets(local_ing, motor):
    res = local_ing.uploads.save([("측정.xlsx", io.BytesIO(_excel_with_title(motor.iloc[:40])))])
    by_src = {t.source: t for t in res.tables}
    t = by_src["측정.xlsx#측정값"]
    assert t.rows == 40
    df = pd.read_csv(res.location + t.path)
    assert list(df.columns)[:2] == list(motor.columns)[:2]   # 제목 줄을 건너뛰고 실제 헤더 사용
    assert "측정.xlsx#info" in by_src                        # 다른 시트는 별도 CSV → 스키마 그룹이 갈림


def test_upload_rejects_unreadable(local_ing):
    with pytest.raises(UploadError):
        local_ing.uploads.save([("a.docx", io.BytesIO(b"x"))])
    local_ing.settings.upload_max_bytes = 10
    with pytest.raises(UploadError, match="한도"):
        local_ing.uploads.save([("big.csv", io.BytesIO(b"a,b\n" + b"1,2\n" * 10))])


def test_upload_api_with_annotation(service, landing, motor):
    st = IngestionSettings(s3_endpoint="")
    client = TestClient(create_app(service, st))
    r = client.post("/api/v1/ingestion/uploads", files=[
        ("files", ("m.csv", _csv_bytes(motor.iloc[:60]), "text/csv")),
        ("annotation", ("cols.xlsx", (landing / "motor_annotation.xlsx").read_bytes(), "application/octet-stream")),
    ])
    assert r.status_code == 201, r.text
    up = r.json()
    assert "/legacy/" in up["annotation_uri"] and up["annotation_uri"].endswith("/_annotation/cols.xlsx")
    assert up["location"].endswith("/converted/") and up["raw_location"].endswith("/original/")
    s = client.post("/api/v1/ingestion/sources", json={"name": "u", "connector_type": "csv", "config": {
        "location": up["location"], "pattern": up["pattern"], "annotation_uri": up["annotation_uri"]}}).json()
    d = client.post(f"/api/v1/ingestion/sources/{s['source_id']}/discover").json()
    g = d["groups"][0]["group_id"]
    ann = client.get(f"/api/v1/ingestion/sources/{s['source_id']}/groups/{g}/annotation").json()
    assert ann and "Vib_DE_RMS" in ann["columns"]
    bad = client.post("/api/v1/ingestion/uploads", files=[("files", ("x.docx", b"x", "application/octet-stream"))])
    assert bad.status_code == 422
