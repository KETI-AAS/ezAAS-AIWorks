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
    assert word(CSV, "a.xlsx") == "annotation_format_unsupported"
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
