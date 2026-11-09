# annotation 표(CSV) → 타깃 행 하나. 순수 함수: 파일 · 네트워크를 모른다(바이트를 받는다).
# 스펙 v1 의 필수 열(column_name · role · data_type)과 role=Y 한 행만 본다. 문제는 던지지 않고 알림 낱말로 돌려준다.
import csv
import io

MAX_ROWS = 10_000
REQUIRED = ("column_name", "role", "data_type")


def _cell(row: list[str], index: dict[str, int], name: str) -> str | None:
    i = index.get(name)
    value = row[i].strip() if i is not None and i < len(row) else ""
    return value or None


def read_target(data: bytes, file_name: str) -> tuple[dict | None, str | None]:
    """(타깃 행, 알림 낱말). 스펙 v1 의 필수 열과 role=Y 한 행만 본다."""
    if not file_name.strip().lower().endswith(".csv"):
        return None, "annotation_format_unsupported"
    try:
        rows = list(csv.reader(io.StringIO(data.decode("utf-8-sig"))))
    except (UnicodeDecodeError, csv.Error):
        return None, "annotation_unreadable"
    if not rows:
        return None, "annotation_columns_missing"
    index: dict[str, int] = {}
    for i, h in enumerate(rows[0]):
        index.setdefault(h.strip().lower(), i)
    if any(c not in index for c in REQUIRED):
        return None, "annotation_columns_missing"
    body = [r for r in rows[1:] if any(c.strip() for c in r)]
    if len(body) > MAX_ROWS:
        return None, "annotation_too_large"
    named = [n for n in (_cell(r, index, "column_name") for r in body) if n]
    if len(set(named)) != len(named):
        return None, "annotation_duplicate_column"
    targets = [r for r in body if (_cell(r, index, "role") or "").upper() == "Y"]
    if len(targets) != 1:
        return None, "annotation_target_count"
    r = targets[0]
    categories = _cell(r, index, "categories")
    split = [c.strip() for c in categories.split("|") if c.strip()] if categories else []
    return (
        {
            "column_name": _cell(r, index, "column_name"),
            "data_type": (_cell(r, index, "data_type") or "").lower() or None,
            "unit": _cell(r, index, "unit"),
            "description": _cell(r, index, "description"),
            "categories": split or None,
        },
        None,
    )
