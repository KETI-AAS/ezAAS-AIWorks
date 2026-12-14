# 올린 데이터셋 파일의 요약(0234): 읽기(순수) · 올리기 때 남기기 · 요약만 받기 · 등록이 판 details 에 옮기기.
# 견본은 그 자리에서 만든 작은 파일이다. 저장소는 가짜 — 진짜 객체 저장소 · 진짜 DB 는 여기서 보지 않는다.
import io
import json
import zipfile
from types import SimpleNamespace

import pyarrow as pa
import pyarrow.parquet as pq

from app import dataset_summary, dataset_summary_xlsx
from app.db import metadata_matches
from app.register import _target_of
from app.catalog_view import dataset_body, dataset_item
from app.dataset_summary import summarize, keep_target_labels
from tests.test_catalog import _dataset
from tests.test_dataset_upload import H, up  # noqa: F401 — 올리기 시험의 가짜 저장소 · 행
from tests.test_register_dataset_file import FILE_HEADERS, SHA, FakeDatasetStore, reg  # noqa: F401


def _file(tmp_path, name: str, data: bytes) -> str:
    path = tmp_path / name
    path.write_bytes(data)
    return str(path)


def _read(tmp_path, name: str, data: bytes, fmt: str, **kw) -> dict:
    return summarize(_file(tmp_path, name, data), fmt, len(data), **kw)


def test_csv_는_행_열_열이름_꼴을_읽고_따옴표_안_줄바꿈은_한_행_빈_줄은_안_센다(tmp_path):
    data = '﻿id,온도,ok,memo,none\n1,20.5,true,"두\n줄",\n\n2,21,false,x,\n'.encode("utf-8")
    got = _read(tmp_path, "a.csv", data, "csv")
    assert (got["status"], got["rows"], got["columns"]) == ("read", 2, 5)
    assert got["column_names"] == ["id", "온도", "ok", "memo", "none"]
    assert got["column_types"] == ["integer", "number", "boolean", "text", "empty"]


def test_한글_cp949_tsv_의_열_이름을_읽는다(tmp_path):
    got = _read(tmp_path, "a.tsv", "라인\t압력\n가\t3\n".encode("cp949"), "tsv")
    assert (got["column_names"], got["rows"]) == (["라인", "압력"], 1)


def test_열_이름은_앞_200개만_싣고_열_수와_행_수는_다_센다_꼴은_앞_1000줄(tmp_path):
    header = ",".join(f"c{i}" for i in range(250))
    rows = [",".join(["1"] * 250)] * 1500 + [",".join(["글"] * 250)]
    got = _read(tmp_path, "wide.csv", "\n".join([header, *rows]).encode("utf-8"), "csv")
    assert (got["columns"], got["rows"], len(got["column_names"]), len(got["column_types"])) == (250, 1501, 200, 200)
    assert got["column_types"][0] == "integer"  # 1001번째 줄부터는 꼴 추정에 안 쓴다


def test_시간_상한을_넘으면_timeout_이고_덜_센_행_수는_싣지_않는다(tmp_path):
    ticks = iter([0.0, 100.0])
    got = _read(tmp_path, "a.csv", ("a,b\n" + "1,2\n" * 1000).encode(), "csv", clock=lambda: next(ticks))
    assert (got["status"], got["rows"], got["column_names"]) == ("timeout", None, ["a", "b"])


def test_zip_은_파일_수_확장자별_수_라벨_파일을_센다(tmp_path):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name in ("img/", "img/1.JPG", "img/2.jpg", "labels/1.txt", "README", "__MACOSX/img/._1.jpg"):
            zf.writestr(name, "x")
    got = _read(tmp_path, "a.zip", buf.getvalue(), "zip")
    assert got["status"] == "read" and got["rows"] is None
    assert got["files"] == {"count": 4, "by_extension": {"jpg": 2, "txt": 1, "(없음)": 1}, "other": 0, "has_label_file": True}


def test_읽지_못하는_꼴_글이_아닌_csv_깨진_zip_은_상태로_말하고_예외를_올리지_않는다(tmp_path):
    assert _read(tmp_path, "a.bin", b"\x01\x02", "other")["status"] == "unsupported"
    assert _read(tmp_path, "b.csv", b"\x00\x01\x02\x03", "csv")["status"] == "unsupported"
    broken = _read(tmp_path, "c.zip", b"PK\x03\x04nope", "zip")
    assert (broken["status"], broken["files"], broken["size_bytes"]) == ("failed", None, 8)


def test_올리면_요약을_한_번_남기고_같은_파일은_다시_읽지_않는다(up, monkeypatch):  # noqa: F811
    c, store, _ = up()
    calls = []
    monkeypatch.setattr(dataset_summary, "summarize", lambda *a: calls.append(1) or {"status": "read", "rows": 1})
    for _i in range(2):
        r = c.post("/dataset-uploads", content=b"a\n1\n", headers={**H, "X-File-Name": "a.csv"})
        assert r.status_code == 201 and "summary" not in r.json()
    [(key, body)] = store.notes.items()
    assert key == f"summary/{r.json()['sha256']}.json" and len(calls) == 1
    assert json.loads(body) == {"status": "read", "rows": 1, "reader": dataset_summary.READER}


def test_요약만_받기는_200_이고_저장소와_행에_아무것도_남기지_않는다(up):  # noqa: F811
    c, store, rows = up()
    r = c.post("/dataset-uploads", content=b"a,b\n1,2\n", headers={**H, "X-File-Name": "a.csv", "X-Dataset-Inspect-Only": "1"})
    assert r.status_code == 200
    assert (r.json()["format"], r.json()["summary"]["rows"], r.json()["summary"]["column_names"]) == ("csv", 1, ["a", "b"])
    assert not store.uploads and not store.notes and not rows.calls


def test_등록은_남겨_둔_요약을_details_에_옮기고_판_다른_요약은_버린다(reg):  # noqa: F811
    saved = {"status": "read", "rows": 3, "columns": 2}
    for reader, expected in ((dataset_summary.READER, saved), (dataset_summary.READER + 1, None)):
        store = FakeDatasetStore(notes={f"summary/{SHA}.json": json.dumps({**saved, "reader": reader}).encode()})
        c, spy, _ = reg(store=store)
        assert c.post("/model-registrations", content=b"zip", headers=FILE_HEADERS).status_code == 201
        assert spy.rows[-1]["columns"]["details"]["_registry"].get("dataset_file") == expected


def test_데이터셋_상세는_파일_요약을_AAS_값과_따로_싣고_없으면_칸이_없다():
    raw = {"dataset": _dataset(), "versions": [], "pairs": [], "aas_json": None}
    assert "dataset_file" not in dataset_body(raw, 1000)
    body = dataset_body({**raw, "dataset_file": {"status": "read", "rows": 7}}, 1000)
    assert body["dataset_file"] == {"status": "read", "rows": 7}
    assert body["records"] == dataset_body(raw, 1000)["records"]


def _xlsx(rows_xml: str, shared: list[str]) -> bytes:
    """xlsx 의 뼈대만 손으로 짓는다(openpyxl 없음). 시트 둘 — 첫 시트만 읽어야 한다."""
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    rel = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
    parts = {
        "xl/workbook.xml": f'<workbook {ns} {rel}><sheets><sheet name="첫" sheetId="1" r:id="rId2"/>'
                           f'<sheet name="둘" sheetId="2" r:id="rId1"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                                      '<Relationship Id="rId1" Target="worksheets/sheet2.xml"/>'
                                      '<Relationship Id="rId2" Target="worksheets/sheet1.xml"/></Relationships>',
        "xl/styles.xml": f'<styleSheet {ns}><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
        "xl/sharedStrings.xml": f'<sst {ns}>' + "".join(f"<si><t>{s}</t></si>" for s in shared) + "</sst>",
        "xl/worksheets/sheet1.xml": f"<worksheet {ns}><sheetData>{rows_xml}</sheetData></worksheet>",
        "xl/worksheets/sheet2.xml": f'<worksheet {ns}><sheetData><row><c r="A1"><v>9</v></c></row></sheetData></worksheet>',
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name, text in parts.items():
            zf.writestr(name, text)
    return buf.getvalue()


def test_xlsx_는_첫_시트의_열_이름_행_수_꼴을_읽고_서식만_있는_빈_줄은_안_센다(tmp_path):
    rows = ('<row r="1"><c r="B1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c><c r="D1" t="inlineStr"><is><t>ok</t></is></c></row>'
            '<row r="2"><c r="B2" s="1"><v>46000</v></c><c r="C2"><v>2.5</v></c><c r="D2" t="b"><v>1</v></c></row>'
            '<row r="3"><c r="B3" s="1"/></row>'
            '<row r="4"><c r="B4" s="1"><v>46001</v></c><c r="D4" t="b"><v>0</v></c></row>')
    got = _read(tmp_path, "a.xlsx", _xlsx(rows, ["날짜", "온도"]), "xlsx")
    assert (got["status"], got["rows"], got["columns"]) == ("read", 2, 3)
    assert got["column_names"] == ["날짜", "온도", "ok"]
    assert got["column_types"] == ["datetime", "number", "boolean"]


def test_xlsx_가_줄_상한을_넘으면_too_large_이고_열_이름은_남는다(tmp_path, monkeypatch):
    monkeypatch.setattr(dataset_summary_xlsx, "MAX_SHEET_ROWS", 1001)
    rows = '<row r="1"><c r="A1" t="inlineStr"><is><t>a</t></is></c></row>' + "<row><c><v>1</v></c></row>" * 1002
    got = _read(tmp_path, "big.xlsx", _xlsx(rows, []), "xlsx")
    assert (got["status"], got["rows"], got["columns"], got["column_names"]) == ("too_large", None, 1, ["a"])


def test_parquet_은_바닥글에서_행_열_꼴을_읽는다(tmp_path):
    table = pa.table({"id": [1, 2, 3], "값": [0.5, None, 1.0], "이름": ["a", "b", "c"], "ok": [True, False, True]})
    path = tmp_path / "a.parquet"
    pq.write_table(table, path)
    got = summarize(str(path), "parquet", path.stat().st_size)
    assert (got["status"], got["rows"], got["columns"]) == ("read", 3, 4)
    assert got["column_names"] == ["id", "값", "이름", "ok"]
    assert got["column_types"] == ["integer", "number", "text", "boolean"]


def test_판_견줌은_우리가_더한_요약_열쇠를_빼고_본다():
    incoming = {"Name": "n"}
    assert metadata_matches({"Name": "n", "_registry": {"dataset_file": {"rows": 3}}}, incoming)
    assert not metadata_matches({"Name": "다름", "_registry": {"dataset_file": {"rows": 3}}}, incoming)


def test_값이_몇_가지뿐인_열만_세고_DB_에는_타깃_열의_것만_남긴다(tmp_path):
    lines = ["id,result,note"] + [f"{i},{'NG' if i % 3 == 0 else 'OK'},n{i}" for i in range(60)]
    got = _read(tmp_path, "a.csv", "\n".join(lines).encode(), "csv")
    assert got["value_counts"] == {"result": {"NG": 20, "OK": 40}}  # id · note 는 60가지라 세지 않는다
    kept = keep_target_labels(got, "result", "classification")
    assert "value_counts" not in kept and kept["labels"] == {"column": "result", "counts": {"NG": 20, "OK": 40}}
    assert "labels" not in keep_target_labels(got, "result", "regression")
    assert "labels" not in keep_target_labels(got, "id", "classification") and keep_target_labels(None, "result", None) is None


def test_세는_칸_상한을_넘으면_값_세기만_버리고_줄_수는_다_센다(tmp_path, monkeypatch):
    monkeypatch.setattr(dataset_summary, "MAX_COUNTED_CELLS", 4)
    got = _read(tmp_path, "a.csv", b"a,b\n1,2\n1,2\n1,2\n", "csv")
    assert (got["rows"], "value_counts" in got) == (3, False)


def test_타깃_열은_화면_첨부가_정한_열이_먼저이고_없으면_AAS_의_TargetVariable():
    screen = SimpleNamespace(labeled={"_registry": {"problem": "classification", "annotation": {"target": {"column_name": "result"}}}},
                             metadata={"TargetVariable": "old"}, problem="regression")
    aas = SimpleNamespace(labeled=None, metadata={"TargetVariable": "old"}, problem="regression")
    assert _target_of(screen) == ("result", "classification")
    assert _target_of(aas) == ("old", "regression") and _target_of(None) == (None, None)


def test_목록_줄은_파일에서_읽은_건수_열_수_형식을_AAS_값과_따로_싣는다():
    line = dataset_item(_dataset(file_summary={"rows": 8265, "columns": 6, "format": "csv"}))
    assert (line["file_rows"], line["file_columns"], line["file_type"], line["records"]) == (8265, 6, "csv", 10000)
    assert not {"file_rows", "file_columns", "file_type"} & set(dataset_item(_dataset(file_summary={"rows": None, "format": "other"})))


def test_수만_있는_열의_최소_최대를_남기고_글이_섞인_열과_빈_열은_뺀다(tmp_path):
    path = tmp_path / "x.csv"
    path.write_text("a,b,c,d\n3,1,x,\n-1.5,two,2,\n,5,1,\n10,7,nan,\n", encoding="utf-8")
    out = dataset_summary.summarize(str(path), "csv", path.stat().st_size)
    assert out["column_ranges"] == {"a": [-1.5, 10.0]}


def test_세는_칸_상한을_넘으면_범위를_남기지_않는다(tmp_path, monkeypatch):
    monkeypatch.setattr(dataset_summary, "MAX_COUNTED_CELLS", 2)
    path = tmp_path / "x.csv"
    path.write_text("a\n1\n2\n3\n", encoding="utf-8")
    out = dataset_summary.summarize(str(path), "csv", path.stat().st_size)
    assert out["rows"] == 3 and "column_ranges" not in out
