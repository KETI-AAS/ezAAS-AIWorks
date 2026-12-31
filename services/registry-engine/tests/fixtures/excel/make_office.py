# Microsoft Excel · LibreOffice 가 저장한 시험 엑셀 만들기(카드 0366). openpyxl 이 쓰지 않는 꼴(x15:workbookPr · 조건부 서식 번호 · _x000D_ · Strict 날짜)이 여기에만 있다.
# 모두 지어낸 값이다. 기대 CSV 는 손으로 적은 파일이다. Windows + Excel + pywin32 + LibreOffice 가 있어야 한다.  python make_office.py
# 저장본에 남는 사용자 이름과 로컬 경로는 zip 안의 글만 고쳐 지운다. openpyxl 로 다시 저장하면 위의 꼴이 사라진다.
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path

import win32com.client

HERE = Path(__file__).parent
SOFFICE = r"C:\Program Files\LibreOffice\program\soffice.exe"
XLSX, STRICT = 51, 61
DAY, AT, CLOCK, SPENT = "yyyy-mm-dd", "yyyy-mm-dd hh:mm:ss", "hh:mm:ss", "[h]:mm:ss"


def clean(source: Path, target: Path) -> None:
    with zipfile.ZipFile(source) as old, zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as new:
        for name in old.namelist():
            data = old.read(name)
            if name in ("xl/workbook.xml", "docProps/core.xml", "docProps/app.xml"):
                text = data.decode("utf-8")
                text = re.sub(r"<mc:AlternateContent.*?</mc:AlternateContent>", "", text, flags=re.S)
                text = re.sub(r"(<(dc:creator|cp:lastModifiedBy|Company)>)[^<]*", r"\1", text)
                data = text.encode("utf-8")
            new.writestr(zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)), data, zipfile.ZIP_DEFLATED)


def dates(shift: int, early: int) -> list[list]:
    """shift: 1904 체계면 1462. early: 1900-02-28(1904 체계는 1904-02-28)의 번호."""
    return [["day", "at", "clock", "spent", "temp", "label"],
            [(46024 - shift, DAY), (46024 + 8.5 / 24 - shift, AT), (8.5 / 24, CLOCK), (30 / 24, SPENT), 1.5, 0],
            [(early, DAY), (46025 - shift, AT), (86399 / 86400, CLOCK), (1 / 24, SPENT), 2, 1]]


def main() -> None:
    app = win32com.client.DispatchEx("Excel.Application")  # 떠 있는 Excel 과 다른 프로그램으로 띄운다
    app.DisplayAlerts = False
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp)

        def save(name, rows, kind=XLSX, date1904=False, formats=()):
            wb = app.Workbooks.Add()
            while wb.Worksheets.Count > 1:
                wb.Worksheets(wb.Worksheets.Count).Delete()
            wb.Date1904 = date1904
            ws = wb.Worksheets(1)
            ws.Name = "Sheet1"
            for r, row in enumerate(rows, 1):
                for c, value in enumerate(row, 1):
                    if value is None:
                        continue
                    cell = ws.Cells(r, c)
                    if isinstance(value, tuple):
                        value, cell.NumberFormat = value
                    if isinstance(value, str) and value.startswith("="):
                        cell.Formula = value
                    else:
                        cell.Value2 = value
            for fmt in formats:
                ws.Range("C2:C3").FormatConditions.Add(2, 0, "=$C2>0").NumberFormat = fmt
            wb.SaveAs(str(raw / name), FileFormat=kind)
            wb.Close(False)
            clean(raw / name, HERE / name)

        try:
            save("excel-1904.xlsx", dates(1462, 58), date1904=True)
            save("excel-strict.xlsx", dates(0, 59), STRICT)
            save("excel-strict-1904.xlsx", dates(1462, 58), STRICT, date1904=True)
            # 조건부 서식의 서식 번호가 칸 서식 번호(46)와 겹친다
            save("excel-cf.xlsx", [["clock", "spent", "temp", "label"],
                                   [(8.5 / 24, "h:mm:ss AM/PM"), (30 / 24, SPENT), 1, 0],
                                   [(9 / 24, "h:mm:ss AM/PM"), (1 / 24, SPENT), 2, 1]], formats=("yyyy/mm/dd", "0.000", "hh:mm"))
            # 프로그램이 넣은 CR+LF 줄바꿈 · 글자 그대로의 _x000D_
            save("excel-crlf.xlsx", [["temp\r\n(C)", "memo", "calc", "label"],
                                     [1, "x\r\ny", '="p"&CHAR(13)&CHAR(10)&"q"', 0],
                                     [2, "a_x000D_b", '="r"', 1]])
            save("excel-blank-name.xlsx", [[None, "mode", "label"], ["a", "m1", "OK"], ["b", "m2", "NG"]])
        finally:
            app.Quit()
        # LibreOffice 는 1904 만: Strict 의 시각은 글로 바꾸고 수식 결과의 _x000D_ 는 글자로 굳혀, 파일 안의 값이 이미 다르다
        for name in ("excel-1904.xlsx",):
            subprocess.run([SOFFICE, f"-env:UserInstallation={(raw / 'profile').as_uri()}", "--headless", "--convert-to", "xlsx:Calc MS Excel 2007 XML", "--outdir", str(raw / "lo"), str(HERE / name)], check=True, timeout=120)
            clean(raw / "lo" / name, HERE / name.replace("excel-", "libre-"))


if __name__ == "__main__":
    main()
