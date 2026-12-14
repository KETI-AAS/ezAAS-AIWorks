# 올린 데이터셋 파일 안의 사실 읽기(0234): csv · tsv · xlsx(첫 시트) · parquet 은 행 · 열 · 열 이름 · 열 꼴, zip 은 파일 수 · 확장자별 수 · 라벨 파일.
# 순수 읽기 — 저장소 · DB · HTTP 를 모른다. 파일은 흘려 읽고(메모리에 다 올리지 않는다) 시간 상한을 넘으면 「timeout」 으로 남긴다.
# 값을 지어내지 않는다: 다 세지 못한 수는 None 이다. 로그에 파일 이름 · 열 이름을 싣지 않는다.
import codecs
import csv
import io
import logging
import math
import os
import time
import zipfile
from collections import Counter
from collections.abc import Callable
from typing import Any

from .dataset_summary_xlsx import DATE, Sheet, TooBig, read_first_sheet

log = logging.getLogger("capability-discovery")

READER = 4                   # 읽는 코드의 판. 읽는 꼴이 늘면 올린다 — 옛 요약은 다시 읽는다
DEFAULT_SECONDS = 30.0
MAX_COLUMNS = 200            # 이름 · 꼴을 싣는 열 수(열 수 자체는 다 센다)
MAX_NAME = 200               # 열 이름 하나의 글자 상한
TYPE_ROWS = 1000             # 열 꼴을 추정하는 앞 줄 수
MAX_EXTENSIONS = 20          # 확장자별 수에 싣는 가짓수(나머지는 other 에 합친다)
MAX_DIRECTORY_BYTES = 32 << 20  # zip 목차가 이보다 크면 읽지 않는다(항목 수십만 개 — 메모리)
MAX_LABELS = 50              # 값 가짓수가 이보다 많은 열은 값 세기를 그만둔다
MAX_COUNTED_CELLS = 5_000_000  # 값을 세는 칸 수 상한(넘으면 값 세기를 남기지 않는다 · 줄 수는 끝까지 센다)
_CHUNK = 1 << 20
_FIELD_LIMIT = 1 << 20       # csv 한 칸의 글자 상한
_LABEL_WORDS = ("label", "labels", "annotation", "annotations", "classes")
_BOOL = ("true", "false")


class _TooSlow(Exception):
    pass


def _base(fmt: str, size: int, status: str) -> dict[str, Any]:
    """status: read(읽음) · unsupported(읽지 못하는 꼴) · failed(읽다 실패) · timeout(시간 넘음) · too_large(한도 넘음)."""
    return {"format": fmt, "size_bytes": size, "status": status, "rows": None, "columns": None,
            "column_names": None, "column_types": None, "files": None}


def _deadline(seconds: float, clock: Callable[[], float]) -> Callable[[], None]:
    end = clock() + seconds

    def check() -> None:
        if clock() > end:
            raise _TooSlow

    return check


def summarize(path: str, fmt: str, size: int, *, seconds: float = DEFAULT_SECONDS,
              clock: Callable[[], float] = time.monotonic) -> dict[str, Any]:
    """파일 요약 하나. 어떤 파일이 와도 예외를 올리지 않는다 — 읽지 못하면 status 로 말한다(올리기를 막지 않게)."""
    reader = _READERS.get(fmt)
    if reader is None:
        return _base(fmt, size, "unsupported")
    out = _base(fmt, size, "read")
    try:
        reader(path, out, _deadline(seconds, clock))
    except _TooSlow:
        out["status"], out["rows"] = "timeout", None  # 앞에서 읽은 열 이름은 사실이라 둔다. 덜 센 줄 수는 버린다
    except TooBig:
        out["status"], out["rows"] = "too_large", None
    except Exception as e:  # 깨진 파일의 오류 종류는 읽는 쪽마다 다르다. 형 이름만 남긴다
        log.warning("데이터셋 파일 읽기 실패(%s): %s", fmt, type(e).__name__)
        return _base(fmt, size, "failed")
    return out


# ── csv · tsv ────────────────────────────────────────────────────────────────

def _encoding(head: bytes) -> str | None:
    """앞부분으로 고른 글 인코딩. 글이 아닌 바이트(NUL)면 None. 한글 CSV 는 utf-8 이 아니면 cp949 다."""
    if head.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE)):
        return "utf-16"
    if b"\x00" in head:
        return None
    try:
        codecs.getincrementaldecoder("utf-8")().decode(head, final=False)  # 끝에서 잘린 글자는 오류가 아니다
        return "utf-8-sig"
    except UnicodeDecodeError:
        return "cp949"


def _kind(values: list[str]) -> str:
    """빈 칸을 뺀 값들의 꼴 추정: integer · number · boolean · datetime(xlsx 날짜 칸) · text · empty."""
    if not values:
        return "empty"
    if all(v == DATE for v in values):
        return "datetime"
    if all(v.lower() in _BOOL for v in values):
        return "boolean"
    for name, parse in (("integer", int), ("number", float)):
        try:
            for v in values:
                if "_" in v:  # 파이썬만 1_000 을 수로 본다
                    raise ValueError
                parse(v)
            return name
        except ValueError:
            continue
    return "text"


def _read_table(path: str, out: dict, check: Callable[[], None], delimiter: str) -> None:
    with open(path, "rb") as f:
        encoding = _encoding(f.read(64 * 1024))
    if encoding is None:
        out["status"] = "unsupported"
        return
    csv.field_size_limit(_FIELD_LIMIT)
    with open(path, encoding=encoding, errors="replace", newline="") as f:
        rows = (r for r in csv.reader(f, delimiter=delimiter) if r)  # 빈 줄은 세지 않는다
        header = next(rows, None)  # 첫 줄을 열 이름으로 읽는다
        if header is None:
            out["rows"] = out["columns"] = 0
            out["column_names"], out["column_types"] = [], []
            return
        shown = header[:MAX_COLUMNS]
        out["columns"] = len(header)
        out["column_names"] = [name.strip()[:MAX_NAME] for name in shown]
        samples: list[list[str]] = [[] for _ in shown]
        tallies: dict[int, dict[str, int]] = {i: {} for i in range(len(shown))}  # 열마다 값 → 몇 줄(라벨 분포용)
        ranges: dict[int, tuple[float, float] | None] = dict.fromkeys(range(len(shown)))  # 열마다 최소 · 최대(0251)
        count = counted = 0
        for row in rows:
            count += 1
            if ranges and count * len(shown) > MAX_COUNTED_CELLS:
                ranges = {}  # 일부만 본 범위는 사실이 아니라 남기지 않는다
            _widen(ranges, row)
            if tallies:
                counted += len(tallies)
                if counted > MAX_COUNTED_CELLS:
                    tallies = {}
                else:
                    _tally(tallies, row)
            if count <= TYPE_ROWS:
                for values, cell in zip(samples, row):
                    if cell.strip():
                        values.append(cell.strip())
                if count == TYPE_ROWS:
                    out["column_types"] = [_kind(v) for v in samples]
            if count % 1000 == 0:
                check()
        out["rows"] = count
        out["column_types"] = [_kind(v) for v in samples] if count < TYPE_ROWS else out["column_types"]
        if found := {out["column_names"][i]: seen for i, seen in tallies.items() if seen}:
            out["value_counts"] = found
        if spans := {out["column_names"][i]: list(span) for i, span in ranges.items() if span}:
            out["column_ranges"] = spans


def _widen(ranges: dict[int, tuple[float, float] | None], row: list[str]) -> None:
    """수만 있는 열의 최소 · 최대를 넓힌다. 수가 아닌 값(글 · nan · inf)이 한 번이라도 나온 열은 뺀다. 빈 칸은 건너뛴다."""
    for i in list(ranges):
        cell = row[i].strip() if i < len(row) else ""
        if not cell:
            continue
        try:
            value = math.nan if "_" in cell else float(cell)
        except ValueError:
            value = math.nan
        if not math.isfinite(value):
            del ranges[i]
            continue
        low, high = ranges[i] or (value, value)
        ranges[i] = (min(low, value), max(high, value))


def _tally(tallies: dict[int, dict[str, int]], row: list[str]) -> None:
    for i in list(tallies):
        value = row[i].strip() if i < len(row) else ""
        if not value:
            continue
        seen = tallies[i]
        if value in seen:
            seen[value] += 1
        elif len(seen) < MAX_LABELS and len(value) <= MAX_NAME:
            seen[value] = 1
        else:
            del tallies[i]  # 값이 너무 여러 가지인 열(번호 · 실수)은 라벨이 아니다


def keep_target_labels(summary: dict | None, target: str | None, problem: str | None) -> dict | None:
    """DB 에 남길 요약: 열마다의 값 세기(value_counts)는 버리고 타깃 열의 것만 labels 로 남긴다. 회귀면 남기지 않는다."""
    if summary is None:
        return None
    out = {k: v for k, v in summary.items() if k != "value_counts"}
    counts = (summary.get("value_counts") or {}).get((target or "").strip()) if problem != "regression" else None
    if counts:
        out["labels"] = {"column": target.strip(), "counts": counts}
    return out


# ── zip · xlsx 공통 ──────────────────────────────────────────────────────────

def _directory_bytes(path: str) -> int | None:
    """zip 끝 기록이 말하는 목차 크기. 끝 기록이 없으면 None, zip64 로 넘어가 있으면 상한 넘음으로 본다.
    ZipFile 은 여는 순간 목차를 통째로 메모리에 올리므로 그 전에 본다."""
    with open(path, "rb") as f:
        f.seek(0, io.SEEK_END)
        f.seek(max(0, f.tell() - (22 + 65535)))
        tail = f.read()
    at = tail.rfind(b"PK\x05\x06")
    if at < 0 or at + 22 > len(tail):
        return None
    found = int.from_bytes(tail[at + 12:at + 16], "little")
    return MAX_DIRECTORY_BYTES + 1 if found == 0xFFFFFFFF else found


def _extension(name: str) -> str:
    ext = os.path.splitext(name)[1].lower().lstrip(".")
    return ext if ext and len(ext) <= 16 else "(없음)"


def _is_label_file(name: str) -> bool:
    """이름이 label · annotation · classes 인 파일이거나 그런 이름의 폴더 아래 파일."""
    parts = name.lower().split("/")
    stems = [os.path.splitext(parts[-1])[0], *parts[:-1]]
    return any(s in _LABEL_WORDS for s in stems)


def _read_zip(path: str, out: dict, check: Callable[[], None]) -> None:
    size = _directory_bytes(path)
    if size is not None and size > MAX_DIRECTORY_BYTES:
        out["status"] = "too_large"
        return
    counts: Counter[str] = Counter()
    labeled = False
    with zipfile.ZipFile(path) as zf:  # 목차만 읽는다. 아무것도 풀지 않는다
        for i, info in enumerate(zf.infolist()):
            if i % 1000 == 0:
                check()
            if info.is_dir() or info.filename.startswith("__MACOSX/"):
                continue
            counts[_extension(info.filename)] += 1
            labeled = labeled or _is_label_file(info.filename)
    total = sum(counts.values())
    top = dict(counts.most_common(MAX_EXTENSIONS))
    rest = total - sum(top.values())
    out["files"] = {"count": total, "by_extension": top, "other": rest, "has_label_file": labeled}


# ── xlsx · parquet ───────────────────────────────────────────────────────────

def _read_xlsx(path: str, out: dict, check: Callable[[], None]) -> None:
    size = _directory_bytes(path)
    if size is not None and size > MAX_DIRECTORY_BYTES:
        out["status"] = "too_large"
        return
    sheet = Sheet()
    try:
        read_first_sheet(path, sheet, check, max_columns=MAX_COLUMNS, sample_rows=TYPE_ROWS)
    finally:  # 줄을 세다가 멈춰도 이미 읽은 열은 남긴다
        if sheet.header is not None:
            out["columns"], out["rows"] = sheet.width, sheet.rows
            out["column_names"] = [name[:MAX_NAME] for name in sheet.header]
            out["column_types"] = [_kind(v) for v in sheet.samples or []]


def _arrow_kind(t: Any) -> str:
    from pyarrow import types

    if types.is_dictionary(t):
        t = t.value_type
    for kind, tests in (("boolean", (types.is_boolean,)), ("integer", (types.is_integer,)),
                        ("number", (types.is_floating, types.is_decimal)), ("datetime", (types.is_temporal,)),
                        ("text", (types.is_string, types.is_large_string)), ("empty", (types.is_null,))):
        if any(test(t) for test in tests):
            return kind
    return "other"


def _read_parquet(path: str, out: dict, check: Callable[[], None]) -> None:
    import pyarrow.parquet as pq  # 무거워서 parquet 이 올 때만 읽어 들인다

    with pq.ParquetFile(path) as f:  # 바닥글(스키마 · 줄 수)만 읽는다
        schema = f.schema_arrow
        out["rows"], out["columns"] = f.metadata.num_rows, len(schema.names)
        out["column_names"] = [name[:MAX_NAME] for name in schema.names[:MAX_COLUMNS]]
        out["column_types"] = [_arrow_kind(t) for t in schema.types[:MAX_COLUMNS]]


_READERS: dict[str, Callable[[str, dict, Callable[[], None]], None]] = {
    "csv": lambda path, out, check: _read_table(path, out, check, ","),
    "tsv": lambda path, out, check: _read_table(path, out, check, "\t"),
    "zip": _read_zip,
    "xlsx": _read_xlsx,
    "parquet": _read_parquet,
}
