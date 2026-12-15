"""파일이 아주 많은 원천: 전 파일 헤더 대신 표본 헤더로 스키마를 추정하고, 행 수도 표본으로 추정한다."""
import pandas as pd

from app.ingestion.schemas import CreateSourceRequest, RegisterGroupRequest


def _write_hourly(root, n_old=40, n_new=20):
    """날짜 폴더별 시간 단위 CSV. 중간에 설비 로그 포맷이 바뀌어 컬럼이 하나 늘어난다."""
    for i in range(n_old + n_new):
        day = root / f"2026-01-{i // 24 + 1:02d}"
        day.mkdir(parents=True, exist_ok=True)
        df = pd.DataFrame({"DATE_TIME": [f"t{i}_{k}" for k in range(5)], "CV_SPEED": [1.2] * 5, "TEMP": [25.0] * 5})
        if i >= n_old:
            df["TEMP_2"] = 26.0
        df.to_csv(day / f"cv_{i:04d}.csv", index=False)


def test_sampled_discovery_beyond_limit(ingestion, ing_settings, landing):
    root = landing / "cv"
    _write_hourly(root)
    ing_settings.schema_check_limit = 10
    ing_settings.schema_probe_files = 7
    ing_settings.exact_count_file_limit = 10
    ing_settings.count_probe_files = 6

    src = ingestion.create(CreateSourceRequest(name="cv", config={"location": str(root), "pattern": "**/*.csv"}))
    src = ingestion.discover(src.source_id)   # 한도(10)를 넘어도 막지 않음

    assert sum(g.file_count for g in src.groups) == 60
    assert all(g.schema_basis == "sampled" for g in src.groups)
    assert sum(g.checked_file_count for g in src.groups) == 7
    by_cols = {len(g.columns): g for g in src.groups}
    assert set(by_cols) == {3, 4}            # 포맷 변경을 표본에서 찾아 두 그룹으로 나눔
    assert by_cols[3].notes and "표본" in by_cols[3].notes[0]

    big = max(src.groups, key=lambda g: g.file_count)
    ds = ingestion.register_group(src.source_id, big.group_id, RegisterGroupRequest(count_rows=True))
    assert ds.source_ref["schema_basis"] == "sampled"
    assert ds.source_ref["row_count_exact"] is False   # 파일이 많아 추정
    assert abs(ds.record_count - big.file_count * 5) <= big.file_count  # 파일당 5행 기준으로 근사


def test_exact_discovery_within_limit(ingestion, landing):
    src = ingestion.create(CreateSourceRequest(name="m", config={"location": str(landing / "motor"), "pattern": "*.csv"}))
    src = ingestion.discover(src.source_id)
    assert all(g.schema_basis == "exact" and not g.notes for g in src.groups)
    assert sum(g.checked_file_count for g in src.groups) == 4
