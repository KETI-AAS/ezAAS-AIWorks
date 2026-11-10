# 기준 입력 읽기. 규칙은 엔진 prep/reference.py(2b0c7a2)와 같다. 순수 — 어댑터는 인자. FastAPI · boto3 · psycopg 를 모른다.
# 묶음 전체 해시는 범위 읽기라 다시 재지 않는다: 객체 키가 내용 해시이고 등록 서비스만 해시를 잰 뒤 넣으므로 믿는다.
# output.json 짝 맞추기는 하지 않는다(엔진 판정이 이미 본다). 저장소 오류(StoreUnavailable)는 잡지 않고 위로 올린다.
import json
import zlib
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, BinaryIO
from zipfile import BadZipFile, ZipFile

INPUT_FILE = "reference/input.json"
MAX_REFERENCE_BYTES = 65_536

READY = "ready"
MISSING = "missing"
UNREADABLE = "unreadable"

# 엔진 낱말
TOO_LARGE = "reference_too_large"
BAD_JSON = "reference_bad_json"
NOT_LIST = "reference_not_list"
NO_ROWS = "reference_no_rows"
# 우리 낱말
BUNDLE_UNREADABLE = "bundle_unreadable"
BUNDLE_NOT_STORED = "bundle_not_stored"
DUPLICATE = "reference_duplicate"

_ZIP_ERRORS = (BadZipFile, NotImplementedError, RuntimeError, zlib.error, EOFError)


@dataclass(frozen=True)
class ReferenceInput:
    state: str  # ready · missing · unreadable
    rows: list | None = None  # ready 일 때만
    reason: str | None = None  # unreadable 일 때만(고정 낱말)


def _unreadable(reason: str) -> ReferenceInput:
    return ReferenceInput(UNREADABLE, reason=reason)


def _reject_constant(_name: str) -> Any:
    raise ValueError("non-finite")


def _no_duplicates(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, value in pairs:
        if key in out:
            raise ValueError("duplicate key")
        out[key] = value
    return out


def _parse(raw: bytes) -> ReferenceInput:
    """바이트를 엔진과 같은 규칙으로 줄 목록으로 읽는다."""
    if len(raw) > MAX_REFERENCE_BYTES:
        return _unreadable(TOO_LARGE)
    try:
        value = json.loads(raw.decode("utf-8"), parse_constant=_reject_constant, object_pairs_hook=_no_duplicates)
    except (UnicodeDecodeError, ValueError, RecursionError):
        return _unreadable(BAD_JSON)
    if not isinstance(value, list):
        return _unreadable(NOT_LIST)
    if not value:
        return _unreadable(NO_ROWS)
    return ReferenceInput(READY, rows=value)


def read_from_zip(fileobj: BinaryIO) -> ReferenceInput:
    """zip 에서 reference/input.json 한 개를 읽어 거른다. 없으면 missing."""
    try:
        with ZipFile(fileobj) as zf:
            infos = [i for i in zf.infolist() if i.filename == INPUT_FILE]
            if not infos:
                return ReferenceInput(MISSING)
            if len(infos) > 1:
                return _unreadable(DUPLICATE)
            if infos[0].file_size > MAX_REFERENCE_BYTES:
                return _unreadable(TOO_LARGE)
            with zf.open(infos[0]) as fp:
                raw = fp.read(MAX_REFERENCE_BYTES + 1)  # 머리글이 거짓이어도 여기서 막는다
    except _ZIP_ERRORS:
        return _unreadable(BUNDLE_UNREADABLE)
    return _parse(raw)


def read_for_version(
    version_id: int,
    *,
    bundle_ref: Callable[[int], tuple[str, str] | None],
    open_object: Callable[[str], BinaryIO | None],
    bucket: str,
) -> ReferenceInput:
    """그 판의 묶음 객체를 범위 읽기로 열어 기준 입력을 읽는다. 묶음을 못 찾으면 bundle_not_stored."""
    ref = bundle_ref(version_id)
    if ref is None or ref[0] != bucket:
        return _unreadable(BUNDLE_NOT_STORED)
    fileobj = open_object(ref[1])
    if fileobj is None:
        return _unreadable(BUNDLE_NOT_STORED)
    with fileobj:
        return read_from_zip(fileobj)
