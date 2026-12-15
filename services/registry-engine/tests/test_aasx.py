# 합성 AASX(임시 폴더에서 만듦)만 본다. 실제 Hub AASX 는 못 본다 — 따로 real_aasx 시험으로 본다.
import json
import zipfile

import aas_core3.jsonization as j30
import aas_core3.types as t30
import aas_core3.xmlization as x30
import aas_core3_1.jsonization as j31
import aas_core3_1.types as t31
import aas_core3_1.xmlization as x31
import pytest

from app.aasx import read_environment
from app.errors import RegistrationError

CT = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'
REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"


def _rels(rel_type: str, target: str) -> str:
    return f'<Relationships xmlns="{REL_NS}"><Relationship Id="r1" Type="{rel_type}" Target="{target}"/></Relationships>'


def _env(types, shells: int = 1, admin: bool = True):
    return types.Environment(
        asset_administration_shells=[
            types.AssetAdministrationShell(
                id=f"urn:test:shell:{i}",
                asset_information=types.AssetInformation(asset_kind=types.AssetKind.INSTANCE),
                administration=types.AdministrativeInformation(version="2", revision="1") if admin else None,
            )
            for i in range(shells)
        ],
        submodels=[types.Submodel(id="urn:test:sm:1", id_short="AINAMEPLATE")],
    )


def _make(tmp_path, kind="xml", ver="3.0", prefix="http://admin-shell.io/aasx/relationships/", shells=1, admin=True):
    types, xmlz, jsz = (t30, x30, j30) if ver == "3.0" else (t31, x31, j31)
    env = _env(types, shells, admin)
    if kind == "xml":
        body = xmlz.to_str(env).replace("<environment ", '<environment xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="a b" ', 1)
        spec = "/aasx/data.xml"
    else:
        body = json.dumps(jsz.to_jsonable(env))
        spec = "/aasx/data.json"
    path = tmp_path / "t.aasx"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("[Content_Types].xml", CT)
        z.writestr("_rels/.rels", _rels(prefix + "aasx-origin", "/aasx/aasx-origin"))
        z.writestr("aasx/aasx-origin", "")
        z.writestr("aasx/_rels/aasx-origin.rels", _rels(prefix + "aas-spec", spec))
        z.writestr(spec.lstrip("/"), body)
    return str(path)


def test_AAS_3_0_XML_AASX_는_버전_셸_서브모델을_돌려준다(tmp_path):
    r = read_environment(_make(tmp_path, "xml", "3.0"))
    assert r["aas_version"] == "3.0"
    assert r["shell_id"] == "urn:test:shell:0"
    assert r["version_label"] == "2.1"
    assert [s["id"] for s in r["environment"]["submodels"]] == ["urn:test:sm:1"]


def test_AAS_3_1_XML_은_버전_3_1_로_읽는다(tmp_path):
    assert read_environment(_make(tmp_path, "xml", "3.1"))["aas_version"] == "3.1"


def test_JSON_명세_부분과_www_관계_접두어를_함께_받는다(tmp_path):
    p = _make(tmp_path, "json", "3.0", prefix="http://www.admin-shell.io/aasx/relationships/", admin=False)
    r = read_environment(p)
    assert r["aas_version"] in ("3.0", "3.1")
    assert r["shell_id"] == "urn:test:shell:0"
    assert r["version_label"] == "1.0"  # administration 이 없으면 표의 기본값과 같은 1.0


@pytest.mark.parametrize("case", ["zip_아님", "점점_이름", "항목_너무_많음"])
def test_깨진_패키지는_422_aasx_invalid(tmp_path, case):
    kw = {}
    if case == "zip_아님":
        p = tmp_path / "x.aasx"
        p.write_bytes(b"not a zip")
    elif case == "점점_이름":
        p = tmp_path / "x.aasx"
        with zipfile.ZipFile(p, "w") as z:
            z.writestr("a/../../evil.txt", "x")
    else:
        p = _make(tmp_path)
        kw = {"max_entries": 2}
    with pytest.raises(RegistrationError) as ei:
        read_environment(str(p), **kw)
    assert (ei.value.status, ei.value.code) == (422, "registration.aasx_invalid")


@pytest.mark.parametrize("shells", [0, 2])
def test_셸이_하나가_아니면_aas_shell_count(tmp_path, shells):
    with pytest.raises(RegistrationError) as ei:
        read_environment(_make(tmp_path, shells=shells))
    assert (ei.value.status, ei.value.code) == (422, "registration.aas_shell_count")


def test_명세_부분이_풀어서_32MiB_를_넘으면_다른_사본을_만들기_전에_422_aasx_invalid(tmp_path):
    """0117 ⑤: 합계 상한(500 MB) 안이어도 명세 부분 하나는 32 MiB 까지만 푼다. 작은 업로드가 큰 부분으로 풀리는 꼴."""
    from app.aasx import SPEC_PART_MAX_BYTES

    good = _make(tmp_path)
    assert read_environment(good)["aas_version"] == "3.0"  # 같은 꼴의 보통 부분은 지난다
    big = tmp_path / "big.aasx"
    with zipfile.ZipFile(good) as src, zipfile.ZipFile(big, "w", zipfile.ZIP_DEFLATED) as dst:
        for info in src.infolist():
            data = src.read(info)
            if info.filename == "aasx/data.xml":
                data = data + b" " * (SPEC_PART_MAX_BYTES + 1 - len(data))  # 풀면 상한 + 1 바이트
            dst.writestr(info.filename, data)
    assert big.stat().st_size < 1_000_000  # 올림은 1 MB 아래
    with pytest.raises(RegistrationError) as e:
        read_environment(str(big))
    assert (e.value.status, e.value.code) == (422, "registration.aasx_invalid")
    assert "너무 큽니다" in e.value.message
