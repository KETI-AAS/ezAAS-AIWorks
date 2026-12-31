# 고른 Instance 의 AASX 에 든 데이터셋 파일 찾기(카드 0360). 데이터셋 서브모델의 File 요소 AnnotationFile 을 본다.
# 그 자리는 원래 열 설명표(column_name · role · data_type)의 자리다 — 내용을 보고 설명표면 데이터셋으로 내주지 않는다. 설명표는 등록 때 따로 읽는다(annotation.py).
# 파일 내용은 서버2 DB 에 없고 Hub 의 AASX 에만 있다: 설정이 hub 일 때만 받는다(운영). mirror 면 Hub 에 닿지 않고 까닭만 말한다.
import csv
import dataclasses
import io
import posixpath
import tempfile

from . import annotation, aasx
from .aasx_pack import bind_environment
from .dataset import DATASET_ID_SHORTS, DATASET_SEMANTIC_IDS
from .dataset_summary_xlsx import TooBig, read_sheet_rows
from .errors import RegistrationError
from .nameplate import find_submodel
from .register import Deps, _hub_attachments, _mirror_columns

FILE_ID_SHORT = "annotationfile"
TABLE_EXT = (".csv", ".xlsx")
MARK = "column_name"  # 설명표의 머리에만 있는 칸. 필수 칸이 덜 채워진 설명표도 데이터로 내주지 않으려고 이것 하나로 가른다

NONE, NOT_CONNECTED, NO_TABLE, CHOOSE, FILE = "none", "not_connected", "no_table", "choose", "file"
NOT_UTF8, NOT_EXTRACTED = "not_utf8", "not_extracted"  # 표 같지만 UTF-8 이 아님 · Hub 의 AASX 안에서 짝을 찾지 못함


@dataclasses.dataclass(frozen=True)
class Found:
    state: str
    names: tuple[str, ...] = ()
    name: str | None = None
    data: bytes | None = None


def file_paths(environment: dict, semantic_ids: tuple[str, ...] = ()) -> list[str]:
    """데이터셋 서브모델 안(깊이 전부) AnnotationFile 이 가리키는 경로. 서브모델이 없거나 여럿이면 빈 목록."""
    try:
        sm = find_submodel(environment, semantic_ids=DATASET_SEMANTIC_IDS + tuple(semantic_ids), id_shorts=DATASET_ID_SHORTS,
                           missing_code="registration.dataset_missing", label="데이터셋")
    except RegistrationError:
        return []
    found, stack = [], [sm.get("submodelElements")]
    while stack:
        node = stack.pop()
        if isinstance(node, list):
            stack.extend(node)
        elif isinstance(node, dict):
            if node.get("modelType") == "File" and str(node.get("idShort") or "").lower() == FILE_ID_SHORT:
                found.append(node)
            stack.append(node.get("value"))
    return [p for p in aasx.attachment_paths({"files": found}) if p.lower().endswith(TABLE_EXT)]


def is_non_utf8_table(data: bytes) -> bool:
    """UTF-8 이 아닌 글(한글 윈도우의 CP949)로 읽으면 데이터 표인가. 까닭을 말하려고만 읽는다 — 이 글로 바꿔 내주지 않는다."""
    if data[:4] == b"PK\x03\x04" or annotation.sniff_format(data) is not None:
        return False
    try:
        return is_data_table(data.decode("cp949").encode())
    except UnicodeDecodeError:
        return False


def is_data_table(data: bytes) -> bool:
    """열이 둘 이상이고 머리 아래 줄이 있는 표이며 열 설명표가 아닌가. 이름이 아니라 내용으로 본다."""
    fmt = annotation.sniff_format(data)
    if fmt is None:
        return False
    if fmt == annotation.CSV:
        try:
            sheets = [[row for row, _ in zip(csv.reader(io.StringIO(data.decode("utf-8-sig"))), range(annotation.XLSX_HEADER_ROWS))]]
        except csv.Error:
            return False
    else:
        try:
            sheets = read_sheet_rows(io.BytesIO(data), max_rows=annotation.MAX_ROWS, max_xml_bytes=annotation.XLSX_MAX_XML_BYTES,
                                     max_columns=annotation.XLSX_MAX_COLUMNS)
        except TooBig:
            return True  # 설명표는 이만큼 크지 않다
        except Exception:  # 깨진 통합 문서
            return False
    heads = [[c.strip().lower() for c in row] for rows in sheets for row in rows[: annotation.XLSX_HEADER_ROWS]]
    if any(MARK in row for row in heads):
        return False
    return any(len([r for r in rows if sum(1 for c in r if c.strip()) >= 2]) >= 2 for rows in sheets)


def find(deps: Deps, key: str, *, source: str, name: str | None = None) -> Found:
    """데이터 표가 하나면 그 파일, 여럿이면 이름들(name 을 주면 그것). 목록 조건 밖 · 없는 키는 거울 읽기가 404 를 던진다."""
    cols = _mirror_columns(deps, key)
    paths = file_paths(bind_environment(cols[0], cols[1], cols[2]), deps.dataset_semantic_ids)
    if not paths:
        return Found(NONE)
    if source != "hub":
        return Found(NOT_CONNECTED)
    with tempfile.TemporaryDirectory() as tmp:
        files, missed = _hub_attachments(deps, key, tmp, paths)
    tables = {aasx._plain_base(posixpath.basename(p)): data for p, data in sorted(files.items()) if is_data_table(data)}
    if not tables:
        return Found(NOT_UTF8 if any(map(is_non_utf8_table, files.values())) else NOT_EXTRACTED if missed else NO_TABLE)
    names = tuple(tables)
    pick = name if name is not None else names[0] if len(names) == 1 else None
    if pick is None:
        return Found(CHOOSE, names)
    if pick not in tables:
        raise RegistrationError(404, "registration.dataset_file_not_found", "이 Instance 에 그 이름의 데이터 표가 없다")
    return Found(FILE, names, pick, tables[pick])
