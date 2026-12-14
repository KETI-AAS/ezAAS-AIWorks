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

log = logging.getLogger("capability-discovery")

NS_30 = "https://admin-shell.io/aas/3/0"
NS_31 = "https://admin-shell.io/aas/3/1"
REL_PREFIXES = (
    "http://admin-shell.io/aasx/relationships/",
    "http://www.admin-shell.io/aasx/relationships/",
)
LIST_NAMES = ("assetAdministrationShells", "submodels", "conceptDescriptions")
# 명세 부분 · 관계 파일 하나를 풀었을 때의 상한. 합계 상한(500 MB)만으로는 1 MB 미만 업로드가 한 부분을 수백 MB 로 푼다.
# 근거: Hub AASX 32 개를 잼(2026-12-04, 집계만) — 가장 큰 항목 2.51 MB · 해제 합 최대 2.51 MB. 그 10배를 넘겨 32 MiB.
SPEC_PART_MAX_BYTES = 32 * 1024 * 1024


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


def _read(zf: ZipFile, name: str, max_bytes: int | None = None) -> bytes:
    """항목 하나를 읽는다. max_bytes 를 주면 머리글 크기와 실제로 읽은 바이트를 둘 다 본다(머리글이 거짓이어도 상한 밖은 읽지 않는다)."""
    try:
        if max_bytes is None:
            return zf.read(name)
        info = zf.getinfo(name)
        if info.file_size > max_bytes:
            raise _bad(f"부분이 너무 큽니다({name})")
        with zf.open(info) as f:
            data = f.read(max_bytes + 1)
    except (KeyError, BadZipFile, RuntimeError, OSError):
        raise _bad(f"부분을 읽지 못했습니다({name})") from None
    if len(data) > max_bytes:
        raise _bad(f"부분이 너무 큽니다({name})")
    return data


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
        root = DET.fromstring(_read(zf, rels_name, SPEC_PART_MAX_BYTES))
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
    data = _read(zf, part, SPEC_PART_MAX_BYTES)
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
        "version_label": version_label(shell),
    }


def version_label(shell: dict) -> str:
    """aas_instance.version_label: 셸 administration 의 version(.revision). 없으면 표의 기본값 1.0."""
    admin = shell.get("administration") or {}
    version, revision = admin.get("version"), admin.get("revision")
    if not version:
        return "1.0"
    return f"{version}.{revision}" if revision else version


def file_path(file_value: str) -> tuple[str | None, str | None]:
    """File 값 → 패키지 안 경로(앞 `/` 뗀 정규화 경로)와 알림 낱말. 못 쓰는 값이면 (None, 낱말). read_supplementary 와 포장이 같은 규칙을 쓴다."""
    raw = (file_value or "").strip()
    if re.match(r"^file:", raw, re.I):
        raw = re.sub(r"^file:/*", "/", raw, flags=re.I)
    elif re.match(r"^[A-Za-z][A-Za-z0-9+.-]*://", raw):
        return None, "annotation_external"  # 네트워크를 쓰지 않는다
    path = unquote(raw).replace("\\", "/").lstrip("/")
    if not path or re.match(r"^[A-Za-z]:", path) or ".." in path.split("/"):
        return None, "annotation_path_invalid"
    return posixpath.normpath(path), None


def read_supplementary(
    aasx_path: str, file_value: str, *, max_bytes: int = 5_000_000
) -> tuple[bytes | None, str | None]:
    """File 값이 가리키는 패키지 안 파일의 (바이트, 알림 낱말). 못 읽으면 (None, 낱말). 던지지 않는다."""
    wanted, issue = file_path(file_value)
    if wanted is None:
        return None, issue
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


# ---- Hub 가 준 AASX 에서 첨부 꺼내기(카드 0155: 서버2 포장 + 첨부만 Hub) ----

_NOT_A_FILE = {"", "-"}  # 글자 None · Null 은 대소문자 무시로 따로 본다


def attachment_paths(environment: dict) -> list[str]:
    """environment 안(서브모델 · 컬렉션 · 리스트 깊이 전부)의 File 요소 값 가운데 실제 파일을 가리키는 것의 정규화 경로(중복 없이 정렬).
    빈 값 · 「-」 · None · Null · 스킴 있는 주소 · `..` · 드라이브 글자 · 포장이 쓰는 부분 이름은 뺀다. environment 는 고치지 않는다."""
    found: set[str] = set()
    stack: list[Any] = [environment]
    while stack:
        node = stack.pop()
        if isinstance(node, dict):
            if node.get("modelType") == "File" and isinstance(node.get("value"), str):
                value = node["value"].strip()
                if value.lower() not in ("none", "null") and value not in _NOT_A_FILE:
                    path, _ = file_path(value)
                    if path and path != "." and not _reserved(path):
                        found.add(path)
            stack.extend(node.values())
        elif isinstance(node, list):
            stack.extend(node)
    return sorted(found)


def _reserved(path: str) -> bool:
    """우리 포장이 쓰는 부분 이름 · 관계 파일은 첨부 자리가 아니다."""
    low = path.lower()
    return (low == "[content_types].xml" or low.startswith("_rels/") or "/_rels/" in low or low.endswith(".rels")
            or low in ("aasx/data.json", "aasx/aasx-origin"))


def _entry_base(name: str) -> str:
    return unquote(posixpath.basename(name.replace("\\", "/")))


# Hub 는 인스턴스 첨부를 디스크에 `uuid4().hex + "_" + 원래 이름` 으로 두고(aasInstanceModule.py 598), AASX 를 만들 때 zip 안 이름을
# 그 디스크 이름(realpath 의 basename)으로 쓴다(basyxAasenvironmentModule.py prepare_aasx_structure). 모델 · 서브모델 첨부는 원래 이름 그대로.
# 그래서 File 값 `.../_Annotation.xlsx` 의 짝은 zip 안 `aasx/files/<32자 16진>__Annotation.xlsx` 일 수 있다 — 이 앞붙이를 떼고도 맞대 본다.
_HUB_STORE_PREFIX = re.compile(r"[0-9a-f]{32}_")


def _plain_base(base: str) -> str:
    """Hub 저장 앞붙이(32자 소문자 16진 + `_`)를 뗀 이름. 앞붙이가 없으면 그대로."""
    m = _HUB_STORE_PREFIX.match(base)
    return base[m.end():] if m and m.end() < len(base) else base


def read_hub_attachments(hub_aasx_path: str, wanted: list[str]) -> tuple[dict[str, bytes], dict[str, int]]:
    """Hub 가 준 AASX 에서 wanted 경로마다 basename 으로 파일을 짝 맞춘다. (경로 → 바이트, 못 담은 까닭 낱말 → 수).
    Hub 는 첨부를 `aasx/files/<디스크 이름>` 에 두고, 인스턴스 첨부의 디스크 이름은 `<32자 16진>_<원래 이름>` 이다. 그래서 후보는
    zip 안 어디든 ① basename 이 같은 것 ② Hub 저장 앞붙이를 양쪽에서 뗀 이름이 같은 것을 합친 것이고, 후보가 꼭 하나일 때만 짝이다.
    후보가 둘 이상이거나 wanted 의 서로 다른 경로 둘 이상이 (앞붙이를 뗀) 같은 이름이면 짝 안 함(ambiguous_name) — 엉뚱한 짝 0,
    하나도 없으면 not_in_hub_aasx. 이름은 돌려주지 않는다(까닭 낱말과 수만). 명세 부분 · 관계 파일 · 디렉터리는 후보가 아니다."""
    packed: dict[str, bytes] = {}
    reasons: dict[str, int] = {}
    try:
        with ZipFile(hub_aasx_path) as zf:
            _check_zip(zf, 10_000, 500_000_000)
            skip = set(_find_spec_parts(zf))
            by_base: dict[str, list[str]] = {}
            by_plain: dict[str, list[str]] = {}
            for i in zf.infolist():
                name = i.filename.lstrip("/")
                if i.is_dir() or name in skip or _reserved(name) or name.startswith("aasx/aasx-origin"):
                    continue
                base = _entry_base(name)
                by_base.setdefault(base, []).append(i.filename)
                by_plain.setdefault(_plain_base(base), []).append(i.filename)
            # File 값 쪽도 같다: 서로 다른 경로 둘 이상이 (앞붙이를 뗀) 같은 이름이면 Hub 의 한 파일이 어느 쪽 것인지 모른다 — 모두 짝 안 함
            wanted_plain: dict[str, int] = {}
            for path in set(wanted):
                plain = _plain_base(posixpath.basename(path))
                wanted_plain[plain] = wanted_plain.get(plain, 0) + 1
            for path in wanted:
                base = posixpath.basename(path)
                plain = _plain_base(base)
                found = sorted(set(by_base.get(base, [])) | set(by_plain.get(plain, [])))
                if len(found) == 1 and wanted_plain[plain] == 1:
                    packed[path] = _read(zf, found[0])
                else:
                    word = "ambiguous_name" if found else "not_in_hub_aasx"
                    reasons[word] = reasons.get(word, 0) + 1
    except (BadZipFile, OSError, RuntimeError, NotImplementedError):
        raise RegistrationError(502, "registration.hub_bad_response", "Hub 응답이 AASX 파일이 아니다") from None
    return packed, reasons
