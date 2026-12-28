# 카드 0366: 엑셀 시트 → CSV 와 같은 표. 화면(frontend/scripts/excel-table.test.mjs)과 같은 엑셀 · 같은 기대 CSV 를 읽는다.
import csv
import json
from pathlib import Path

import pytest

from app.dataset_summary import summarize
from app.dataset_summary_xlsx import NoTable, date_text, iso_text, number_text, read_table

HERE = Path(__file__).parent / "fixtures" / "excel"
CASES = json.loads((HERE / "cases.json").read_text("utf-8"))


def _csv(name: str) -> list[list[str]]:
    # 받은 곳의 줄바꿈 설정(CRLF)이 칸 안 줄바꿈에 섞이지 않게 한다
    text = (HERE / name).read_bytes().decode().replace("\r\n", "\n")
    return list(csv.reader(text.splitlines(keepends=True)))


@pytest.mark.parametrize("case", CASES["tables"], ids=lambda c: c["csv"])
def test_엑셀을_읽은_표가_같은_내용의_CSV_와_같다(case):
    got = read_table(str(HERE / case["file"]), case["sheet"])
    assert [got.header, *got.rows] == _csv(case["csv"])
    assert (got.sheets, got.dropped) == (case["sheets"], case["dropped"])


@pytest.mark.parametrize("case", [c for c in CASES["tables"] if c["sheet"] == 0], ids=lambda c: c["csv"])
def test_올린_엑셀의_요약은_같은_내용의_CSV_요약과_행_열_이름이_같다(case):
    got, want = (summarize(str(HERE / case[k]), fmt, 1) for k, fmt in (("file", "xlsx"), ("csv", "csv")))
    assert got["status"] == "read"
    assert [got[k] for k in ("rows", "columns", "column_names")] == [want[k] for k in ("rows", "columns", "column_names")]


@pytest.mark.parametrize("name", CASES["refused"])
def test_표로_읽을_수_없으면_추측하지_않는다(name):
    with pytest.raises(NoTable):
        read_table(str(HERE / name))


def test_날짜_칸은_요약에서_datetime_이다():
    assert summarize(str(HERE / "dates.xlsx"), "xlsx", 1)["column_types"][:2] == ["datetime", "datetime"]


def test_수와_날짜_글의_가장자리():
    assert [number_text(v) for v in ("1E+20", "1E+21", "1E-6", "-1.25E-7", "100", "abc")] == ["100000000000000000000", "1e+21", "0.000001", "-1.25e-7", "100", "abc"]
    assert [date_text(v, "date", False) for v in ("1", "59", "61", "-1", "2958466")] == ["1900-01-01", "1900-02-28", "1900-03-01", "-1", "2958466"]


def test_Strict_날짜_글의_가장자리는_화면과_같다():
    edges = ["2026-01-02", "2026-01-02T08:29:59.99999979045242400", "08:30", "PT30H5M0.000S", "1900-02-27", "2026-02-30", "", "T", "n/a"]
    assert [iso_text(v, None, False) for v in edges] == ["2026-01-02", "2026-01-02T08:30:00", "08:30:00", "30:05:00", "1900-02-28", None, None, None, None]
    assert [iso_text("2026-01-03", "datetime", False), iso_text("2026-01-02", "date", True), iso_text("1903-12-31", None, True)] == ["2026-01-03T00:00:00", "2026-01-02", None]


def test_Strict_날짜_칸도_요약에서_datetime_이다():
    assert summarize(str(HERE / "excel-strict.xlsx"), "xlsx", 1)["column_types"][:2] == ["datetime", "datetime"]
