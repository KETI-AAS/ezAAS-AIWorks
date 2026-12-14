# 순수 포장 함수만 본다(합성 environment). 실제 Hub 자료 · 서버2 거울 · S3 는 못 본다 — 거울 212 건 전체 왕복은 미리 셈(읽기만)이 따로 본다.
import copy
import io
import json
import zipfile

import aas_core3.jsonization as j30
import aas_core3.types as t30
import aas_core3_1.jsonization as j31
import aas_core3_1.types as t31
import aas_core3_1.verification as v31
import pytest

from app import aasx_pack
from app.aasx import read_environment
from app.aasx_pack import bind_environment, pack
from app.errors import RegistrationError

SECRET = "비밀-입력-값-XYZ"


def _env_json(types, jsz, *, shells: int = 1, submodels: int = 1, id_short: str = "AINAMEPLATE") -> dict:
    """합성 environment 를 그 판 jsonization 의 날 JSON 으로. 셸에는 globalAssetId 를 둔다(basyx 가 요구)."""
    env = types.Environment(
        asset_administration_shells=[
            types.AssetAdministrationShell(
                id=f"urn:test:shell:{i}",
                asset_information=types.AssetInformation(asset_kind=types.AssetKind.INSTANCE, global_asset_id=f"urn:test:asset:{i}"),
                administration=types.AdministrativeInformation(version="2", revision="1"),
            )
            for i in range(shells)
        ],
        submodels=[
            types.Submodel(
                id=f"urn:test:sm:{i}",
                id_short=id_short if i == 0 else f"Sub{i}",
                submodel_elements=[types.Property(id_short=f"Value{i}", value_type=types.DataTypeDefXSD.STRING, value="한글 값")],
            )
            for i in range(submodels)
        ],
    )
    return {"conceptDescriptions": [], **jsz.to_jsonable(env)}  # bind_environment 가 늘 세 목록을 준다


def _read_back(tmp_path, data: bytes) -> dict:
    path = tmp_path / "p.aasx"
    path.write_bytes(data)
    return read_environment(str(path))


@pytest.mark.parametrize("ver,types,jsz,subs", [("3.1", t31, j31, 1), ("3.0", t30, j30, 1), ("3.1", t31, j31, 3)])
def test_포장한_AASX는_다시_읽으면_넣은_environment_그대로다(tmp_path, ver, types, jsz, subs):
    env = _env_json(types, jsz, submodels=subs)
    before = copy.deepcopy(env)
    back = _read_back(tmp_path, pack(env))
    assert back["environment"] == env and env == before  # 받은 dict 도 고치지 않는다
    assert back["shell_id"] == "urn:test:shell:0" and len(back["environment"]["submodels"]) == subs
    assert back["aas_version"] == "3.1"  # 3.0 꼴도 3.1 읽기에 먼저 통과한다. 3.0 갈래는 아래 시험이 따로 본다


def test_3_1_읽힘이_안_되면_3_0_으로_읽어_포장한다(tmp_path, monkeypatch):
    def refuse(_):
        raise ValueError("3.1 거절")

    monkeypatch.setattr(aasx_pack.j31, "environment_from_jsonable", refuse)
    env = _env_json(t30, j30)
    assert _read_back(tmp_path, pack(env))["environment"] == env


def test_같은_environment_는_두_번_포장해도_같은_바이트다():
    env = _env_json(t31, j31, submodels=3)
    reordered = {k: env[k] for k in reversed(list(env))}  # 키 순서가 달라도 같다(본문 키 정렬)
    assert pack(env) == pack(env) == pack(reordered)


def test_basyx_AASXReader_가_포장한_AASX를_읽고_셸_id가_들어_있다(tmp_path):
    from basyx.aas import model
    from basyx.aas.adapter import aasx

    path = tmp_path / "b.aasx"
    path.write_bytes(pack(_env_json(t31, j31, submodels=2)))
    store_cls = getattr(model, "DictIdentifiableStore", None) or model.DictObjectStore  # basyx 2판 · 1판(AASX 변환기가 1.2 를 씀)
    store, files = store_cls(), aasx.DictSupplementaryFileContainer()
    with aasx.AASXReader(str(path)) as reader:
        reader.read_into(store, files)
    ids = {o.id for o in store}
    assert "urn:test:shell:0" in ids and {"urn:test:sm:0", "urn:test:sm:1"} <= ids and not list(files)  # 첨부 없음(basyx 1판 컨테이너는 len 이 없다)


def test_제약_위반이_든_자료도_고치지_않고_포장해_verify_오류_수가_전후_같다(tmp_path):
    env = _env_json(t31, j31, id_short="P")  # 한 글자 idShort — 메타모델 제약 위반, 읽힘은 통과
    before = len(list(v31.verify(j31.environment_from_jsonable(env))))
    back = _read_back(tmp_path, pack(env))["environment"]
    after = len(list(v31.verify(j31.environment_from_jsonable(back))))
    assert before > 0 and after == before


def test_Content_Types_에_rels_json_기본과_aasx_origin_덮어쓰기가_있다():
    with zipfile.ZipFile(io.BytesIO(pack(_env_json(t31, j31)))) as zf:
        text = zf.read("[Content_Types].xml").decode("utf-8")
        rels = zf.read("_rels/.rels").decode("utf-8")
        origin_rels = zf.read("aasx/_rels/aasx-origin.rels").decode("utf-8")
        origin = zf.read("aasx/aasx-origin")
    assert 'Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"' in text
    assert 'Default Extension="json" ContentType="application/json"' in text
    assert 'Override PartName="/aasx/aasx-origin" ContentType="text/plain"' in text
    assert 'Type="http://admin-shell.io/aasx/relationships/aasx-origin" Target="/aasx/aasx-origin"' in rels
    assert 'Type="http://admin-shell.io/aasx/relationships/aas-spec" Target="/aasx/data.json"' in origin_rels
    assert origin == b"Intentionally empty."


def test_zip_항목은_정해진_순서와_압축_없음_1980년_체제_0_속성_고정이다():
    with zipfile.ZipFile(io.BytesIO(pack(_env_json(t31, j31)))) as zf:
        infos = zf.infolist()
    assert [i.filename for i in infos] == [
        "[Content_Types].xml", "_rels/.rels", "aasx/aasx-origin", "aasx/_rels/aasx-origin.rels", "aasx/data.json"]
    assert all(i.compress_type == zipfile.ZIP_STORED for i in infos)
    assert all(i.date_time == (1980, 1, 1, 0, 0, 0) for i in infos)
    assert all(i.create_system == 0 for i in infos)
    assert len({i.external_attr for i in infos}) == 1 and infos[0].external_attr != 0


@pytest.mark.parametrize("make", [
    lambda: {"assetAdministrationShells": [], "submodels": 7, "conceptDescriptions": []},
    lambda: {"assetAdministrationShells": [{"id": SECRET, "assetInformation": {"assetKind": "Instance"}}],
             "submodels": [], "conceptDescriptions": []},  # modelType 이 빠진 셸
    lambda: {"submodels": [{"modelType": "Submodel", "id": SECRET, "idShort": 5}]},
])
def test_꼴이_틀린_JSON_은_422_mirror_aas_invalid_이고_문구에_입력_값이_없다(make):
    with pytest.raises(RegistrationError) as e:
        pack(make())
    err = e.value
    assert (err.status, err.code, err.retryable) == (422, "registration.mirror_aas_invalid", False)
    assert SECRET not in err.message and "7" not in err.message and err.__cause__ is None


@pytest.mark.parametrize("shells", [0, 2])
def test_셸이_0개나_2개여도_포장은_되지만_읽기가_기존_코드로_거절한다(tmp_path, shells):
    data = pack(_env_json(t31, j31, shells=shells))
    with pytest.raises(RegistrationError) as e:
        _read_back(tmp_path, data)
    assert (e.value.status, e.value.code) == (422, "registration.aas_shell_count")


def test_environment_묶기는_목록은_그대로_객체_하나는_목록으로_그_밖은_빈_목록이다():
    shell, sm = {"id": "s"}, {"id": "m"}
    assert bind_environment([shell], sm, None) == {
        "assetAdministrationShells": [shell], "submodels": [sm], "conceptDescriptions": []}
    assert bind_environment("글자", 5, [sm, sm])["conceptDescriptions"] == [sm, sm]
    assert bind_environment(None, [], {}) == {
        "assetAdministrationShells": [], "submodels": [], "conceptDescriptions": [{}]}
