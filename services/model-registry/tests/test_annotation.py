# 시험 안에서 만든 CSV · 작은 AASX(zip)만 본다. 실제 파일은 못 본다.
import zipfile

from app.aasx import read_supplementary
from app.annotation import MAX_NAME_CHARS, read_annotation, read_target

CSV = (
    "column_name,role,data_type,unit,description,categories\n"
    "air_temperature_k,X,float,K,air temperature,\n"
    "product_type,X,category,,product quality grade,0|1|2\n"
    "machine_failure,Y,int,,machine failure flag,\n"
)


def test_reads_target_row():
    expected = {"column_name": "machine_failure", "data_type": "int", "unit": None,
                "description": "machine failure flag", "categories": None}
    assert read_target(CSV.encode(), "a.csv") == (expected, None)
    assert read_target(CSV.encode("utf-8-sig"), "A.CSV") == (expected, None)
    cat = CSV.replace("machine_failure,Y,int,,machine failure flag,", " Label ,y, INT ,,,a| b |")
    row, issue = read_target(cat.replace("column_name,role", " Column_Name , Role").encode(), "a.csv")
    assert issue is None
    assert (row["column_name"], row["data_type"], row["categories"]) == ("Label", "int", ["a", "b"])


def test_annotation_issues():
    def word(text, name="a.csv"):
        row, issue = read_target(text.encode() if isinstance(text, str) else text, name)
        assert row is None
        return issue

    assert word(CSV.replace("air_temperature_k,X", "air_temperature_k,Y")) == "annotation_target_count"
    assert word(CSV.replace("machine_failure,Y", "machine_failure,X")) == "annotation_target_count"
    assert word(CSV.replace("column_name,", "name,", 1)) == "annotation_columns_missing"
    assert word("") == "annotation_columns_missing"
    assert word(CSV.replace("product_type", "air_temperature_k")) == "annotation_duplicate_column"
    # 0258: 꼴은 이름이 아니라 내용으로 — 이름만 .xlsx 인 CSV 글은 읽힌다(옛 단언 「a.xlsx → format_unsupported」 를 아래 시험으로 옮김)
    assert word(b"PK\x03\x04 not a zip") == "annotation_format_unsupported"
    assert word(b"\xff\xfe\x00bad", "a.csv") == "annotation_unreadable"
    many = "column_name,role,data_type\n" + "".join(f"c{i},X,int\n" for i in range(10_001))
    assert word(many) == "annotation_too_large"


def test_read_supplementary(tmp_path):
    path = str(tmp_path / "x.aasx")
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("aasx/suppl/x.csv", "hello")
        z.writestr("aasx/suppl/Big.csv", "x" * 50)
        z.writestr("aasx/suppl/Dup.csv", "1")
        z.writestr("aasx/suppl/dup.csv", "2")
    for value in ("/aasx/suppl/x.csv", "aasx/suppl/x.csv", "file:///aasx/suppl/x.csv", "/aasx/suppl/X.CSV",
                  "/aasx/suppl/x%2Ecsv"):
        assert read_supplementary(path, value) == (b"hello", None), value
    assert read_supplementary(path, "/aasx/suppl/none.csv") == (None, "annotation_file_missing")
    assert read_supplementary(path, "/aasx/suppl/DUP.csv") == (None, "annotation_file_missing")  # 둘이라 하나로 못 고름
    for bad in ("../x.csv", "/aasx/../../x.csv", "C:/x.csv", ""):
        assert read_supplementary(path, bad) == (None, "annotation_path_invalid"), bad
    assert read_supplementary(path, "/aasx/suppl/Big.csv", max_bytes=10) == (None, "annotation_too_large")
    assert read_supplementary(path, "https://example.test/x.csv") == (None, "annotation_external")
    assert read_supplementary(str(tmp_path / "missing.aasx"), "/a") == (None, "annotation_unreadable")


HEAD = "column_name,role,data_type,unit,description,categories,categories@ko\n"


def test_값_이름과_언어_칸을_읽는다():
    csv_text = HEAD + (
        "x,X,float,,,,\n"
        'y,Y,int,,d,"0=no failure|1=a=b| 2 ",0=정상|1=고장| 2 \n'
        "p,p,float,,,1,\n"
    )
    r = read_annotation(csv_text.encode(), "a.csv")
    assert (r.issue, r.notes) == (None, ())
    assert r.target["categories"] == ["0", "1", "2"]
    assert r.target["category_names"] == {"0": {"und": "no failure", "ko": "정상"},
                                          "1": {"und": "a=b", "ko": "고장"}}  # 첫 = 에서만 가르고, 이름 빈 값은 열쇠 없음
    assert r.probabilities == [{"column_name": "p", "data_type": "float", "of": "1"}]
    upper = read_annotation(csv_text.replace("categories@ko", "categories@KO").encode(), "a.csv")
    assert upper.target["category_names"]["0"]["ko"] == "정상"
    empty_lang = read_annotation(csv_text.replace("categories@ko", "categories@").encode(), "a.csv")
    assert empty_lang.target["category_names"] == {"0": {"und": "no failure"}, "1": {"und": "a=b"}}


def test_엇갈린_언어_칸_값_겹침_잘못된_P_행은_알림_낱말로_버린다():
    ok = "0=no|1=yes"
    mismatch = read_annotation((HEAD + f"y,Y,int,,,{ok},0=정상|2=고장\n").encode(), "a.csv")
    assert mismatch.notes == ("annotation_category_names_mismatch",)
    assert mismatch.target["category_names"] == {"0": {"und": "no"}, "1": {"und": "yes"}}  # 그 언어 칸만 버림
    dup = read_annotation((HEAD + "y,Y,int,,,0=a|0=b|1=c,\n").encode(), "a.csv")
    assert dup.notes == ("annotation_category_duplicate",) and dup.target["category_names"] is None
    dup_lang = read_annotation((HEAD + f"y,Y,int,,,{ok},0=정상|0=다시|1=고장\n").encode(), "a.csv")
    assert dup_lang.notes == ("annotation_category_duplicate",) and dup_lang.target["category_names"] is None  # 언어 칸 안 겹침도 표 전체
    bad = HEAD + f"y,Y,int,,,{ok},\n" + "".join(
        f"{n},P,float,,,{c},\n" for n, c in (("p1", "0|1"), ("p2", "9"), ("", "1"), ("p5", "")))
    r = read_annotation(bad.encode(), "a.csv")
    assert r.probabilities == [] and r.notes == ("annotation_probability_invalid",)  # 한 번만
    assert r.target["column_name"] == "y"


def test_옛_꼴은_이름_표와_확률_행과_알림이_없다():
    r = read_annotation(CSV.encode(), "a.csv")
    assert (r.target["category_names"], r.probabilities, r.notes, r.issue) == (None, [], (), None)
    old = read_annotation(CSV.replace("machine_failure,Y,int,,machine failure flag,", "m,Y,int,,,0|1").encode(), "a.csv")
    assert old.target["categories"] == ["0", "1"] and old.target["category_names"] is None
    bad = read_annotation(b"a,b\n1,2\n", "a.csv")
    assert (bad.target, bad.probabilities, bad.issue) == (None, [], "annotation_columns_missing")


def test_이름이_200자를_넘으면_그_이름만_버리고_알림_낱말_한_번():
    long = "가" * (MAX_NAME_CHARS + 1)
    edge = "나" * MAX_NAME_CHARS
    r = read_annotation((HEAD + f"y,Y,int,,,0={long}|1={edge}|2={long},0={long}|1=고장|2=기타\n").encode(), "a.csv")
    assert r.notes == ("annotation_category_name_too_long",)  # 여러 이름이 넘어도 한 번만
    assert r.target["category_names"] == {"1": {"und": edge, "ko": "고장"}, "2": {"ko": "기타"}}
    assert r.target["categories"] == ["0", "1", "2"]  # 값은 그대로
    assert long not in repr(r.notes)


# ---- 0258: 엑셀(xlsx) 주석 파일 — 시험 안에서 만든 합성 통합 문서만 쓴다(열 이름 · 값은 지어낸 것) ----

def _col(i: int) -> str:
    out = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        out = chr(65 + r) + out
    return out


def make_xlsx(sheets: list[list[list[str]]], *, shared: bool = True) -> bytes:
    """시트마다 줄 목록으로 최소 xlsx 를 만든다. shared 면 공유 글, 아니면 inlineStr. 빈 글 칸은 쓰지 않는다."""
    import io as _io
    strings: list[str] = []

    def cell(ref: str, v: str) -> str:
        if not shared:
            return f'<c r="{ref}" t="inlineStr"><is><t>{v}</t></is></c>'
        if v not in strings:
            strings.append(v)
        return f'<c r="{ref}" t="s"><v>{strings.index(v)}</v></c>'

    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    rns = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
    bodies = []
    for rows in sheets:
        xml_rows = "".join(
            f'<row r="{n + 1}">' + "".join(cell(f"{_col(i)}{n + 1}", v) for i, v in enumerate(row) if v) + "</row>"
            for n, row in enumerate(rows))
        bodies.append(f'<?xml version="1.0"?><worksheet {ns}><sheetData>{xml_rows}</sheetData></worksheet>')
    buf = _io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("xl/workbook.xml", f'<?xml version="1.0"?><workbook {ns} {rns}><sheets>' + "".join(
            f'<sheet name="S{i}" sheetId="{i + 1}" r:id="rId{i + 1}"/>' for i in range(len(sheets))) + "</sheets></workbook>")
        z.writestr("xl/_rels/workbook.xml.rels", '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   + "".join(f'<Relationship Id="rId{i + 1}" Type="ws" Target="worksheets/sheet{i + 1}.xml"/>' for i in range(len(sheets)))
                   + "</Relationships>")
        for i, body in enumerate(bodies):
            z.writestr(f"xl/worksheets/sheet{i + 1}.xml", body)
        if shared:
            z.writestr("xl/sharedStrings.xml", f'<?xml version="1.0"?><sst {ns}>' + "".join(f"<si><t>{v}</t></si>" for v in strings) + "</sst>")
    return buf.getvalue()


ROWS = [
    ["column_name", "role", "data_type", "unit", "description", "categories"],
    ["coil_temp", "X", "float", "degC", "coil temperature", ""],
    ["spindle_load", "X", "float", "", "", ""],
    ["", "X", "float", "mm", "no name row", ""],
    ["flatness", "Y", "float", "mm", "measured flatness", ""],
]


def test_xlsx_annotation_reads_target_and_inputs():
    for shared in (True, False):
        read = read_annotation(make_xlsx([ROWS], shared=shared), "tmp-anything.xlsx")
        assert read.issue is None and read.format == "xlsx"
        assert (read.target["column_name"], read.target["unit"], read.target["description"]) == ("flatness", "mm", "measured flatness")
        assert read.inputs == (
            {"column_name": "coil_temp", "data_type": "float", "unit": "degC", "description": "coil temperature"},
            {"column_name": "spindle_load", "data_type": "float", "unit": None, "description": None},
        )


def test_xlsx_format_from_content_not_name():
    data = make_xlsx([ROWS])
    for name in ("a.xlsx", "a.csv", "a.txt", "noext"):  # AAS 형식 표시 · 이름이 틀려도 내용이 정한다
        assert read_annotation(data, name).format == "xlsx", name
        assert read_target(data, name)[1] is None, name
    # 반대로 이름만 .xlsx 인 CSV 글은 CSV 로 읽힌다
    read = read_annotation(CSV.encode(), "a.xlsx")
    assert read.format == "csv" and read.target["column_name"] == "machine_failure"
    assert [i["column_name"] for i in read.inputs] == ["air_temperature_k", "product_type"]


def test_xlsx_header_found_below_title_rows_and_on_later_sheet():
    titled = [["a title line"], [], ["note", "", "x"], *ROWS]
    assert read_target(make_xlsx([titled]), "a.xlsx")[0]["column_name"] == "flatness"
    other = [["readme"], ["this sheet has no table"]]
    assert read_target(make_xlsx([other, ROWS]), "a.xlsx")[0]["column_name"] == "flatness"
    # 어느 시트에도 필수 열이 다 있는 줄이 없으면 columns_missing
    assert read_target(make_xlsx([other, [["column_name", "role"], ["a", "Y"]]]), "a.xlsx") == (None, "annotation_columns_missing")


def test_xlsx_issues():
    assert read_target(make_xlsx([[r for r in ROWS if r[1] != "Y"]]), "a.xlsx") == (None, "annotation_target_count")
    many = [ROWS[0], *([f"c{i}", "X", "int", "", "", ""] for i in range(10_001)), ["t", "Y", "int", "", "", ""]]
    assert read_target(make_xlsx([many], shared=False), "a.xlsx") == (None, "annotation_too_large")
    broken = zipfile.ZipFile  # 통합 문서 목차가 깨진 xlsx
    import io as _io
    buf = _io.BytesIO()
    with broken(buf, "w") as z:
        z.writestr("xl/workbook.xml", "<not-xml")
    assert read_target(buf.getvalue(), "a.xlsx") == (None, "annotation_unreadable")
    assert read_annotation(b"\xff\xfe\x00bad", "a.xlsx").issue == "annotation_unreadable"
