# AASX → AAS JSON. 순수 함수: 파일 경로를 받아 dict 를 돌려준다. 네트워크 · DB 를 모른다.
# 생각(OPC 관계 따라 명세 부분 찾기, aas-core 에 넣기 전 XML 속성 벗기기)은
# services/capability-discovery/app/services/aasxtojson.py
# (커밋 78a04d4, origin 가지 feat/aasx-to-json-converter 7403e6e 로 들어옴)에서 가져왔다.
# 달라진 것: 첨부 파일은 File 값이 가리키는 하나만 메모리로 읽는다(read_supplementary) · File 값을 비우지 않는다(AAS 는 절대 고치지 않는다) ·
# 정리본을 디스크에 남기지 않는다 · 명세 부분이 JSON 이어도 받는다.
import json
import logging
import posixpath
import re
from typing import Any
from urllib.parse import unquote, urlsplit
from zipfile import BadZipFile, ZipFile

import aas_core3.jsonization as j30
import aas_core3.xmlization as x30
import aas_core3_1.jsonization as j31
import aas_core3_1.xmlization as x31
from defusedxml import ElementTree as DET

from .errors import RegistrationError

log = logging.getLogger("model-registry")

NS_30 = "https://admin-shell.io/aas/3/0"
NS_31 = "https://admin-shell.io/aas/3/1"
REL_PREFIXES = (
    "http://admin-shell.io/aasx/relationships/",
    "http://www.admin-shell.io/aasx/relationships/",
)
LIST_NAMES = ("assetAdministrationShells", "submodels", "conceptDescriptions")


def _bad(detail: str) -> RegistrationError:
    return RegistrationError(422, "registration.aasx_invalid", f"AASX 를 읽을 수 없습니다: {detail}")


def _check_zip(zf: ZipFile, max_entries: int, max_bytes: int) -> None:
    infos = zf.infolist()
    if len(infos) > max_entries:
        raise _bad("항목 수가 너무 많습니다")
    if sum(i.file_size for i in infos) > max_bytes:
        raise _bad("압축을 풀면 너무 큽니다")
    for i in infos:
        name = i.filename.replace("\\", "/")
        if name.startswith("/") or ".." in name.split("/"):
            raise _bad("허용되지 않는 항목 이름이 있습니다")


def _read(zf: ZipFile, name: str) -> bytes:
    try:
        return zf.read(name)
    except (KeyError, BadZipFile, RuntimeError, OSError):
        raise _bad(f"부분을 읽지 못했습니다({name})") from None


def _rels_name(part: str) -> str:
    d, n = posixpath.split(part)
    return posixpath.join(d, "_rels", n + ".rels")


def _resolve(source_dir: str, target: str) -> str | None:
    u = urlsplit(target.strip())
    if u.scheme or u.netloc:
        return None
    path = unquote(u.path).replace("\\", "/")
    if not path:
        return None
    if path.startswith("/"):
        return posixpath.normpath(path).lstrip("/")
    return posixpath.normpath(posixpath.join(source_dir, path))


def _targets(zf: ZipFile, rels_name: str, suffix: str, source_dir: str, names: set[str]) -> list[str]:
    """관계 파일에서 종류(suffix)가 맞고 zip 안에 있는 대상 부분 이름들."""
    if rels_name not in names:
        return []
    try:
        root = DET.fromstring(_read(zf, rels_name))
    except RegistrationError:
        raise
    except Exception as exc:  # 파서 오류 글은 버린다
        log.warning("rels parse failed: %s", type(exc).__name__)
        raise _bad(f"관계 파일을 해석하지 못했습니다({rels_name})") from None
    found: list[str] = []
    wanted = {p + suffix for p in REL_PREFIXES}
    for el in root.iter():
        if not el.tag.endswith("Relationship") or el.get("Type") not in wanted:
            continue
        part = _resolve(source_dir, el.get("Target", ""))
        if part and part in names:  # External 이어도 부분이 zip 안에 있으면 받는다
            found.append(part)
    return found


def _find_spec_parts(zf: ZipFile) -> list[str]:
    names = {i.filename for i in zf.infolist()}
    specs: list[str] = []
    for origin in _targets(zf, "_rels/.rels", "aasx-origin", "", names):
        odir = posixpath.dirname(origin)
        for spec in _targets(zf, _rels_name(origin), "aas-spec", odir, names):
            specs.append(spec)
            sdir = posixpath.dirname(spec)
            specs.extend(_targets(zf, _rels_name(spec), "aas-spec-split", sdir, names))
    return list(dict.fromkeys(specs))


def _xml_to_env(data: bytes, part: str) -> tuple[str, dict[str, Any]]:
    try:
        root = DET.fromstring(data)
        ns = root.tag[1:].split("}", 1)[0] if root.tag.startswith("{") else ""
        for el in root.iter():
            el.attrib.clear()
        text = DET.tostring(root, encoding="unicode")
        if ns == NS_31:
            return "3.1", j31.to_jsonable(x31.environment_from_str(text))
        if ns == NS_30:
            return "3.0", j30.to_jsonable(x30.environment_from_str(text))
    except Exception as exc:
        log.warning("xml spec failed: %s", type(exc).__name__)
        raise _bad(f"XML 명세를 해석하지 못했습니다({part})") from None
    raise _bad(f"지원하지 않는 AAS 이름공간입니다({part})")


def _json_to_env(data: bytes, part: str) -> tuple[str, dict[str, Any]]:
    try:
        raw = json.loads(data)
    except ValueError:
        raise _bad(f"JSON 명세를 해석하지 못했습니다({part})") from None
    for ver, mod in (("3.1", j31), ("3.0", j30)):
        try:
            return ver, mod.to_jsonable(mod.environment_from_jsonable(raw))
        except Exception as exc:
            log.info("json spec is not %s: %s", ver, type(exc).__name__)
    raise _bad(f"JSON 명세가 AAS 3.0/3.1 이 아닙니다({part})")


def _parse_part(zf: ZipFile, part: str) -> tuple[str, dict[str, Any]]:
    data = _read(zf, part)
    low = part.lower()
    if low.endswith(".json"):
        return _json_to_env(data, part)
    if low.endswith(".xml"):
        return _xml_to_env(data, part)
    raise _bad(f"명세 부분 형식을 알 수 없습니다({part})")


def _merge(envs: list[dict[str, Any]]) -> dict[str, Any]:
    merged: dict[str, Any] = {k: [] for k in LIST_NAMES}
    for env in envs:
        for k in LIST_NAMES:
            merged[k].extend(env.get(k, []))
    return merged


def read_environment(
    aasx_path: str, *, max_entries: int = 10_000, max_uncompressed_bytes: int = 500_000_000
) -> dict:
    """AASX 의 명세 부분을 모아 {aas_version, environment, shell_id} 로 돌려준다."""
    try:
        zf = ZipFile(aasx_path)
    except (BadZipFile, OSError):
        raise _bad("zip 패키지가 아닙니다") from None
    with zf:
        _check_zip(zf, max_entries, max_uncompressed_bytes)
        parts = _find_spec_parts(zf)
        if not parts:
            raise _bad("AAS 명세 부분을 찾지 못했습니다")
        parsed = [_parse_part(zf, p) for p in parts]
    versions = {v for v, _ in parsed}
    if len(versions) != 1:
        raise _bad("명세 부분들의 AAS 버전이 서로 다릅니다")
    env = _merge([e for _, e in parsed])
    n = len(env["assetAdministrationShells"])
    if n != 1:
        raise RegistrationError(422, "registration.aas_shell_count", f"AAS 셸이 정확히 하나여야 합니다(현재 {n}개)")
    shell = env["assetAdministrationShells"][0]
    return {
        "aas_version": versions.pop(),
        "environment": env,
        "shell_id": shell["id"],
        "version_label": _version_label(shell),
    }


def _version_label(shell: dict) -> str:
    """aas_instance.version_label: 셸 administration 의 version(.revision). 없으면 표의 기본값 1.0."""
    admin = shell.get("administration") or {}
    version, revision = admin.get("version"), admin.get("revision")
    if not version:
        return "1.0"
    return f"{version}.{revision}" if revision else version


def read_supplementary(
    aasx_path: str, file_value: str, *, max_bytes: int = 5_000_000
) -> tuple[bytes | None, str | None]:
    """File 값이 가리키는 패키지 안 파일의 (바이트, 알림 낱말). 못 읽으면 (None, 낱말). 던지지 않는다."""
    raw = (file_value or "").strip()
    if re.match(r"^file:", raw, re.I):
        raw = re.sub(r"^file:/*", "/", raw, flags=re.I)
    elif re.match(r"^[A-Za-z][A-Za-z0-9+.-]*://", raw):
        return None, "annotation_external"  # 네트워크를 쓰지 않는다
    path = unquote(raw).replace("\\", "/").lstrip("/")
    if not path or re.match(r"^[A-Za-z]:", path) or ".." in path.split("/"):
        return None, "annotation_path_invalid"
    wanted = posixpath.normpath(path)
    try:
        with ZipFile(aasx_path) as zf:
            infos = {i.filename.lstrip("/"): i for i in zf.infolist() if not i.is_dir()}
            info = infos.get(wanted)
            if info is None:
                loose = [i for n, i in infos.items() if n.lower() == wanted.lower()]
                info = loose[0] if len(loose) == 1 else None
            if info is None:
                return None, "annotation_file_missing"
            if info.file_size > max_bytes:
                return None, "annotation_too_large"
            with zf.open(info) as f:
                data = f.read(max_bytes + 1)  # 머리글이 거짓이어도 상한 밖은 읽지 않는다
            if len(data) > max_bytes:
                return None, "annotation_too_large"
            return data, None
    except (BadZipFile, OSError, RuntimeError, NotImplementedError):
        return None, "annotation_unreadable"
