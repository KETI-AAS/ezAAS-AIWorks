# xlsx 첫 시트 읽기(0234) — openpyxl 없이 zipfile + defusedxml. 시트 XML 을 흘려 읽고 읽은 줄은 바로 버린다.
# 돌려주는 값은 글뿐이다: 첫 비지 않은 줄(열 이름) · 앞 줄들의 열마다 값 · 자료 줄 수. 날짜 모양 칸은 DATE 표시로 준다.
import posixpath
import re
import zipfile
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from itertools import islice

from defusedxml.ElementTree import fromstring, iterparse

DATE = "\x00date"
MAX_SHEET_ROWS = 500_000        # 이보다 많은 줄은 세지 않는다
MAX_XML_BYTES = 1 << 30         # 풀었을 때 이보다 큰 XML 은 읽지 않는다
_BUILTIN_DATE_FORMATS = {*range(14, 23), *range(45, 48)}


class TooBig(Exception):
    """줄 · 크기 상한을 넘었다."""


@dataclass
class Sheet:
    """읽으면서 차례로 채워진다 — 세는 중에 상한 · 시간을 넘어도 이미 읽은 열 이름은 남는다."""

    header: list[str] | None = None          # 열 이름(앞 max_columns 개)
    samples: list[list[str]] | None = None   # 열마다 앞 줄들의 비지 않은 값
    width: int | None = None                 # 열 수
    rows: int | None = None                  # 열 이름 줄을 뺀 자료 줄 수. 다 세지 못했으면 None


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _member(zf: zipfile.ZipFile, name: str, limit: int | None = None):
    info = zf.getinfo(name)
    if info.file_size > (MAX_XML_BYTES if limit is None else limit):
        raise TooBig
    return zf.open(info)


def _first_sheet_path(zf: zipfile.ZipFile) -> str:
    book = fromstring(_member(zf, "xl/workbook.xml").read())
    sheet = next(e for e in book.iter() if _local(e.tag) == "sheet")
    rid = next(v for k, v in sheet.attrib.items() if _local(k) == "id")
    rels = fromstring(_member(zf, "xl/_rels/workbook.xml.rels").read())
    target = next(e.attrib["Target"] for e in rels if e.attrib.get("Id") == rid)
    return target.lstrip("/") if target.startswith("/") else posixpath.normpath(posixpath.join("xl", target))


def _date_styles(zf: zipfile.ZipFile) -> set[int]:
    """칸 서식 번호(s) 중 날짜 · 시각 모양인 것."""
    if "xl/styles.xml" not in zf.namelist():
        return set()
    root = fromstring(_member(zf, "xl/styles.xml").read())
    custom = {e.attrib.get("numFmtId"): e.attrib.get("formatCode", "") for e in root.iter() if _local(e.tag) == "numFmt"}
    dates = set()
    for group in (e for e in root.iter() if _local(e.tag) == "cellXfs"):
        for index, xf in enumerate(group):
            fmt = xf.attrib.get("numFmtId", "0")
            code = re.sub(r'"[^"]*"|\[[^\]]*\]|\\.', "", custom.get(fmt, ""))  # 따옴표 글 · 색 표시는 뺀다
            if (fmt.isdigit() and int(fmt) in _BUILTIN_DATE_FORMATS) or re.search(r"[ymdhs]", code, re.I):
                dates.add(index)
    return dates


def _column(ref: str, fallback: int) -> int:
    letters = re.match(r"[A-Z]+", ref or "")
    if not letters:
        return fallback
    n = 0
    for ch in letters.group():
        n = n * 26 + ord(ch) - 64
    return n - 1


def _cell(c, dates: set[int]) -> tuple[str, str] | None:
    """(종류, 글). 값이 없는 칸은 None. 종류 s 는 공유 글 번호다."""
    kind = c.attrib.get("t", "n")
    if kind == "inlineStr":
        text = "".join(e.text or "" for e in c.iter() if _local(e.tag) == "t")
        return ("text", text) if text else None
    value = next((e.text for e in c if _local(e.tag) == "v"), None)
    if value is None or value == "":
        return None
    if kind == "s":
        return ("s", value)
    if kind == "b":
        return ("text", "true" if value == "1" else "false")
    style = c.attrib.get("s", "0")
    if kind == "n" and style.isdigit() and int(style) in dates:
        return ("text", DATE)
    return ("text", value)


def _rows(zf: zipfile.ZipFile, path: str, dates: set[int], limit: int | None = None) -> Iterator[dict[int, tuple[str, str]]]:
    """값이 하나라도 있는 줄을 {열 번호: (종류, 글)} 로."""
    data = None
    with _member(zf, path, limit) as f:
        for event, el in iterparse(f, events=("start", "end")):
            name = _local(el.tag)
            if event == "start":
                if name == "sheetData":
                    data = el
                continue
            if name != "row":
                continue
            found, at = {}, -1
            for c in el:
                at = _column(c.attrib.get("r", ""), at + 1)
                if (cell := _cell(c, dates)) is not None:
                    found[at] = cell
            if data is not None:
                data.clear()  # 읽은 줄은 버린다
            if found:
                yield found


def _shared(zf: zipfile.ZipFile, wanted: set[int], check: Callable[[], None], limit: int | None = None) -> dict[int, str]:
    if not wanted or "xl/sharedStrings.xml" not in zf.namelist():
        return {}
    out, index, root, last = {}, 0, None, max(wanted)
    with _member(zf, "xl/sharedStrings.xml", limit) as f:
        for event, el in iterparse(f, events=("start", "end")):
            if root is None:
                root = el
            if event != "end" or _local(el.tag) != "si":
                continue
            if index in wanted:
                # 읽는 법 표시(rPh)의 글은 빼고, 칸의 글(t · r/t)만 잇는다
                parts = [e for e in el if _local(e.tag) in ("t", "r")]
                out[index] = "".join((t.text or "") for p in parts for t in p.iter() if _local(t.tag) == "t")
            index += 1
            root.clear()
            if index > last:
                break
            if index % 1000 == 0:
                check()
    return out


def read_first_sheet(path: str, sheet: Sheet, check: Callable[[], None], *, max_columns: int, sample_rows: int) -> None:
    """첫 시트를 읽어 sheet 를 채운다. 값이 있는 첫 줄이 열 이름 줄이다."""
    with zipfile.ZipFile(path) as zf:
        rows = _rows(zf, _first_sheet_path(zf), _date_styles(zf))
        header = next(rows, None)
        if header is None:
            sheet.header, sheet.samples, sheet.width, sheet.rows = [], [], 0, 0
            return
        sample = list(islice(rows, sample_rows))
        first, last = min(header), max(header)
        shown = range(first, min(last + 1, first + max_columns))
        wanted = {int(r[i][1]) for r in (header, *sample) for i in shown if i in r and r[i][0] == "s"}
        strings = _shared(zf, wanted, check)

        def text(row: dict, i: int) -> str:
            kind, value = row.get(i, ("text", ""))
            return (strings.get(int(value), "") if kind == "s" else value).strip()

        sheet.header = [text(header, i) for i in shown]
        sheet.samples = [[v for r in sample if (v := text(r, i))] for i in shown]
        sheet.width = last - first + 1
        count = len(sample)
        for _row in rows:
            count += 1
            if count > MAX_SHEET_ROWS:
                raise TooBig
            if count % 1000 == 0:
                check()
        sheet.rows = count


# ---- 시트마다 줄을 열 자리대로(0258 주석 파일) — 작은 표만. 열 자리를 지키므로 빈 칸은 "" 로 남는다 ----

def _sheet_paths(zf: zipfile.ZipFile, limit: int) -> list[str]:
    """통합 문서의 시트 경로를 문서 차례대로."""
    book = fromstring(_member(zf, "xl/workbook.xml", limit).read())
    rels = fromstring(_member(zf, "xl/_rels/workbook.xml.rels", limit).read())
    targets = {e.attrib.get("Id"): e.attrib.get("Target", "") for e in rels}
    out = []
    for sheet in (e for e in book.iter() if _local(e.tag) == "sheet"):
        rid = next((v for k, v in sheet.attrib.items() if _local(k) == "id"), None)
        target = targets.get(rid)
        if target:
            out.append(target.lstrip("/") if target.startswith("/") else posixpath.normpath(posixpath.join("xl", target)))
    return out


def is_xlsx(source) -> bool:
    """zip 이고 xl/workbook.xml 이 있으면 xlsx. 이름 · 형식 표시는 보지 않는다."""
    try:
        with zipfile.ZipFile(source) as zf:
            return "xl/workbook.xml" in zf.namelist()
    except (zipfile.BadZipFile, OSError, RuntimeError, NotImplementedError):
        return False


def read_sheet_rows(source, *, max_rows: int, max_xml_bytes: int, max_columns: int) -> list[list[list[str]]]:
    """시트마다 값이 있는 줄들 — 줄은 A 열부터 마지막 값 열까지(앞 max_columns 열만)의 글 목록(빈 칸은 ""). 날짜 표시 없이 칸의 글 그대로.
    한 시트의 줄이 max_rows 를 넘거나 풀린 XML 하나가 max_xml_bytes 를 넘으면 TooBig. source 는 경로 또는 파일 꼴."""
    with zipfile.ZipFile(source) as zf:
        names = set(zf.namelist())
        sheets: list[list[dict[int, tuple[str, str]]]] = []
        for path in _sheet_paths(zf, max_xml_bytes):
            if path not in names:
                continue
            rows = []
            for row in _rows(zf, path, set(), max_xml_bytes):
                row = {i: c for i, c in row.items() if i < max_columns}
                if not row:
                    continue
                rows.append(row)
                if len(rows) > max_rows:
                    raise TooBig
            sheets.append(rows)
        wanted = {int(v) for rows in sheets for r in rows for kind, v in r.values() if kind == "s"}
        strings = _shared(zf, wanted, lambda: None, max_xml_bytes)
        return [[[(strings.get(int(r[i][1]), "") if r[i][0] == "s" else r[i][1]) if i in r else "" for i in range(max(r) + 1)]
                 for r in rows] for rows in sheets]
