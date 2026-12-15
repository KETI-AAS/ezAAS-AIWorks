# annotation 표(CSV · xlsx) → 타깃 행 하나 · 입력 열 행들. 순수 함수: 파일 · 네트워크를 모른다(바이트를 받는다).
# 스펙 v1 의 필수 열(column_name · role · data_type)과 role=Y 한 행만 본다. 문제는 던지지 않고 알림 낱말로 돌려준다.
# 꼴은 내용으로 가린다(0258): zip 안에 xl/workbook.xml 이 있으면 xlsx, 아니면 UTF-8 글이면 CSV. 이름 · AAS 의 형식 표시(contentType)는 믿지 않는다.
import csv
import dataclasses
import io
import re

from .dataset_summary_xlsx import TooBig, is_xlsx, read_sheet_rows

MAX_ROWS = 10_000
MAX_NAME_CHARS = 200  # 값 이름 하나의 글자 수 상한. 넘는 이름만 버린다.
REQUIRED = ("column_name", "role", "data_type")
XLSX, CSV = "xlsx", "csv"
XLSX_MAX_XML_BYTES = 50_000_000  # 풀린 시트 XML 하나의 상한(파일 자체는 aasx.read_supplementary 의 5 MB)
XLSX_MAX_COLUMNS = 64            # 주석 표는 열 몇 개다 — 앞 64 열만 본다
XLSX_HEADER_ROWS = 20            # 시트마다 앞 20 줄 안에서 필수 열이 다 있는 줄을 열 이름 줄로 본다
MIME = {XLSX: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", CSV: "text/csv; charset=utf-8"}


def _at(row: list[str], i: int | None) -> str | None:
    value = row[i].strip() if i is not None and i < len(row) else ""
    return value or None


def _cell(row: list[str], index: dict[str, int], name: str) -> str | None:
    return _at(row, index.get(name))


@dataclasses.dataclass(frozen=True)
class AnnotationRead:
    target: dict | None
    probabilities: list[dict]
    issue: str | None
    notes: tuple[str, ...]
    inputs: tuple[dict, ...] = ()  # role=X 행(열 이름 · 형 · 단위 · 설명) — 입력 칸 단위 · 뜻의 재료
    format: str | None = None      # 내용으로 가린 꼴(xlsx | csv). 못 가렸으면 None


def _split_items(text: str | None) -> list[tuple[str, str | None]]:
    """`값` 또는 `값=이름` 항목 목록. 항목마다 첫 `=` 에서 가르고 앞뒤 공백을 뗀다. 빈 값 항목은 버린다."""
    out: list[tuple[str, str | None]] = []
    for item in (text or "").split("|"):
        value, sep, name = item.partition("=")
        value, name = value.strip(), name.strip()
        if value:
            out.append((value, (name or None) if sep else None))
    return out


def _language_columns(index: dict[str, int]) -> list[tuple[str, int]]:
    """`categories@<언어>` 칸 → (소문자 언어, 칸 번호). 언어가 빈 칸은 없는 칸으로 본다."""
    found = []
    for header, i in index.items():
        if header.startswith("categories@") and header[len("categories@"):].strip():
            found.append((header[len("categories@"):].strip().lower(), i))
    return found


def sniff_format(data: bytes) -> str | None:
    """내용으로 가린 꼴: xlsx | csv | None(zip 인데 엑셀이 아니거나 UTF-8 글이 아님)."""
    if data[:4] == b"PK\x03\x04":
        return XLSX if is_xlsx(io.BytesIO(data)) else None
    try:
        data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return None
    return CSV


def _table(data: bytes, fmt: str | None) -> tuple[list[list[str]] | None, str | None]:
    """(머리 줄부터의 줄들, 알림 낱말). CSV 는 첫 줄이 머리, xlsx 는 시트 차례로 앞 줄들 안에서 필수 열이 다 있는 첫 줄이 머리."""
    if fmt == CSV:
        try:
            return list(csv.reader(io.StringIO(data.decode("utf-8-sig")))), None
        except csv.Error:
            return None, "annotation_unreadable"
    try:
        sheets = read_sheet_rows(io.BytesIO(data), max_rows=MAX_ROWS + XLSX_HEADER_ROWS,
                                 max_xml_bytes=XLSX_MAX_XML_BYTES, max_columns=XLSX_MAX_COLUMNS)
    except TooBig:
        return None, "annotation_too_large"
    except Exception:  # 깨진 통합 문서(XML · 관계 · 목차) — 까닭은 낱말 하나로
        return None, "annotation_unreadable"
    for rows in sheets:
        for at, row in enumerate(rows[:XLSX_HEADER_ROWS]):
            if all(c in {h.strip().lower() for h in row} for c in REQUIRED):
                return rows[at:], None
    return [], None


def _rows(data: bytes, file_name: str):
    """(머리 칸 번호, 본문 줄, 알림 낱말). 알림이 있으면 앞 둘은 None. file_name 은 꼴 가르기에 쓰지 않는다."""
    fmt = sniff_format(data)
    if fmt is None:
        return None, None, "annotation_unreadable" if data[:4] != b"PK\x03\x04" else "annotation_format_unsupported"
    rows, issue = _table(data, fmt)
    if issue:
        return None, None, issue
    if not rows:
        return None, None, "annotation_columns_missing"
    index: dict[str, int] = {}
    for i, h in enumerate(rows[0]):
        index.setdefault(h.strip().lower(), i)
    if any(c not in index for c in REQUIRED):
        return None, None, "annotation_columns_missing"
    body = [r for r in rows[1:] if any(c.strip() for c in r)]
    if len(body) > MAX_ROWS:
        return None, None, "annotation_too_large"
    named = [n for n in (_cell(r, index, "column_name") for r in body) if n]
    if len(set(named)) != len(named):
        return None, None, "annotation_duplicate_column"
    return index, body, None


def _inputs(body, index) -> tuple[dict, ...]:
    """role=X 행 → (열 이름 · 형 · 단위 · 설명). 열 이름이 빈 행은 뺀다. 단위 · 설명이 긴 글은 MAX_NAME_CHARS 에서 자른다."""
    def short(v: str | None) -> str | None:
        return v[:MAX_NAME_CHARS] if v else None

    return tuple(
        {"column_name": name, "data_type": (_cell(r, index, "data_type") or "").lower() or None,
         "unit": short(_cell(r, index, "unit")), "description": short(_cell(r, index, "description"))}
        for r in body
        if (_cell(r, index, "role") or "").upper() == "X" and (name := _cell(r, index, "column_name"))
    )


def _target_dict(r: list[str], index: dict[str, int]) -> dict:
    split = [v for v, _ in _split_items(_cell(r, index, "categories"))]
    return {
        "column_name": _cell(r, index, "column_name"),
        "data_type": (_cell(r, index, "data_type") or "").lower() or None,
        "unit": _cell(r, index, "unit"),
        "description": _cell(r, index, "description"),
        "categories": split or None,
    }


def _category_names(r, index, values: list[str], notes: list[str]) -> dict | None:
    items = _split_items(_cell(r, index, "categories"))
    langs = [(lang, _split_items(_at(r, i))) for lang, i in _language_columns(index)]
    # 같은 값이 두 번이면(`categories` 든 언어 칸이든) 이름 표 전체를 버린다 — 어느 이름이 맞는지 모른다
    if any(len(set(vs)) != len(vs) for vs in [values, *([v for v, _ in li] for _, li in langs)]):
        notes.append("annotation_category_duplicate")
        return None
    names: dict[str, dict[str, str]] = {v: {} for v in values}
    too_long = False

    def put(v: str, lang: str, name: str | None) -> None:
        nonlocal too_long
        if not name:
            return
        if len(name) > MAX_NAME_CHARS:
            too_long = True
            return
        names[v][lang] = name

    for v, name in items:
        put(v, "und", name)
    mismatch = False
    for lang, lang_items in langs:
        if not lang_items:
            continue  # 빈 칸은 그 언어 이름이 없는 것
        if {v for v, _ in lang_items} != set(values):
            mismatch = True
            continue
        for v, name in lang_items:
            put(v, lang, name)
    if mismatch:
        notes.append("annotation_category_names_mismatch")
    if too_long:
        notes.append("annotation_category_name_too_long")
    names = {v: n for v, n in names.items() if n}
    return names or None


def _probabilities(body, index, target: dict, notes: list[str]) -> list[dict]:
    out: list[dict] = []
    invalid = False
    values = target.get("categories") or []
    for r in body:
        if (_cell(r, index, "role") or "").upper() != "P":
            continue
        cats = _split_items(_cell(r, index, "categories"))
        name = _cell(r, index, "column_name")
        if len(cats) != 1 or cats[0][0] not in values or not name or name == target["column_name"]:
            invalid = True
            continue
        out.append({"column_name": name, "data_type": (_cell(r, index, "data_type") or "").lower() or None,
                    "of": cats[0][0]})
    if invalid:
        notes.append("annotation_probability_invalid")
    return out


def read_annotation(data: bytes, file_name: str) -> AnnotationRead:
    """타깃 행 + 값 이름 표 + 확률 행. 문제는 던지지 않고 알림 낱말로 돌려준다(사용자 글은 싣지 않는다)."""
    fmt = sniff_format(data)
    target, issue = read_target(data, file_name)
    if target is None:
        return AnnotationRead(None, [], issue, (), format=fmt)
    index, body, _ = _rows(data, file_name)
    r = next(r for r in body if (_cell(r, index, "role") or "").upper() == "Y")
    notes: list[str] = []
    target["category_names"] = _category_names(r, index, target["categories"] or [], notes)
    probs = _probabilities(body, index, target, notes)
    return AnnotationRead(target, probs, None, tuple(notes), _inputs(body, index), fmt)


def read_target(data: bytes, file_name: str) -> tuple[dict | None, str | None]:
    """(타깃 행, 알림 낱말). 스펙 v1 의 필수 열과 role=Y 한 행만 본다."""
    index, body, issue = _rows(data, file_name)
    if issue:
        return None, issue
    targets = [r for r in body if (_cell(r, index, "role") or "").upper() == "Y"]
    if len(targets) != 1:
        return None, "annotation_target_count"
    return _target_dict(targets[0], index), None


# AAS 의 클래스 이름(카드 0135 사람 결정 2026-11-24: 지어내지 않음). 첨부 annotation.csv 가 없거나 못 읽을 때만 쓴다.
# Labeled/Classification/Labels 의 항목마다 ClassName 이 「숫자:이름」 꼴이어야 그 숫자 값에 이름을 잇는다. 순서로 잇거나 추정하지 않는다.
_CLASS_PAIR = re.compile(r"\s*(-?\d+)\s*:\s*(\S(?:.*\S)?)\s*")
SOURCE_CSV, SOURCE_AAS, SOURCE_NONE = "annotation_csv", "aas_labels", "none"


def _get_ci(node: object, name: str) -> object:
    """같은 층에서 열쇠를 대소문자 없이 찾는다(엔진 output_match 와 같은 맞대기)."""
    if isinstance(node, dict):
        for key, value in node.items():
            if isinstance(key, str) and key.lower() == name:
                return value
    return None


def class_label_names(labeled: dict | None) -> dict | None:
    """{숫자: {"und": 이름}}. 빈 ClassName 은 건너뛴다. 꼴이 다른 항목 · 겹친 숫자 · 너무 긴 이름이 하나라도 있으면 None."""
    labels = _get_ci(_get_ci(labeled, "classification"), "labels")
    children = list(labels.values()) if isinstance(labels, dict) else labels if isinstance(labels, list) else []
    names: dict[str, dict[str, str]] = {}
    for child in children:
        text = _get_ci(child, "classname")
        if text is None or (isinstance(text, str) and not text.strip()):
            continue
        m = _CLASS_PAIR.fullmatch(text) if isinstance(text, str) else None
        if m is None or m.group(1) in names or len(m.group(2)) > MAX_NAME_CHARS:
            return None
        names[m.group(1)] = {"und": m.group(2)}
    return names or None


def with_label_names(note: dict | None, labeled: dict | None) -> tuple[dict | None, str]:
    """(annotation 알림 칸, 라벨 이름 출처). 첨부를 읽었으면 그대로(이름이 있으면 annotation_csv, 없으면 none),
    첨부가 없거나 못 읽었으면 AAS 의 「숫자:이름」 → target.category_names(엔진이 읽는 자리) · aas_labels, 그것도 없으면 none."""
    target = (note or {}).get("target")
    if isinstance(target, dict) and target.get("column_name") is not None:
        return note, SOURCE_CSV if target.get("category_names") else SOURCE_NONE
    names = class_label_names(labeled)
    if names is None:
        return note, SOURCE_NONE
    return {**(note or {}), "target": {"category_names": names}}, SOURCE_AAS
