# 카드 0155(0156 결정): 「서버2 포장 + 첨부만 Hub」 의 순수 부분 — File 값 거르기 · Hub AASX 에서 basename 짝 · 첨부 든 포장 · 옛 포장과 같은 바이트.
# 네트워크 · DB 를 모른다(등록 순서와 가짜 Hub 는 test_hub_download.py). 합성 environment 만 쓴다 — 실제 Hub 자료 · 서버2 는 못 본다.
import hashlib
import io
import json
import zipfile

import aas_core3.jsonization as j30
import aas_core3.types as t30
import pytest

from app import aasx
from app.aasx_pack import bind_environment, pack
from app.errors import RegistrationError
from app.register import AasxRef, BundleInfo, Deps, register_model
from tests.test_aasx_pack import _env_json
from tests.test_register import Spy, _aasx_with_dataset, _cols

CSV = "column_name,role,data_type\nx,X,float\ny,Y,int\n"
# 첨부 없는 포장의 sha256 — 첨부를 보태는 일을 넣기 전(fe286d1)의 코드가 같은 합성 입력(_env_json)으로 낸 바이트의 해시
OLD_PACK_SHA256 = "42ed13a3fb72de234ac565f3be3795011d714c2f81d24efd4febdc00c26304cd"


def _file(name: str, value) -> dict:
    return {"modelType": "File", "idShort": name, "contentType": "application/octet-stream", **({} if value is NOVALUE else {"value": value})}


NOVALUE = object()


def _env_with(elements: list[dict]) -> dict:
    """서브모델 하나에 요소들을 넣은 environment(파일 값 거르기만 보므로 AAS 로 읽힐 필요는 없다)."""
    return {"assetAdministrationShells": [], "conceptDescriptions": [], "submodels": [{"id": "urn:t:sm", "idShort": "S", "submodelElements": elements}]}


# ---- File 값 거르기 ----

def test_실제_파일을_가리키는_File_값만_남기고_정규화_경로로_모은다():
    env = _env_with([
        _file("A", "/aas_files/aas/9/a.csv"), _file("B", "b.xlsx"), _file("Dash", "-"), _file("Empty", ""), _file("Blank", "   "),
        _file("NoValue", NOVALUE), _file("N1", "None"), _file("N2", "none"), _file("N3", "NULL"), _file("N4", " Null "),
        _file("Url", "http://example.invalid/x.png"), _file("Urls", "https://example.invalid/y.png"), _file("Ftp", "ftp://example.invalid/z"),
        _file("Up", "../etc/x.csv"), _file("Up2", "/aasx/../x.csv"), _file("Drive", "C:/data/x.csv"), _file("Drive2", "d:\\data\\x.csv"),
        _file("Dot", "."), _file("Rels", "/aasx/_rels/data.json.rels"), _file("Spec", "/aasx/data.json"), _file("Ct", "[Content_Types].xml"),
        _file("Win", "sub\\dir\\w.py"), _file("Enc", "/aas_files/%ED%95%9C%EA%B8%80.png"), _file("Fileurl", "file:///aasx/files/f.pkl"),
        _file("Same", "/aas_files/aas/9/a.csv"),
    ])
    assert aasx.attachment_paths(env) == sorted([
        "aas_files/aas/9/a.csv", "b.xlsx", "sub/dir/w.py", "aas_files/한글.png", "aasx/files/f.pkl"])


def test_컬렉션_리스트_안_깊은_File_도_모으고_File_이_아닌_value_는_보지_않는다():
    deep = {"modelType": "SubmodelElementCollection", "idShort": "C", "value": [
        {"modelType": "SubmodelElementList", "idShort": "L", "value": [
            {"modelType": "SubmodelElementCollection", "idShort": "C2", "value": [_file("Deep", "/x/deep.csv")]}]},
        {"modelType": "Property", "idShort": "P", "valueType": "xs:string", "value": "not-a-file.csv"},
        {"modelType": "Blob", "idShort": "B", "value": "YmxvYg=="}]}
    assert aasx.attachment_paths(_env_with([deep, _file("Top", "top.csv")])) == ["top.csv", "x/deep.csv"]


def test_첨부가_하나도_없으면_빈_목록이고_environment_는_바뀌지_않는다():
    env = _env_with([_file("A", "-"), _file("B", "None"), _file("C", "http://example.invalid/a")])
    before = json.dumps(env, sort_keys=True)
    assert aasx.attachment_paths(env) == [] and json.dumps(env, sort_keys=True) == before


# ---- Hub AASX 에서 짝 맞추기 ----

def _hub_zip(tmp_path, entries: dict[str, bytes], name: str = "hub.aasx") -> str:
    path = tmp_path / name
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("[Content_Types].xml", "<Types/>")
        z.writestr("aasx/data.json", "{}")
        for n, d in entries.items():
            z.writestr(n, d)
    return str(path)


def test_basename_으로_zip_안_어디서든_짝을_찾고_못_찾은_것은_까닭_낱말로_센다(tmp_path):
    path = _hub_zip(tmp_path, {"aasx/files/a.csv": b"A", "other/dir/b.xlsx": b"B", "aasx/files/한글.png": b"K"})
    got, reasons = aasx.read_hub_attachments(path, ["aas_files/aas/9/a.csv", "b.xlsx", "x/한글.png", "gone.py"])
    assert got == {"aas_files/aas/9/a.csv": b"A", "b.xlsx": b"B", "x/한글.png": b"K"}
    assert reasons == {"not_in_hub_aasx": 1}


def test_zip_안에_같은_basename_이_둘_이상이면_그_이름은_짝_안_한다(tmp_path):
    path = _hub_zip(tmp_path, {"aasx/files/a.csv": b"1", "aasx/files/old/a.csv": b"2", "aasx/files/ok.csv": b"3"})
    got, reasons = aasx.read_hub_attachments(path, ["a.csv", "ok.csv", "/x/a.csv".lstrip("/")])
    assert got == {"ok.csv": b"3"} and reasons == {"ambiguous_name": 2}  # 같은 이름을 가리키는 두 경로 모두 짝 없음


def test_명세_부분_관계_파일은_짝_후보가_아니다(tmp_path):
    path = _hub_zip(tmp_path, {"aasx/_rels/data.json.rels": b"r", "aasx/aasx-origin": b""})
    got, reasons = aasx.read_hub_attachments(path, ["data.json", "data.json.rels", "aasx-origin"])
    assert got == {} and reasons == {"not_in_hub_aasx": 3}


def test_zip_이_아닌_Hub_응답은_hub_bad_response(tmp_path):
    p = tmp_path / "x.aasx"
    p.write_bytes(b"not a zip")
    with pytest.raises(RegistrationError) as e:
        aasx.read_hub_attachments(str(p), ["a.csv"])
    assert e.value.code == "registration.hub_bad_response"


# ---- 첨부 든 포장 ----

def _small_env() -> dict:
    return _env_json(t30, j30)


def test_첨부_없는_포장은_첨부를_넣기_전과_같은_바이트다():
    env = _small_env()
    assert hashlib.sha256(pack(env)).hexdigest() == OLD_PACK_SHA256
    assert pack(env, {}) == pack(env, None) == pack(env)


def test_첨부를_File_값_경로로_넣으면_read_supplementary_가_그_바이트를_돌려주고_다시_읽혀도_같은_AAS다(tmp_path):
    env = _small_env()
    files = {"aas_files/aas/9/a.csv": CSV.encode(), "b.xlsx": b"\x00\x01xlsx", "noext": b"raw", "sub/한글 이름.png": b"png"}
    data = pack(env, files)
    p = tmp_path / "packed.aasx"
    p.write_bytes(data)
    for path, want in files.items():
        for value in ("/" + path, path):  # 서버2 꼴(앞 / 있음) · 맨 이름
            assert aasx.read_supplementary(str(p), value) == (want, None)
    assert aasx.read_environment(str(p))["environment"]["assetAdministrationShells"][0]["id"] == "urn:test:shell:0"
    with zipfile.ZipFile(p) as z:
        rels = z.read("aasx/_rels/data.json.rels").decode()
        types = z.read("[Content_Types].xml").decode()
    assert rels.count("relationships/aas-suppl") == 4
    assert 'Extension="csv"' in types and 'Extension="xlsx"' in types and 'Extension="png"' in types
    assert 'PartName="/noext"' in types  # 확장자 없는 것은 Override
    assert types.count("application/octet-stream") >= 1  # 모르는 꼴(noext)은 octet-stream


def test_같은_입력이면_같은_바이트이고_첨부_순서와_상관없다():
    env = _small_env()
    a = pack(env, {"b.csv": b"2", "a.csv": b"1"})
    b = pack(env, {"a.csv": b"1", "b.csv": b"2"})
    assert a == b and a != pack(env, {"a.csv": b"1"}) and a != pack(env)


def test_포장_부분과_겹치거나_올바르지_않은_첨부_경로는_거절한다():
    for bad in ("aasx/data.json", "[Content_Types].xml", "_rels/.rels", "aasx/_rels/x.rels", "../x.csv", "/abs.csv", ""):
        with pytest.raises(ValueError):
            pack(_small_env(), {bad: b"x"})


# ---- 등록 순서: 데이터셋 해시 · 첨부 있는 AAS 의 Hub 호출 ----

def _register(spy: Spy, cols, tmp_path, kind: str, *, hub=None) -> dict:
    bundle_path = tmp_path / "bundle.zip"
    bundle_path.write_bytes(b"zipbytes")
    deps = Deps(spy, hub or spy, spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists,
                hub_environment_columns=lambda key, include_deleted=False: cols)
    bundle = BundleInfo(str(bundle_path), hashlib.sha256(b"zipbytes").hexdigest(), 8, "model.zip")
    return register_model(deps, bundle, actor_id=7, aasx_ref=AasxRef(kind, "42"), name="모델", task_type="classification", python_version=None)


def test_데이터셋_content_hash_는_mirror_만_한_것과_첨부를_보탠_것이_같다(tmp_path):
    src = _aasx_with_dataset(tmp_path, CSV)
    cols = _cols(src)
    mirror, hub = Spy(), Spy(src)  # Spy(src).fetch_aasx 가 Hub 대역 — src 안의 첨부(aasx/suppl/a.csv)를 basename 으로 짝 맞춘다
    r_mirror = _register(mirror, cols, tmp_path, "mirror")
    r_hub = _register(hub, cols, tmp_path, "hub")
    assert (r_mirror["aasx_source"], r_hub["aasx_source"]) == ("mirror", "mirror+hub") and hub.fetched == 1 and mirror.fetched == 0
    assert mirror.rows[0]["dataset"].content_hash == hub.rows[0]["dataset"].content_hash  # 데이터셋 판 재사용은 그대로
    assert mirror.rows[0]["aasx"].content_hash != hub.rows[0]["aasx"].content_hash  # AASX 는 첨부만큼 다르다
    assert mirror.rows[0]["aas_json"] == hub.rows[0]["aas_json"]  # AAS 자료(File 값 포함)는 고치지 않는다


def test_Hub_가_준_AASX_는_저장하지_않고_받은_파일은_지운다(tmp_path):
    src = _aasx_with_dataset(tmp_path, CSV)
    spy = Spy(src)
    res = _register(spy, _cols(src), tmp_path, "hub")
    assert res["hub_attachments"] == {"packed": 1, "unmatched": 0, "unmatched_reasons": {}}
    hub_sha = hashlib.sha256(open(src, "rb").read()).hexdigest()
    assert f"sha256/{hub_sha}" not in spy.uploads  # 묶음 하나 + 우리 포장 하나 + 주석 파일 하나(0258 — 담긴 첨부 중 주석 파일만 따로 둔다)
    csv_sha = hashlib.sha256(CSV.encode() if isinstance(CSV, str) else CSV).hexdigest()
    assert len(spy.uploads) == 3 and f"sha256/{csv_sha}" in spy.uploads


def test_읽히지_않는_거울_자료는_Hub_에_닿기_전에_거절한다(tmp_path):
    src = _aasx_with_dataset(tmp_path, CSV)
    cols = _cols(src)
    bad = ([{"id": "s"}], cols[1], [], "N", "instance")
    spy = Spy(src)
    with pytest.raises(RegistrationError) as e:
        _register(spy, bad, tmp_path, "hub")
    assert e.value.code == "registration.mirror_aas_invalid" and spy.fetched == 0 and spy.untouched()


# ---- 끝 시험 시드의 File 값 꾸미기(tests/e2e_hub_seed.py) ----

def test_시드의_File_값_꾸미기는_attach_면_담음_둘_못_담음_하나_none_이면_첨부_없음이다(tmp_path):
    from tests import e2e_hub_seed
    env = aasx.read_environment(_aasx_with_dataset(tmp_path, CSV))["environment"]
    attach = json.loads(json.dumps(env))
    e2e_hub_seed._file_values(attach, "attach", 7)
    assert aasx.attachment_paths(attach) == sorted(["aas_files/aas/7/a.csv", "b.xlsx", "aas_files/aas/7/gone.png"])  # 「-」 · None · http 는 거른다
    none = json.loads(json.dumps(env))
    e2e_hub_seed._file_values(none, "none", 7)
    assert aasx.attachment_paths(none) == []

def test_File_값_쪽_서로_다른_경로_둘이_같은_basename_이면_둘_다_짝_안_한다(tmp_path):
    # 리뷰 11-26: Hub 는 aasx/files/<basename> 하나에 두므로 p/a.csv · q/a.csv 중 하나는 엉뚱한 짝이 된다
    path = _hub_zip(tmp_path, {"aasx/files/a.csv": b"1", "aasx/files/ok.csv": b"3"})
    got, reasons = aasx.read_hub_attachments(path, ["p/a.csv", "q/a.csv", "ok.csv"])
    assert got == {"ok.csv": b"3"} and reasons == {"ambiguous_name": 2}


def test_File_값_쪽_같은_경로가_두_번이면_한_파일로_짝(tmp_path):
    path = _hub_zip(tmp_path, {"aasx/files/a.csv": b"1"})
    got, reasons = aasx.read_hub_attachments(path, ["p/a.csv", "p/a.csv"])
    assert got == {"p/a.csv": b"1"} and reasons == {}


# ---- Hub 저장 이름(인스턴스 첨부 = <uuid4().hex>_<원래 이름>) — 카드 0235 Hub 코드 대조 ----
# Hub aasInstanceModule.py 598: realpath = mainpath/<seq>/<uuid4().hex>_<원래 이름>
# Hub basyxAasenvironmentModule.py prepare_aasx_structure: zip 안 이름 = aasx/files/<realpath 의 basename>

U1 = "0123456789abcdef0123456789abcdef"
U2 = "fedcba9876543210fedcba9876543210"


def test_Hub_인스턴스_첨부는_zip_안_이름에_uuid_앞붙이가_있어도_원래_이름으로_짝(tmp_path):
    path = _hub_zip(tmp_path, {f"aasx/files/{U1}__Annotation.xlsx": b"X", f"aasx/files/{U2}_data.csv": b"D", "aasx/files/model.png": b"M"})
    got, reasons = aasx.read_hub_attachments(path, ["aasx/files/_Annotation.xlsx", "aas_files/aas/7/data.csv", "aasx/files/model.png"])
    assert got == {"aasx/files/_Annotation.xlsx": b"X", "aas_files/aas/7/data.csv": b"D", "aasx/files/model.png": b"M"}
    assert reasons == {}


def test_File_값에_다른_uuid_앞붙이가_있어도_원래_이름이_같으면_짝_정확한_이름이_있으면_그것(tmp_path):
    path = _hub_zip(tmp_path, {f"aasx/files/{U2}_a.csv": b"new", f"aasx/files/{U1}_b.csv": b"B"})
    got, reasons = aasx.read_hub_attachments(path, [f"aas_files/aas/7/{U1}_a.csv", f"aas_files/aas/7/{U1}_b.csv"])
    assert got == {f"aas_files/aas/7/{U1}_a.csv": b"new", f"aas_files/aas/7/{U1}_b.csv": b"B"} and reasons == {}


def test_앞붙이를_뗀_이름과_그대로인_이름이_zip_에_함께_있으면_짝_안_한다(tmp_path):
    path = _hub_zip(tmp_path, {"aasx/files/a.csv": b"1", f"aasx/files/{U1}_a.csv": b"2", f"aasx/files/{U1}_c.csv": b"3", f"aasx/files/{U2}_c.csv": b"4"})
    got, reasons = aasx.read_hub_attachments(path, ["a.csv", "c.csv"])
    assert got == {} and reasons == {"ambiguous_name": 2}


def test_File_값_쪽_앞붙이만_다른_두_경로는_둘_다_짝_안_한다(tmp_path):
    path = _hub_zip(tmp_path, {f"aasx/files/{U1}_a.csv": b"1"})
    got, reasons = aasx.read_hub_attachments(path, ["p/a.csv", f"q/{U2}_a.csv"])
    assert got == {} and reasons == {"ambiguous_name": 2}


def test_앞붙이_꼴이_아니면_떼지_않는다(tmp_path):
    # 대문자 16진 · 31자 · 밑줄 없음 · 앞붙이뿐인 이름은 Hub 저장 이름이 아니다
    names = {f"aasx/files/{U1.upper()}_a.csv": b"1", f"aasx/files/{U1[:31]}_b.csv": b"2", f"aasx/files/{U1}c.csv": b"3", f"aasx/files/{U1}_": b"4"}
    path = _hub_zip(tmp_path, names)
    got, reasons = aasx.read_hub_attachments(path, ["a.csv", "b.csv", "c.csv"])
    assert got == {} and reasons == {"not_in_hub_aasx": 3}
