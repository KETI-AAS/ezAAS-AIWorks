import json

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.ingestion.config import IngestionSettings
from app.ingestion.service import IngestionService
from app.main import create_app

from ..conftest import EXAMPLES


@pytest.fixture()
def landing(tmp_path):
    """예제 레거시 데이터를 '기간별 CSV 3개 + 다른 설비 CSV 1개 + 컬럼 정의 파일'로 나눠 둔 수집 폴더."""
    root = tmp_path / "landing"
    (root / "motor").mkdir(parents=True)
    df = pd.read_csv(EXAMPLES / "legacy_motor_data.csv")
    for i, part in enumerate((df.iloc[:70], df.iloc[70:140], df.iloc[140:]), 1):
        part.to_csv(root / "motor" / f"line3_2026_09_part{i}.csv", index=False)
    pd.DataFrame({"LOT": [1, 2], "X": [0.1, 0.2]}).to_csv(root / "motor" / "other_equipment.csv", index=False)
    meta = json.loads((EXAMPLES / "legacy_motor_metadata.json").read_text(encoding="utf-8"))["columns"]
    rows = [{"dataset_name": "motor", "column_name": k, "role": "X", "data_type": "float",
             "description": v.get("description"), "unit": v.get("unit")} for k, v in meta.items()]
    rows.append({"dataset_name": "motor", "column_name": "Motor_RPMM", "role": "X", "data_type": "int",
                 "description": "모터 회전수", "unit": "rpm"})  # 오타 → 자동 적용하지 않고 경고
    pd.DataFrame(rows).to_excel(root / "motor_annotation.xlsx", index=False)
    return root


@pytest.fixture()
def ing_settings(landing):
    s = IngestionSettings()
    s.local_roots = [str(landing)]
    s.sample_rows = 30
    s.sample_files = 3
    return s


@pytest.fixture()
def ingestion(service, ing_settings):
    return IngestionService(ing_settings, service, service.settings.data_dir)


@pytest.fixture()
def ing_client(service, ing_settings):
    return TestClient(create_app(service, ing_settings))


def csv_config(landing, **kw):
    cfg = {"location": str(landing / "motor"), "pattern": "*.csv", "annotation_uri": str(landing / "motor_annotation.xlsx")}
    cfg.update(kw)
    return cfg
