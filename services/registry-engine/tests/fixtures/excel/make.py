# 시험 엑셀 만들기(카드 0366). 모두 지어낸 값이다. 기대 CSV 는 여기서 만들지 않는다 — 손으로 적은 파일이다.  python make.py
import datetime as dt
import zipfile
from pathlib import Path

from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference

HERE = Path(__file__).parent


def book(rows, name="Sheet1"):
    wb = Workbook()
    wb.active.title = name
    fill(wb.active, rows)
    return wb


def fill(ws, rows):
    for r, row in enumerate(rows, 1):
        for c, value in enumerate(row, 1):
            if value is not None:
                ws.cell(r, c).value = value
                if isinstance(value, str):
                    ws.cell(r, c).data_type = "s"  # 「=」 로 시작하는 글도 글로


one = book([["temp", "speed", "memo", "code", "ok", "label"],
            [1.5, 200, "a,b", "001", True, 0],
            [2.25, None, 'say "hi"', "002", False, 1],
            [-3, 0.1, "=not formula", "010", True, 0],
            [None] * 6,
            [4, 1e-7, "두 줄\n글", "011", False, 1]])
one.save(HERE / "one-sheet.xlsx")

many = book([["x"], [1]], "숨긴 시트")
many.active.sheet_state = "hidden"
fill(many.create_sheet("측정"), [["temp", "label"], [10, 0], [11, 1]])
fill(many.create_sheet("조건 & 값"), [["speed", "label", "note"], [5, "OK", "가"], [6, "NG", None]])
chart = BarChart()
chart.add_data(Reference(many["측정"], min_col=1, min_row=1, max_row=3), titles_from_data=True)
many.create_chartsheet("그림", 1).add_chart(chart)
many.active = 2
many.save(HERE / "many-sheets.xlsx")

titled = book([["공정 시험 기록"], ["작성", "2026-01-02", "담당", "가"], [], ["temp", "speed", "press", "mode", "label"],
               [1, 2, 3, "a", 0], [4, 5, None, "b", 1]])
titled.save(HERE / "title-rows.xlsx")

dates = book([["day", "at", "clock", "spent", "kor", "plain"],
              [dt.date(2026, 1, 2), dt.datetime(2026, 1, 2, 8, 30), dt.time(8, 30), dt.timedelta(hours=30, minutes=5), dt.date(2026, 1, 2), 46024],
              [dt.date(1900, 1, 31), dt.datetime(2026, 1, 3), dt.time(23, 59, 59), dt.timedelta(minutes=1), dt.date(2024, 2, 29), 0.5]])
for row in (2, 3):
    for col, fmt in enumerate(["yyyy-mm-dd", "yyyy-mm-dd hh:mm", "h:mm:ss", "[h]:mm:ss", 'yyyy"년" m"월" d"일"', "General"], 1):
        dates.active.cell(row, col).number_format = fmt
dates.save(HERE / "dates.xlsx")

merged = book([["시험 결과", None, None], ["lot", "temp", "label"], ["L1", 1, 0], [None, 2, 1], ["L2", 3, 0]])
merged.active.merge_cells("A1:C1")
merged.active.merge_cells("A3:A4")
merged.save(HERE / "merged.xlsx")

# 거절할 것
book([[None, "temp", "label"], [0, 1, 0], [1, 2, 1]]).save(HERE / "refuse-blank-name.xlsx")
bad = book([["temp", "twice"], [1, None]])
bad.active["B2"] = "=A2*2"  # openpyxl 은 계산값을 저장하지 않는다
bad.save(HERE / "refuse-formula.xlsx")
Workbook().save(HERE / "refuse-empty.xlsx")
guide = book([["안내"], ["Column_Name", "role", "data_type"], ["temp", "X", "float"]], "설명")
fill(guide.create_sheet("데이터"), [["temp", "label"], [1, 0]])
guide.save(HERE / "refuse-guide.xlsx")

# openpyxl 이 만들지 않는 꼴을 손으로: 앞붙이 붙은 태그 · 17자리 수 · 읽는 법 표시 · 내장 한국어 날짜 서식 · 1904 체계 · 저장된 수식 값 · 자리 표시 없는 칸 · 공백뿐인 칸
NS = 'xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PARTS = {
    "xl/workbook.xml": f'<x:workbook {NS} xmlns:r="{REL}"><x:workbookPr date1904="1"/><x:sheets><x:sheet name="raw" sheetId="1" r:id="rId1"/></x:sheets></x:workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                                  f'<Relationship Id="rId1" Type="{REL}/worksheet" Target="/xl/worksheets/sheet1.xml"/></Relationships>',
    "xl/styles.xml": f'<x:styleSheet {NS}><x:cellStyleXfs><x:xf numFmtId="14"/></x:cellStyleXfs><x:cellXfs><x:xf numFmtId="0"/><x:xf numFmtId="31"/></x:cellXfs></x:styleSheet>',
    "xl/sharedStrings.xml": f'<x:sst {NS}><x:si><x:r><x:t>공정</x:t></x:r><x:r><x:t xml:space="preserve"> A&amp;B</x:t></x:r><x:rPh sb="0" eb="1"><x:t>읽기</x:t></x:rPh></x:si>'
                            '<x:si><x:t xml:space="preserve">  </x:t></x:si><x:si><x:t/></x:si></x:sst>',
    "xl/worksheets/sheet1.xml": f'<x:worksheet {NS}><x:dimension ref="A1:Z99"/><x:sheetData>'
                                '<x:row r="1"><x:c r="B1" t="s"><x:v>1</x:v></x:c><x:c r="C1" t="s"><x:v>2</x:v></x:c></x:row>'
                                '<x:row r="2"><x:c r="B2" t="s"><x:v>0</x:v></x:c><x:c t="inlineStr"><x:is><x:t>n&#49;</x:t></x:is></x:c><x:c t="str"><x:f>"d"</x:f><x:v>d</x:v></x:c><x:c r="E2" t="inlineStr"><x:is><x:t>big</x:t></x:is></x:c></x:row>'
                                '<x:row r="3"><x:c r="B3"><x:v>2.2999999999999998</x:v></x:c><x:c r="C3"><x:v>1E-7</x:v></x:c><x:c r="D3" s="1"><x:v>1</x:v></x:c><x:c r="E3"><x:v>1.5E+22</x:v></x:c></x:row>'
                                '<x:row r="4"><x:c r="B4"><x:f>1+1</x:f><x:v>2</x:v></x:c><x:c r="C4"><x:v>-0</x:v></x:c><x:c r="D4" s="1"/><x:c r="E4" t="e"><x:v>#N/A</x:v></x:c></x:row>'
                                '<x:row r="5"><x:c r="B5"><x:v>1.0000000000000001E-5</x:v></x:c><x:c r="C5"><x:v>2.02506161234568E+16</x:v></x:c><x:c r="D5" s="1"><x:v>44000.25</x:v></x:c><x:c r="E5" t="str"><x:f>""</x:f><x:v></x:v></x:c></x:row>'
                                "</x:sheetData></x:worksheet>",
}
with zipfile.ZipFile(HERE / "raw-xml.xlsx", "w", zipfile.ZIP_DEFLATED) as zf:
    for name, text in PARTS.items():
        zf.writestr(name, '<?xml version="1.0" encoding="UTF-8"?>\r\n' + text)
