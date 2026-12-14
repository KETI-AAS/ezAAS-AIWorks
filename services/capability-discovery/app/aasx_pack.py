# 서버2 거울의 AAS environment(dict) → AASX 바이트. 순수 함수 — 네트워크 · DB · 파일을 모른다(우리 모듈 중 errors 만 가져온다).
# 첨부(attachments: 패키지 안 경로 → 바이트)가 있으면 그 경로에 넣고 aas-suppl 관계 · 내용 형식을 단다(카드 0155). 없으면 첨부 없는 포장과 바이트까지 같다.
# 읽힘 검사(aas_core3 jsonization)만 한다. 메타모델 제약 검사(verification)는 하지 않고, 받은 dict 를 고치지도 않는다.
# 같은 environment 면 같은 바이트: 항목 순서 · 시각 · 만든 체제 · 속성 고정, 압축 없음, 본문 키 정렬.
import io
import json
import logging
import posixpath
import zipfile
from collections.abc import Mapping
from typing import Any
from urllib.parse import quote
from xml.sax.saxutils import quoteattr

import aas_core3.jsonization as j30
import aas_core3_1.jsonization as j31

from .errors import RegistrationError

log = logging.getLogger("capability-discovery")

_REL = "http://admin-shell.io/aasx/relationships/"
_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
_CT_NS = "http://schemas.openxmlformats.org/package/2006/content-types"
_CONTENT_TYPES = (
    '<?xml version="1.0" encoding="UTF-8"?>'
    f'<Types xmlns="{_CT_NS}">'
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    '<Default Extension="json" ContentType="application/json"/>'
    '<Override PartName="/aasx/aasx-origin" ContentType="text/plain"/>'
    "</Types>"
)
_DATE_TIME = (1980, 1, 1, 0, 0, 0)
_CREATE_SYSTEM = 0  # ZipInfo 기본값은 윈도 0 · 리눅스 3 이라 명시하지 않으면 PC 와 러너의 바이트가 달라진다
_EXTERNAL_ATTR = 0o600 << 16  # 일반 파일 · 소유자 읽기 쓰기


def _rels(rel_type: str, target: str) -> str:
    return _rels_many([(rel_type, target)])


def _rels_many(items: list[tuple[str, str]]) -> str:
    body = "".join(f'<Relationship Id="r{i}" Type="{_REL}{t}" Target={quoteattr(target)}/>' for i, (t, target) in enumerate(items, start=1))
    return f'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="{_REL_NS}">{body}</Relationships>'


# 알려진 확장자의 내용 형식. 모르면 application/octet-stream — 꼴(csv · xlsx · py · png …)은 가리지 않는다.
_TYPES = {
    "csv": "text/csv", "txt": "text/plain", "xml": "application/xml", "pdf": "application/pdf", "png": "image/png",
    "jpg": "image/jpeg", "jpeg": "image/jpeg", "gif": "image/gif", "svg": "image/svg+xml", "py": "text/x-python",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "zip": "application/zip",
}
_RESERVED_EXT = {"rels", "json"}  # 기본 Default 가 이미 있다(json) · 관계 파일(rels)은 첨부가 아니다


def _content_types(paths: list[str]) -> str:
    if not paths:
        return _CONTENT_TYPES
    exts: dict[str, str] = {}
    overrides: list[str] = []
    for p in paths:
        ext = posixpath.splitext(p)[1].lstrip(".").lower()
        if not ext:
            overrides.append(p)
        elif ext not in _RESERVED_EXT:
            exts[ext] = _TYPES.get(ext, "application/octet-stream")
    extra = "".join(f"<Default Extension={quoteattr(e)} ContentType={quoteattr(t)}/>" for e, t in sorted(exts.items()))
    extra += "".join(f"<Override PartName={quoteattr('/' + quote(p, safe='/'))} ContentType=\"application/octet-stream\"/>" for p in overrides)
    return _CONTENT_TYPES.replace('<Override PartName="/aasx/aasx-origin"', extra + '<Override PartName="/aasx/aasx-origin"')


def _as_list(value: Any) -> list:
    if isinstance(value, list):
        return value
    return [value] if isinstance(value, dict) else []


def bind_environment(shells: Any, submodels: Any, concepts: Any) -> dict:
    """거울의 세 JSON 칸을 environment 로 묶는다. 목록이면 그대로, 객체 하나면 [객체], 그 밖(None · 글자 · 숫자)은 빈 목록."""
    return {
        "assetAdministrationShells": _as_list(shells),
        "submodels": _as_list(submodels),
        "conceptDescriptions": _as_list(concepts),
    }


def check_readable(environment: dict) -> None:
    """3.1 로 읽히면 통과, 아니면 3.0, 둘 다 안 되면 거절. 오류 글 · 로그에 입력 값을 넣지 않는다(예외 형 이름만)."""
    for ver, mod in (("3.1", j31), ("3.0", j30)):
        try:
            mod.environment_from_jsonable(environment)
            return
        except Exception as exc:
            log.info("거울 자료가 AAS %s 로 읽히지 않음: %s", ver, type(exc).__name__)
    raise RegistrationError(
        422, "registration.mirror_aas_invalid", "서버2 에 동기화된 Hub 자료가 AAS 꼴로 읽히지 않는다"
    )


def _entries(environment: dict, attachments: Mapping[str, bytes]) -> list[tuple[str, bytes]]:
    body = json.dumps(environment, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    paths = sorted(attachments)
    entries = [
        ("[Content_Types].xml", _content_types(paths).encode("utf-8")),
        ("_rels/.rels", _rels("aasx-origin", "/aasx/aasx-origin").encode("utf-8")),
        ("aasx/aasx-origin", b"Intentionally empty."),
        ("aasx/_rels/aasx-origin.rels", _rels("aas-spec", "/aasx/data.json").encode("utf-8")),
    ]
    if paths:  # 명세 부분(data.json)의 관계 — 첨부마다 aas-suppl 하나
        suppl = _rels_many([("aas-suppl", "/" + quote(p, safe="/")) for p in paths])
        entries.append(("aasx/_rels/data.json.rels", suppl.encode("utf-8")))
    entries.append(("aasx/data.json", body))
    entries.extend((p, attachments[p]) for p in paths)
    return entries


def _check_attachments(attachments: Mapping[str, bytes]) -> None:
    for p in attachments:
        low = p.lower()
        if (not p or p.startswith("/") or ".." in p.split("/") or low == "[content_types].xml" or low.startswith("_rels/")
                or "/_rels/" in low or low.endswith(".rels") or low in ("aasx/data.json", "aasx/aasx-origin")):
            raise ValueError("첨부 경로가 포장 부분과 겹치거나 올바르지 않다")  # 경로 값은 글에 넣지 않는다


def pack(environment: dict, attachments: Mapping[str, bytes] | None = None) -> bytes:
    """environment 를 읽힘 검사한 뒤 AASX(zip) 바이트로 묶는다. attachments(경로 → 바이트)는 그 경로에 넣고 aas-suppl 로 단다. 같은 입력이면 같은 바이트."""
    attachments = attachments or {}
    _check_attachments(attachments)
    check_readable(environment)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as zf:
        for name, data in _entries(environment, attachments):
            info = zipfile.ZipInfo(name, date_time=_DATE_TIME)
            info.compress_type = zipfile.ZIP_STORED
            info.create_system = _CREATE_SYSTEM
            info.external_attr = _EXTERNAL_ATTR
            zf.writestr(info, data)
    return buf.getvalue()
