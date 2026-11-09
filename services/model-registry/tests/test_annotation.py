# 시험 안에서 만든 CSV · 작은 AASX(zip)만 본다. 실제 파일은 못 본다.
import zipfile

from app.aasx import read_supplementary
from app.annotation import read_target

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
