# 가짜 deps: 진짜 DB · S3 · 서버2 는 보지 않음 — 거울 읽기(db_hub)는 가짜 함수이고, 진짜 DB 행 쓰기는 통합 시험(test_hub_db)이 본다.
import hashlib

import pytest

from app import aasx
from app.aasx_pack import bind_environment, pack
from app.errors import RegistrationError
from app.register import AasxRef, BundleInfo, Deps, register_model
from tests.test_register import Spy, _aasx_with_dataset, _make_aasx

KEY = "42"


def _cols(aasx_path: str) -> tuple:
    """AASX 한 개의 environment 를 거울 표 칸(셸 · 서브모델 · 개념 · 지움 · 출처) 꼴로 편다."""
    env = aasx.read_environment(aasx_path)["environment"]
    return env["assetAdministrationShells"], env["submodels"], env["conceptDescriptions"], "N", "instance"


def _register(spy: Spy, columns, tmp_path, *, wired: bool = True) -> dict:
    bundle_path = tmp_path / "bundle.zip"
    bundle_path.write_bytes(b"zipbytes")
    reader = (lambda key: columns(key) if callable(columns) else columns) if wired else None
    deps = Deps(spy, spy, spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists, hub_environment_columns=reader)
    bundle = BundleInfo(str(bundle_path), hashlib.sha256(b"zipbytes").hexdigest(), 8, "model.zip")
    return register_model(deps, bundle, actor_id=7, aasx_ref=AasxRef("mirror", KEY), name="모델", task_type="classification",
                          python_version=None)


def test_거울_자료를_포장해_올리고_행에는_파일_이름과_포장_바이트_해시_키가_간다(tmp_path):
    cols = _cols(_make_aasx(tmp_path))
    spy = Spy()
    _register(spy, cols, tmp_path)
    packed = pack(bind_environment(*cols[:3]))
    digest = hashlib.sha256(packed).hexdigest()
    ref = spy.rows[0]["aasx"]
    assert (ref.file_name, ref.key, ref.content_hash, ref.size_bytes) == (f"hub-{KEY}.aasx", f"sha256/{digest}", digest, len(packed))
    assert spy.blobs[f"sha256/{digest}"] == packed and spy.fetched == 0 and spy.downloads == 0  # Hub 를 부르지 않는다
    assert spy.rows[0]["aas_identifier"] == "urn:test:shell:1" and spy.rows[0]["product_aas_identifier"] == "urn:test:product:1"


def test_같은_자료로_두_번_등록하면_같은_해시이고_저장소에는_한_번만_올린다(tmp_path):
    cols = _cols(_make_aasx(tmp_path))
    spy = Spy()
    _register(spy, cols, tmp_path)
    _register(spy, cols, tmp_path)
    assert spy.rows[0]["aasx"].content_hash == spy.rows[1]["aasx"].content_hash
    assert len(spy.uploads) == 2  # 묶음 하나 + AASX 하나


def test_첨부가_패키지에_없으면_데이터셋_알림에_기존_낱말이_실리고_등록은_계속된다(tmp_path):
    cols = _cols(_aasx_with_dataset(tmp_path, "column_name,role,data_type\nx,X,float\ny,Y,int\n"))
    spy = Spy()
    res = _register(spy, cols, tmp_path)
    assert res["dataset"]["notes"] == ["annotation_file_missing"]  # read_supplementary 가 주는 낱말
    assert spy.rows[0]["dataset"].labeled["_registry"]["annotation"]["issue"] == "annotation_file_missing"


def _add_labels(submodels: list, names: list[str]) -> None:
    """데이터셋 서브모델의 Labeled/Classification 에 Labels 항목(ClassName 하나씩)을 더한다(시험 자료 꾸미기)."""
    ds = next(sm for sm in submodels if sm.get("idShort") == "AIDataset")
    labeled = next(e for e in ds["submodelElements"] if e.get("idShort") == "Labeled")
    cls = next(e for e in labeled["value"] if e.get("idShort") == "Classification")
    entries = [{"modelType": "SubmodelElementCollection", "idShort": f"L{i}", "value": [
        {"modelType": "Property", "idShort": "ClassName", "valueType": "xs:string", "value": n}]} for i, n in enumerate(names)]
    cls["value"].append({"modelType": "SubmodelElementCollection", "idShort": "Labels", "value": entries})


def test_첨부가_없고_AAS_ClassName_이_숫자_콜론_이름_꼴이면_그_이름이_엔진이_읽는_자리에_출처와_함께_실린다(tmp_path):
    cols = _cols(_aasx_with_dataset(tmp_path, "column_name,role,data_type\nx,X,float\ny,Y,int\n"))
    _add_labels(cols[1], ["0: 정상", "1: 고장"])
    spy = Spy()
    _register(spy, cols, tmp_path)
    reg = spy.rows[0]["dataset"].labeled["_registry"]
    assert reg["label_names_source"] == "aas_labels"
    assert reg["annotation"]["target"] == {"category_names": {"0": {"und": "정상"}, "1": {"und": "고장"}}}
    assert reg["annotation"]["issue"] == "annotation_file_missing"  # 첨부가 없다는 까닭은 그대로


def test_첨부가_없고_ClassName_이_이름만이면_이름_없음으로_실린다(tmp_path):
    cols = _cols(_aasx_with_dataset(tmp_path, "column_name,role,data_type\nx,X,float\ny,Y,int\n"))
    _add_labels(cols[1], ["Normal", "Abnormal"])
    spy = Spy()
    _register(spy, cols, tmp_path)
    reg = spy.rows[0]["dataset"].labeled["_registry"]
    assert reg["label_names_source"] == "none" and "target" not in reg["annotation"]


def test_표에_없는_키는_404_hub_instance_not_found_이고_올리지도_행을_쓰지도_않는다(tmp_path):
    spy = Spy()
    with pytest.raises(RegistrationError) as e:
        _register(spy, None, tmp_path)
    assert (e.value.status, e.value.code) == (404, "registration.hub_instance_not_found")
    assert spy.untouched()


def test_목록_조건_밖이라_db_hub_가_던진_404_는_그대로_올라간다(tmp_path):
    def outside(key):
        raise RegistrationError(404, "registration.hub_instance_not_in_list", "목록 조건 밖")

    spy = Spy()
    with pytest.raises(RegistrationError) as e:
        _register(spy, outside, tmp_path)
    assert (e.value.status, e.value.code) == (404, "registration.hub_instance_not_in_list")
    assert spy.untouched()


def test_거울_읽기_길이_없으면_500_mirror_not_wired_이고_아무것도_부르지_않는다(tmp_path):
    spy = Spy()
    with pytest.raises(RegistrationError) as e:
        _register(spy, None, tmp_path, wired=False)
    assert (e.value.status, e.value.code, e.value.retryable) == (500, "registration.mirror_not_wired", False)
    assert spy.untouched()


def test_거울_자료가_AAS_꼴로_안_읽히면_422_mirror_aas_invalid_이고_올리지도_행을_쓰지도_않는다(tmp_path):
    spy = Spy()
    with pytest.raises(RegistrationError) as e:
        _register(spy, ([{"id": "s"}], 5, [], "N", "instance"), tmp_path)
    assert (e.value.status, e.value.code) == (422, "registration.mirror_aas_invalid")
    assert spy.untouched()
