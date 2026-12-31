# xlsx 시트 읽기(0234) — openpyxl 없이 zipfile + defusedxml. 시트 XML 을 흘려 읽고 읽은 줄은 바로 버린다. 돌려주는 값은 글뿐이다.
# 데이터 표로 읽는 규칙(0366)은 화면 frontend/lib/register/excel-table.ts 와 같다. 한쪽만 고치지 않는다 — 같은 시험 엑셀(tests/fixtures/excel)로 둘을 맞댄다:
# 제목 줄 = 표 폭(값이 있는 열 전체)을 빈 칸 없이 채운 첫 줄 · 그 위 줄은 버리고 센다 · 날짜는 ISO 글 · 병합 칸은 왼쪽 위 값만 · 수식은 저장된 값만.
import datetime as dt
import math
import posixpath
import re
import zipfile
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from decimal import Decimal

from defusedxml.ElementTree import fromstring, iterparse

DATE = "\x00date"
MAX_SHEET_ROWS = 500_000        # 이보다 많은 줄은 세지 않는다
MAX_XML_BYTES = 1 << 30         # 풀었을 때 이보다 큰 XML 은 읽지 않는다
# 27~36 · 50~58 은 한국어 · 중국어 · 일본어 엑셀의 내장 날짜 · 시각 서식
_BUILTIN_KINDS = {**dict.fromkeys([*range(14, 18), *range(27, 37), *range(50, 59)], "date"),
                  **dict.fromkeys([*range(18, 22), 45, 47], "time"), 22: "datetime", 46: "elapsed"}


class TooBig(Exception):
    """줄 · 크기 상한을 넘었다."""


class NoTable(Exception):
    """시트를 데이터 표로 읽을 수 없다(제목 줄 없음 · 계산값이 저장되지 않은 수식)."""


@dataclass
class Sheet:
    """읽으면서 차례로 채워진다 — 세는 중에 상한 · 시간을 넘어도 이미 읽은 열 이름은 남는다."""

    header: list[str] | None = None          # 열 이름(앞 max_columns 개)
    samples: list[list[str]] | None = None   # 열마다 앞 줄들의 비지 않은 값
    width: int | None = None                 # 열 수
    rows: int | None = None                  # 열 이름 줄을 뺀 자료 줄 수. 다 세지 못했으면 None


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _unescape(text: str) -> str:
    """칸의 글에만 쓰는 _xHHHH_ 표기(_x000D_ = CR · _x005F_ = 글자 그대로의 밑줄)를 풀고 줄바꿈을 LF 로 맞춘다. 빈 글자(0000)와 반쪽 글자(D800~DFFF)는 저장할 수 없어 적힌 그대로 둔다."""
    if "_x" in text:
        text = re.sub(r"_x(?!0000|[dD][89a-fA-F])([0-9a-fA-F]{4})_", lambda m: chr(int(m[1], 16)), text)
    return text.replace("\r\n", "\n").replace("\r", "\n") if "\r" in text else text


def _member(zf: zipfile.ZipFile, name: str, limit: int | None = None):
    info = zf.getinfo(name)
    if info.file_size > (MAX_XML_BYTES if limit is None else limit):
        raise TooBig
    return zf.open(info)


def _data_sheets(zf: zipfile.ZipFile) -> tuple[list[tuple[str, str]], bool]:
    """(보이는 데이터 시트의 (이름, 경로) — 숨긴 시트 · 차트 시트는 뺀다, 1904 날짜 체계인가)."""
    book = fromstring(_member(zf, "xl/workbook.xml").read())
    rels = fromstring(_member(zf, "xl/_rels/workbook.xml.rels").read())
    targets = {e.attrib.get("Id"): e.attrib.get("Target", "") for e in rels if e.attrib.get("Type", "/worksheet").endswith("/worksheet")}
    sheets, date1904 = [], False
    for e in book.iter():
        # Excel 은 끝에 <x15:workbookPr> 를 하나 더 쓴다. 이 속성이 없는 태그는 앞에서 읽은 값을 바꾸지 않는다
        if _local(e.tag) == "workbookPr" and "date1904" in e.attrib:
            date1904 = e.attrib.get("date1904") in ("1", "true")
        if _local(e.tag) != "sheet" or e.attrib.get("state", "visible") != "visible":
            continue
        if target := targets.get(next((v for k, v in e.attrib.items() if _local(k) == "id"), None)):
            sheets.append((e.attrib.get("name", ""), _sheet_path(target)))
    return sheets, date1904


def _sheet_path(target: str) -> str:
    return target.lstrip("/") if target.startswith("/") else posixpath.normpath(posixpath.join("xl", target))


def _custom_kind(code: str) -> str | None:
    """서식 글 → date · datetime · time · elapsed(지난 시간) · None. 따옴표 글 · 색 표시 · \\글자는 뺀다."""
    bare = re.sub(r'"[^"]*"|\\.', "", code)
    if re.search(r"\[(h+|m+|s+)\]", bare, re.I):
        return "elapsed"
    bare = re.sub(r"\[[^\]]*\]", "", bare)
    if not re.search(r"[ymdhs]", bare, re.I):
        return None
    clock = re.search(r"[hs]", bare, re.I)
    if re.search(r"[yd]", bare, re.I):
        return "datetime" if clock else "date"
    return "time" if clock else "date"


def _date_styles(zf: zipfile.ZipFile) -> dict[int, str]:
    """칸 서식 번호(s) → 날짜 · 시각 꼴. 날짜가 아닌 서식은 싣지 않는다."""
    if "xl/styles.xml" not in zf.namelist():
        return {}
    root = fromstring(_member(zf, "xl/styles.xml").read())
    # 조건부 서식(dxfs)의 numFmt 는 번호가 겹쳐도 칸 서식이 아니다
    custom = {e.attrib.get("numFmtId"): e.attrib.get("formatCode", "") for g in root if _local(g.tag) == "numFmts" for e in g}
    kinds = {}
    for group in (e for e in root.iter() if _local(e.tag) == "cellXfs"):
        for index, xf in enumerate(group):
            fmt = xf.attrib.get("numFmtId", "0")
            kind = _custom_kind(custom[fmt]) if fmt in custom else _BUILTIN_KINDS.get(int(fmt)) if fmt.isdigit() else None
            if kind:
                kinds[index] = kind
    return kinds


def number_text(raw: str) -> str:
    """저장된 수 글 → 가장 짧은 십진 글(2.2999999999999998 → 2.3). 화면(JS String(Number))과 같은 꼴. 수가 아니면 그대로."""
    try:
        value = float(raw)
    except ValueError:
        return raw
    if not math.isfinite(value):
        return raw
    if value == 0:
        return "0"
    short = Decimal(repr(value)).normalize()
    if 1e-6 <= abs(value) < 1e21:
        return format(short, "f")
    sign, digits, exponent = short.as_tuple()
    head, *rest = map(str, digits)
    power = exponent + len(digits) - 1
    return f"{'-' if sign else ''}{head}{'.' + ''.join(rest) if rest else ''}e{'+' if power >= 0 else '-'}{abs(power)}"


_DAY = 86_400_000  # 하루의 밀리초


def _clock(ms: int) -> str:
    s, rest = divmod(ms, 1000)
    return f"{s // 3600:02}:{s // 60 % 60:02}:{s % 60:02}" + (f".{rest:03}" if rest else "")


def date_text(raw: str, kind: str, date1904: bool) -> str:
    """엑셀 날짜 수 → ISO 글. 날짜로 볼 수 없는 수(음수 · 9999년 뒤)는 수 그대로."""
    try:
        serial = float(raw)
    except ValueError:
        return raw
    if not 0 <= serial < 2_958_466:
        return number_text(raw)
    total = math.floor(serial * _DAY + 0.5)
    if kind == "elapsed":
        return _clock(total)
    day, ms = divmod(total, _DAY)
    if day == 0 and (kind == "time" or not date1904):
        return _clock(ms)  # 날짜 없는 시각
    # 1900 체계의 60일(없는 2월 29일) 앞은 하루 어긋난다
    base = dt.date(1904, 1, 1) if date1904 else dt.date(1899, 12, 31 if day < 60 else 30)
    try:
        date = (base + dt.timedelta(days=day)).isoformat()
    except OverflowError:
        return number_text(raw)
    return date if kind == "date" and ms == 0 else f"{date}T{_clock(ms)}"


_ISO = re.compile(r"(?:([0-9]{4}-[0-9]{2}-[0-9]{2}))?(?:T?([0-9]{2}):([0-9]{2})(?::([0-9]{2}(?:\.[0-9]+)?))?)?Z?")
_SPAN = re.compile(r"PT([0-9]+)H([0-9]+)M([0-9]+(?:\.[0-9]+)?)S")


def iso_text(raw: str, style: str | None, date1904: bool) -> str | None:
    """Strict 형식의 날짜 칸(t="d")은 수가 아니라 ISO 글이다(08:30 이 08:29:59.99999979 로 적힌다). 날짜 수로 되돌려 같은 길로 읽는다. 날짜 글이 아니면 None."""
    span = _SPAN.fullmatch(raw)
    m = None if span else _ISO.fullmatch(raw)
    if not span and not (m and (m[1] or m[2])):
        return None
    h, minute, s = span.groups() if span else m.groups()[1:]
    clock = (float(h or 0) * 3600 + float(minute or 0) * 60 + float(s or 0)) / 86_400
    if not span and not m[1]:
        return date_text(repr(clock), "time", date1904)
    day = 0
    if not span:
        try:
            day = (dt.date.fromisoformat(m[1]) - dt.date(1899, 12, 30)).days
        except ValueError:
            return None
    # Excel 은 1904 체계에서도 지난 시간을 1899-12-30 부터 센다
    serial = day - (1462 if date1904 else 0) + clock
    return None if serial < 0 else date_text(repr(serial), style or ("elapsed" if span else "datetime" if h else "date"), date1904)


def _column(ref: str, fallback: int) -> int:
    letters = re.match(r"[A-Z]+", ref or "")
    if not letters:
        return fallback
    n = 0
    for ch in letters.group():
        n = n * 26 + ord(ch) - 64
    return n - 1


def _cell(c) -> tuple[str, str] | None:
    """(종류, 글). 값이 없는 칸은 None. 종류 s 는 공유 글 번호, number 는 수(날짜 포함) · 참거짓이다."""
    kind = c.attrib.get("t", "n")
    if kind == "inlineStr":
        # 읽는 법 표시(rPh)의 글은 뺀다
        text = "".join(t.text or "" for e in c for p in e if _local(p.tag) in ("t", "r") for t in p.iter() if _local(t.tag) == "t")
        return ("text", _unescape(text)) if text else None
    value = next((e.text for e in c if _local(e.tag) == "v"), None)
    if value is None or value == "":
        return None
    if kind == "s":
        return ("s", value)
    if kind == "b":
        return ("number", "true" if value == "1" else "false")
    return ("number", value) if kind == "n" else ("text", _unescape(value))


def _rows(zf: zipfile.ZipFile, path: str, limit: int | None = None, read: Callable = _cell) -> Iterator[dict[int, tuple[str, str]]]:
    """값이 하나라도 있는 줄을 {열 번호: (종류, 글)} 로. read 는 칸 하나를 읽는 법."""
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
                if (cell := read(c)) is not None:
                    found[at] = cell
            if data is not None:
                data.clear()  # 읽은 줄은 버린다
            if found:
                yield found


def _si_text(si) -> str:
    """공유 글 하나. 읽는 법 표시(rPh)의 글은 빼고, 칸의 글(t · r/t)만 잇는다."""
    parts = [e for e in si if _local(e.tag) in ("t", "r")]
    return _unescape("".join((t.text or "") for p in parts for t in p.iter() if _local(t.tag) == "t"))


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
                out[index] = _si_text(el)
            index += 1
            root.clear()
            if index > last:
                break
            if index % 1000 == 0:
                check()
    return out


def _blank_strings(zf: zipfile.ZipFile, check: Callable[[], None]) -> set[int]:
    """공유 글 가운데 빈 글(공백뿐)의 번호. 이런 칸은 빈 칸이다."""
    if "xl/sharedStrings.xml" not in zf.namelist():
        return set()
    out, index, root = set(), 0, None
    with _member(zf, "xl/sharedStrings.xml") as f:
        for event, el in iterparse(f, events=("start", "end")):
            if root is None:
                root = el
            if event != "end" or _local(el.tag) != "si":
                continue
            if not _si_text(el).strip():
                out.add(index)
            index += 1
            root.clear()
            if index % 1000 == 0:
                check()
    return out


@dataclass
class _Finder:
    """줄을 차례로 받아 제목 줄을 찾는다. 표가 넓어지면 앞에서 찾은 줄을 버린다."""

    keep: int | None                       # 제목 줄 뒤로 남길 줄 수. None 이면 전부
    first: int | None = None
    last: int = -1
    seen: int = 0                          # 값이 있는 줄 수
    at: int | None = None                  # 제목 줄의 차례(= 그 위에서 버린 줄 수)
    header: dict = field(default_factory=dict)
    rows: list[dict] = field(default_factory=list)

    def add(self, row: dict) -> None:
        low, high = min(row), max(row)
        if self.first is None or low < self.first or high > self.last:
            self.first = low if self.first is None else min(self.first, low)
            self.last = max(self.last, high)
            self.at = None
        if self.at is None and len(row) == self.last - self.first + 1:
            self.at, self.header, self.rows = self.seen, row, []
        elif self.at is not None and (self.keep is None or len(self.rows) < self.keep):
            self.rows.append(row)
        self.seen += 1

    def check_header(self) -> None:
        # 위에 버린 줄이 있는데 찾은 줄에 수 · 날짜가 있으면 자료 줄이다(제목 하나가 빈 표). 추측하지 않는다
        if self.at is None or (self.at > 0 and any(kind in ("number", DATE) for kind, _ in self.header.values())):
            raise NoTable("제목 줄 없음")


def _table_rows(zf: zipfile.ZipFile, path: str, date1904: bool, check: Callable[[], None]) -> Iterator[dict[int, tuple[str, str]]]:
    """데이터 표로 읽는 줄들: 수는 짧은 글 · 날짜는 (DATE, ISO 글) · 공백뿐인 칸은 빈 칸."""
    kinds, blank = _date_styles(zf), _blank_strings(zf, check)

    def read(c) -> tuple[str, str] | None:
        cell = _cell(c)
        if cell is None:
            if c.attrib.get("t") not in ("str", "inlineStr") and any(_local(e.tag) == "f" for e in c):
                raise NoTable("계산값이 저장되지 않은 수식")
            return None
        kind, value = cell
        if (kind == "s" and int(value) in blank) or not value.strip():
            return None
        style = c.attrib.get("s", "0")
        date = kinds.get(int(style)) if style.isdigit() else None
        if c.attrib.get("t") == "d" and (iso := iso_text(value, date, date1904)) is not None:
            return (DATE, iso)
        if kind != "number" or c.attrib.get("t", "n") != "n":
            return cell
        return (DATE, date_text(value, date, date1904)) if date else (kind, number_text(value))

    return _rows(zf, path, read=read)


def read_first_sheet(path: str, sheet: Sheet, check: Callable[[], None], *, max_columns: int, sample_rows: int) -> None:
    """첫 데이터 시트를 읽어 sheet 를 채운다. 세다가 멈춰도 그때까지 찾은 열 이름은 남긴다. 날짜 칸의 견본 값은 DATE 표시다."""
    with zipfile.ZipFile(path) as zf:
        sheets, date1904 = _data_sheets(zf)
        found = _Finder(sample_rows)
        try:
            for row in _table_rows(zf, sheets[0][1], date1904, check):
                found.add(row)
                if found.seen > MAX_SHEET_ROWS + 1:
                    raise TooBig
                if found.seen % 1000 == 0:
                    check()
            if found.seen == 0:
                sheet.header, sheet.samples, sheet.width, sheet.rows = [], [], 0, 0
                return
            found.check_header()
            sheet.rows = found.seen - found.at - 1
        finally:
            if found.at is not None:
                shown = range(found.first, min(found.last + 1, found.first + max_columns))
                wanted = {int(r[i][1]) for r in (found.header, *found.rows) for i in shown if i in r and r[i][0] == "s"}
                strings = _shared(zf, wanted, lambda: None)

                def text(row: dict, i: int) -> str:
                    kind, value = row.get(i, ("text", ""))
                    return DATE if kind == DATE and row is not found.header else (strings.get(int(value), "") if kind == "s" else value).strip()

                sheet.header = [text(found.header, i) for i in shown]
                sheet.samples = [[v for r in found.rows if (v := text(r, i))] for i in shown]
                sheet.width = found.last - found.first + 1


@dataclass(frozen=True)
class Table:
    sheets: list[str]        # 보이는 데이터 시트 이름
    dropped: int             # 제목 줄 위에서 버린 줄 수(빈 줄은 세지 않는다)
    header: list[str]
    rows: list[list[str]]


def read_table(path: str, sheet: int = 0) -> Table:
    """시트 하나를 CSV 와 같은 표로(통째로 메모리에 올린다). 화면이 만드는 표와 글자까지 같아야 한다."""
    with zipfile.ZipFile(path) as zf:
        sheets, date1904 = _data_sheets(zf)
        found = _Finder(None)
        for row in _table_rows(zf, sheets[sheet][1], date1904, lambda: None):
            found.add(row)
            if found.seen > MAX_SHEET_ROWS + 1:
                raise TooBig
        found.check_header()
        strings = _shared(zf, {int(v) for r in (found.header, *found.rows) for kind, v in r.values() if kind == "s"}, lambda: None)
        columns = range(found.first, found.last + 1)

        def line(row: dict) -> list[str]:
            return [strings.get(int(row[i][1]), "") if i in row and row[i][0] == "s" else row[i][1] if i in row else "" for i in columns]

        return Table([name for name, _ in sheets], found.at, [h.strip() for h in line(found.header)], [line(r) for r in found.rows])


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
            out.append(_sheet_path(target))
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
            for row in _rows(zf, path, max_xml_bytes):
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
