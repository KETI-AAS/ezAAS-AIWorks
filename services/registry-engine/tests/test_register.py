# 가짜 저장소 · Hub · DB · DeployEngine 으로 순서와 응답만 본다. 진짜 S3(받기 · 올리기) · PG 는 못 본다 - 올린 파일은 메모리에 둔다.
# 진짜 DeployEngine 은 나중에 deploy_engine 표시 시험이, 진짜 Hub 는 접속 정보가 온 뒤에 본다. AASX 읽기 · 명판 옮기기는 진짜 코드가 돈다.
import dataclasses
import hashlib
import json
import os
import shutil
import tempfile
import zipfile
from urllib.parse import quote

import aas_core3.jsonization as jsz
import aas_core3.types as t
import pytest
from fastapi.testclient import TestClient

from app import main
from app.db import RegisteredIds
from app.deploy_engine import PrepareResult
from app.hub import make_hub
from app.register import Deps
from app.settings import Settings
from tests.integration import deploy_engine_fixture as fx
from tests.test_aasx import CT, _rels

PREFIX = "http://admin-shell.io/aasx/relationships/"
HEADERS = {
    "X-Actor-User-Id": "7",
    "X-Hub-Instance-Key": "1",
    "X-Model-Name": "%EB%AA%A8%EB%8D%B8",
    "X-Task-Type": "classification",
    "X-Python-Version": "3.12",
}


def _prop(name: str, value: str) -> t.Property:
    return t.Property(id_short=name, value_type=t.DataTypeDefXSD.STRING, value=value)


def _make_aasx(tmp_path, nameplate_id_short: str = "AINAMEPLATE", *, dataset: bool = True) -> str:
    details = t.SubmodelElementCollection(id_short="Details", value=[_prop("Framework", "torch")])
    uri = _prop("URIOfTheProduct", "urn:test:product:1")
    sm = t.Submodel(id="urn:test:sm:1", id_short=nameplate_id_short, submodel_elements=[uri, details])
    shell = t.AssetAdministrationShell(
        id="urn:test:shell:1",
        asset_information=t.AssetInformation(asset_kind=t.AssetKind.INSTANCE),
        administration=t.AdministrativeInformation(version="2", revision="1"),
    )
    submodels = [sm]
    if dataset:  # 짝에는 정해진 데이터셋이 있어야 한다 - 가장 작은 AIDataset
        submodels.append(t.Submodel(id="urn:test:sm:ds", id_short="AIDataset",
                                    submodel_elements=[_prop("URIOfTheProduct", "urn:test:dataset:1")]))
    env = t.Environment(asset_administration_shells=[shell], submodels=submodels)
    path = tmp_path / "src.aasx"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("[Content_Types].xml", CT)
        z.writestr("_rels/.rels", _rels(PREFIX + "aasx-origin", "/aasx/aasx-origin"))
        z.writestr("aasx/aasx-origin", "")
        z.writestr("aasx/_rels/aasx-origin.rels", _rels(PREFIX + "aas-spec", "/aasx/data.json"))
        z.writestr("aasx/data.json", json.dumps(jsz.to_jsonable(env)))
    return str(path)


def _cols(aasx_path: str) -> tuple:
    """AASX 한 개의 environment 를 거울 표 칸(셸 · 서브모델 · 개념 · 지움 · 출처) 꼴로 편다."""
    from app import aasx
    env = aasx.read_environment(aasx_path)["environment"]
    return env["assetAdministrationShells"], env["submodels"], env["conceptDescriptions"], "N", "instance"


class Spy:
    def __init__(self, aasx_path=None, prepare=None):
        self.aasx_path, self.fetched, self.uploads, self.rows, self.dirs = aasx_path, 0, {}, [], []
        self.blobs, self.downloads, self.known_actors = {}, 0, {7}
        self.prepare_result = prepare or PrepareResult(True, 202, {"job_id": 9, "status": "queued"}, None)

    def fetch_aasx(self, key, dest_dir):
        self.fetched += 1
        self.dirs.append(dest_dir)
        return shutil.copy(self.aasx_path, dest_dir)

    def exists(self, key):
        return key in self.uploads

    def upload(self, path, key, content_type):
        self.uploads[key] = content_type
        with open(path, "rb") as f:
            self.blobs[key] = f.read()

    def put_bytes(self, key, data, content_type):
        self.uploads[key] = content_type
        self.blobs[key] = data

    def download(self, key, dest_path):
        self.downloads += 1
        if key not in self.blobs:
            return False
        with open(dest_path, "wb") as f:
            f.write(self.blobs[key])
        return True

    def actor_exists(self, actor_id):
        return actor_id in self.known_actors

    def register_rows(self, db_url, **kw):
        self.rows.append(kw)
        return RegisteredIds(1, 2, 3, 4, 5, 6, 8, 9, False, "1.0-abc")

    def prepare(self, version_id, actor):
        return self.prepare_result

    def untouched(self):
        return self.fetched == 0 and self.downloads == 0 and not self.uploads and not self.rows


@pytest.fixture
def api(monkeypatch):
    main._state.clear()
    settings = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 100,
                        hub_aasx_source="hub")  # 이 파일의 Hub 길은 가짜 Hub 로 본다. 거울 길은 test_register_mirror.py
    main._state["settings"] = settings

    def build(spy, hub=None):
        # 서버2 거울 읽기 대역: 목록 조건 안의 인스턴스 하나(Spy 의 AASX 를 거울 칸 꼴로 편 것). 등록 AASX 는 이 자료를 우리가 포장한 것이고,
        # Spy(= Hub 대역)가 주는 AASX 는 첨부를 꺼내는 데만 쓰인다(0155)
        main._state["deps"] = Deps(spy, hub or spy, spy.register_rows, spy.prepare, "postgresql://x", "bkt", spy.actor_exists,
                                   hub_environment_columns=lambda key, include_deleted=False: _cols(spy.aasx_path))
        return TestClient(main.app)

    yield build, settings
    main._state.clear()


def test_성공하면_201과_행_인자와_화면값_자리를_본다(api, tmp_path):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path))
    r = build(spy).post("/model-registrations", content=b"zipbytes", headers=HEADERS)
    assert r.status_code == 201
    body = r.json()
    assert (body["ai_model_version_id"], body["aas_instance_id"]) == (2, 4)
    assert body["prepare"] == {"job_id": 9, "status": "queued"} and body["prepare_error"] is None
    kw = spy.rows[0]
    assert kw["aas_version_label"] == "2.1" and kw["product_aas_identifier"] == "urn:test:product:1"
    assert kw["name"] == "모델" and kw["aas_identifier"] == "urn:test:shell:1"
    assert kw["supersede_failed"] is True and body["superseded"] is None  # 화면 등록은 실패 판 대신하기를 켠다(0262)
    assert len(kw["columns"]) == 7
    details = kw["columns"]["details"]
    # 0161: 화면값 곁에 AASX 출처 셋이 같은 _registry 에 남는다(응답의 값과 같다)
    assert details["_registry"] == {"python_version": {"value": "3.12", "source": "screen"}, "aasx_source": "mirror",
                                    "aasx_sha256": body["aasx_sha256"], "hub_attachments": None}
    assert details["Framework"] == "torch"
    assert len(spy.uploads) == 2 and all(k.startswith("sha256/") for k in spy.uploads)
    assert kw["dataset"].product_aas_identifier == "urn:test:dataset:1"  # 더는 미정(None) 데이터셋을 넘기지 않는다
    assert body["dataset"] == {"ai_dataset_id": 8, "aid_version_id": 9, "name": "urn:test:dataset:1",
                               "version": "1.0-abc", "reused": False, "notes": []}


def test_Hub_미설정이면_첨부_있는_AAS_는_503_첨부_받기_실패이고_밑_까닭이_남고_올리지도_행을_쓰지도_않는다(api, tmp_path):
    build, settings = api
    spy = Spy(_aasx_with_dataset(tmp_path, "column_name,role,data_type\nx,X,float\ny,Y,int\n"))  # File 값 /aasx/suppl/a.csv
    r = build(spy, hub=make_hub(settings)).post("/model-registrations", content=b"z", headers=HEADERS)
    err = r.json()["error"]
    assert (r.status_code, err["code"], err["reason"]) == (503, "registration.hub_attachments_failed", "hub_not_configured")
    assert spy.untouched()


def test_Hub_미설정이어도_첨부_없는_AAS_는_Hub_에_닿지_않아_등록된다(api, tmp_path):
    build, settings = api
    spy = Spy(_make_aasx(tmp_path))
    r = build(spy, hub=make_hub(settings)).post("/model-registrations", content=b"z", headers=HEADERS)
    assert r.status_code == 201 and r.json()["aasx_source"] == "mirror" and r.json()["hub_attachments"] is None


def test_명판이_없는_AASX는_422이고_올리지도_행을_쓰지도_않는다(api, tmp_path):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path, nameplate_id_short="Other"))
    r = build(spy).post("/model-registrations", content=b"z", headers=HEADERS)
    assert (r.status_code, r.json()["error"]["code"]) == (422, "registration.nameplate_missing")
    assert not spy.uploads and not spy.rows


def test_DE에_닿지_못해도_행은_남고_201에_prepare_error가_실린다(api, tmp_path):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path), prepare=PrepareResult(False, None, None, "registration.deploy_engine_unreachable"))
    r = build(spy).post("/model-registrations", content=b"z", headers=HEADERS)
    assert r.status_code == 201
    assert r.json()["prepare"] is None
    assert r.json()["prepare_error"] == {"code": "registration.deploy_engine_unreachable", "status": None}
    assert len(spy.rows) == 1


def test_다시_부르기는_DE_202를_그대로_주고_닿지_못하면_503_Retry_After(api, tmp_path):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path))
    c = build(spy)
    r = c.post("/model-registrations/2/prepare", headers={"X-Actor-User-Id": "7"})
    assert (r.status_code, r.json()) == (202, {"job_id": 9, "status": "queued"})
    spy.prepare_result = PrepareResult(False, None, None, "registration.deploy_engine_unreachable")
    r = c.post("/model-registrations/2/prepare", headers={"X-Actor-User-Id": "7"})
    assert (r.status_code, r.json()["error"]["code"]) == (503, "registration.deploy_engine_unreachable")
    assert r.headers["retry-after"] == "5"


@pytest.mark.parametrize(
    "drop,change,body,status,code",
    [
        (None, {"X-Actor-User-Id": "0"}, b"z", 400, "registration.bad_actor"),
        ("X-Hub-Instance-Key", {}, b"z", 400, "registration.bad_request"),
        (None, {"X-Python-Version": "2.7"}, b"z", 400, "registration.bad_request"),
        (None, {}, b"", 400, "registration.empty"),
        (None, {}, b"x" * 101, 413, "registration.too_large"),
    ],
)
def test_머리글과_본문_검사는_Hub_저장소_DB를_부르지_않는다(api, tmp_path, drop, change, body, status, code):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path))
    headers = {k: v for k, v in HEADERS.items() if k != drop} | change
    r = build(spy).post("/model-registrations", content=body, headers=headers)
    assert (r.status_code, r.json()["error"]["code"]) == (status, code)
    assert spy.untouched()


def test_길이_없이_흘리다_상한을_넘으면_413이고_임시_파일이_남지_않는다(api, tmp_path, monkeypatch):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path))
    scratch = tmp_path / "scratch"
    scratch.mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(scratch))  # main 의 mkstemp 가 여기에 만든다

    def chunks():  # Content-Length 없이(chunked) 200 바이트 — 상한 100 은 흘리는 도중에만 걸린다
        for _ in range(5):
            yield b"x" * 40

    r = build(spy).post("/model-registrations", content=chunks(), headers=HEADERS)
    assert (r.status_code, r.json()["error"]["code"]) == (413, "registration.too_large")
    assert list(scratch.iterdir()) == []
    assert spy.untouched()


def _aasx_with_dataset(tmp_path, csv_text, file_value="/aasx/suppl/a.csv", member="aasx/suppl/a.csv", content_type="text/csv"):
    base = _make_aasx(tmp_path, dataset=False)
    with zipfile.ZipFile(base) as z:
        env = json.loads(z.read("aasx/data.json"))
    file_el = t.File(id_short="AnnotationFile", content_type=content_type, value=file_value)
    classification = t.SubmodelElementCollection(id_short="Classification", value=[file_el])
    labeled = t.SubmodelElementCollection(id_short="Labeled", value=[classification])
    ds = t.Submodel(id="urn:test:sm:ds", id_short="AIDataset",
                    submodel_elements=[_prop("URIOfTheProduct", "urn:test:dataset:1"), labeled])
    env["submodels"].append(jsz.to_jsonable(ds))
    out = tmp_path / "with-ds.aasx"
    with zipfile.ZipFile(base) as src, zipfile.ZipFile(out, "w") as dst:
        for info in src.infolist():
            if info.filename != "aasx/data.json":
                dst.writestr(info.filename, src.read(info.filename))
        dst.writestr("aasx/data.json", json.dumps(env))
        dst.writestr(member, csv_text)
    return str(out)


def test_데이터셋과_annotation_타깃_행이_labeled_registry_에_실린다(api, tmp_path):
    build, _ = api
    csv_text = "column_name,role,data_type\nx,X,float\ny,Y,int\n"
    spy = Spy(_aasx_with_dataset(tmp_path, csv_text))
    r = build(spy).post("/model-registrations", content=b"z", headers=HEADERS)
    assert r.status_code == 201 and r.json()["dataset"]["notes"] == []
    rows = spy.rows[0]["dataset"]
    assert rows.product_aas_identifier == "urn:test:dataset:1" and rows.task_type == "classification"
    assert rows.labeled["_registry"]["annotation"]["target"]["column_name"] == "y"
    assert rows.labeled["_registry"]["problem"] == "classification"
    # 표가 깨져도 등록은 계속되고 이유 낱말만 남는다
    spy = Spy(_aasx_with_dataset(tmp_path, "a,b\n1,2\n"))
    r = build(spy).post("/model-registrations", content=b"z", headers=HEADERS)
    assert r.status_code == 201 and r.json()["dataset"]["notes"] == ["annotation_columns_missing"]
    assert spy.rows[0]["dataset"].labeled["_registry"]["annotation"]["issue"] == "annotation_columns_missing"


def test_새_꼴_annotation_이_이름_표와_확률_행째_labeled_registry_에_실린다(api, tmp_path):
    build, _ = api
    csv_text = ("column_name,role,data_type,categories,categories@ko\n"
                "x,X,float,,\ny,Y,int,0=no|1=yes,0=아니오|1=예\np,P,float,1,\nq,P,float,0|1,\n")
    spy = Spy(_aasx_with_dataset(tmp_path, csv_text))
    r = build(spy).post("/model-registrations", content=b"z", headers=HEADERS)
    assert r.status_code == 201 and r.json()["dataset"]["notes"] == ["annotation_probability_invalid"]
    ann = spy.rows[0]["dataset"].labeled["_registry"]["annotation"]
    assert ann["target"]["categories"] == ["0", "1"]
    assert ann["target"]["category_names"] == {"0": {"und": "no", "ko": "아니오"}, "1": {"und": "yes", "ko": "예"}}
    assert ann["probabilities"] == [{"column_name": "p", "data_type": "float", "of": "1"}]
    old = Spy(_aasx_with_dataset(tmp_path, "column_name,role,data_type\nx,X,float\ny,Y,int\n"))
    build(old).post("/model-registrations", content=b"z", headers=HEADERS)
    assert "probabilities" not in old.rows[0]["dataset"].labeled["_registry"]["annotation"]


def test_엑셀_주석_파일이_읽히고_따로_저장되며_알림_칸에_받기_자리가_실린다(api, tmp_path):
    # 0258: AAS 형식 표시가 text/plain 으로 틀린 xlsx — 내용으로 가려 읽는다. 합성 통합 문서(지어낸 열 이름)만 쓴다
    import hashlib

    from tests.test_annotation import ROWS, make_xlsx

    build, _ = api
    data = make_xlsx([ROWS])
    spy = Spy(_aasx_with_dataset(tmp_path, data, "/aasx/files/tmp-ann.xlsx", "aasx/files/tmp-ann.xlsx", "text/plain"))
    r = build(spy).post("/model-registrations", content=b"z", headers=HEADERS)
    assert r.status_code == 201 and r.json()["dataset"]["notes"] == []
    ann = spy.rows[0]["dataset"].labeled["_registry"]["annotation"]
    digest = hashlib.sha256(data).hexdigest()
    assert {k: ann[k] for k in ("file", "name", "format", "size_bytes", "sha256")} == {
        "file": "/aasx/files/tmp-ann.xlsx", "name": "tmp-ann.xlsx", "format": "xlsx", "size_bytes": len(data), "sha256": digest}
    assert ann["target"]["column_name"] == "flatness"
    assert [i["column_name"] for i in ann["inputs"]] == ["coil_temp", "spindle_load"]
    assert spy.blobs[f"sha256/{digest}"] == data
    assert spy.uploads[f"sha256/{digest}"].startswith("application/vnd.openxmlformats")
    # 읽지 못한 파일도 담겨 있으면 받기 자리는 남는다(내려받아 사람이 볼 수 있게)
    spy = Spy(_aasx_with_dataset(tmp_path, b"PK\x03\x04 broken", "/aasx/files/b.xlsx", "aasx/files/b.xlsx"))
    r = build(spy).post("/model-registrations", content=b"z", headers=HEADERS)
    ann = spy.rows[0]["dataset"].labeled["_registry"]["annotation"]
    assert (ann["issue"], ann["format"], ann["name"]) == ("annotation_format_unsupported", None, "b.xlsx")
    assert f"sha256/{ann['sha256']}" in spy.blobs
    # AASX 에 파일이 없으면(경로만) 받기 자리도 저장도 없다
    spy = Spy(_aasx_with_dataset(tmp_path, "x", "/aasx/files/none.xlsx", "aasx/files/other.bin"))
    r = build(spy).post("/model-registrations", content=b"z", headers=HEADERS)
    ann = spy.rows[0]["dataset"].labeled["_registry"]["annotation"]
    assert ann == {"file": "/aasx/files/none.xlsx", "issue": "annotation_file_missing"}


def test_올리기_검사는_주석_파일을_따로_저장하지_않는다(api, tmp_path):
    from tests.test_annotation import ROWS, make_xlsx

    build, _ = api
    path = _aasx_with_dataset(tmp_path, make_xlsx([ROWS]), "/aasx/files/a.xlsx", "aasx/files/a.xlsx")
    spy = Spy()
    assert _upload(build(spy), path).status_code == 201
    with open(path, "rb") as f:
        assert list(spy.blobs.values()) == [f.read()]  # 올린 AASX 하나뿐


def _upload(client, path, **extra):
    with open(path, "rb") as f:
        return client.post("/aasx-uploads", content=f.read(), headers={"X-Actor-User-Id": "7", **extra})


def test_AASX_올리기는_201과_칸을_주고_저장소에_한_번만_올리며_행을_쓰지_않는다(api, tmp_path):
    build, _ = api
    spy = Spy()
    c = build(spy)
    path = _make_aasx(tmp_path)
    raw = open(path, "rb").read()
    r = _upload(c, path, **{"X-File-Name": "m.aasx"})
    sha = hashlib.sha256(raw).hexdigest()
    assert r.status_code == 201
    summary = {k: v for k, v in r.json().items() if k != "environment"}  # 구조(environment)는 아래 시험이 따로 본다
    assert summary == {
        "aasx_sha256": sha, "size_bytes": len(raw), "file_name": "m.aasx",
        "shell_id": "urn:test:shell:1", "version_label": "2.1", "aas_version": r.json()["aas_version"],
        "product_uri": "urn:test:product:1", "skipped": [],
        "dataset": {"name": "urn:test:dataset:1", "version": "1.0", "problem": None,
                    "product_aas_identifier": "urn:test:dataset:1", "notes": []},
    }
    assert list(spy.uploads) == [f"sha256/{sha}"] and not spy.rows
    assert _upload(c, path).status_code == 201 and len(spy.uploads) == 1  # 같은 파일을 또 올려도 저장소에 한 번
    spy.uploads.clear()  # 없는 행위자는 403 이고 저장소에 올리지 않는다
    r = _upload(c, path, **{"X-Actor-User-Id": "99"})
    assert (r.status_code, r.json()["error"]["code"]) == (403, "registration.unknown_actor")
    assert not spy.uploads


def _make_big_aasx(tmp_path, count: int) -> str:
    """압축이 잘 되는 속성 count 개짜리 AASX — 파일은 작고 풀어 읽은 구조(environment)는 크다."""
    props = [_prop("URIOfTheProduct", "urn:test:product:big")] + [_prop(f"P{i}", "x" * 40) for i in range(count)]
    sms = [
        t.Submodel(id="urn:test:sm:big", id_short="AINAMEPLATE", submodel_elements=props),
        t.Submodel(id="urn:test:sm:ds", id_short="AIDataset", submodel_elements=[_prop("URIOfTheProduct", "urn:test:dataset:1")]),
    ]
    shell = t.AssetAdministrationShell(id="urn:test:shell:big", asset_information=t.AssetInformation(asset_kind=t.AssetKind.INSTANCE))
    env = t.Environment(asset_administration_shells=[shell], submodels=sms)
    path = tmp_path / "big.aasx"
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", CT)
        z.writestr("_rels/.rels", _rels(PREFIX + "aasx-origin", "/aasx/aasx-origin"))
        z.writestr("aasx/aasx-origin", "")
        z.writestr("aasx/_rels/aasx-origin.rels", _rels(PREFIX + "aas-spec", "/aasx/data.json"))
        z.writestr("aasx/data.json", json.dumps(jsz.to_jsonable(env)))
    return str(path)


def test_AASX_올리기_응답에_읽은_AAS_구조가_파일_내용_그대로_실리고_서버_값은_없다(api, tmp_path):
    build, _ = api
    c = build(Spy())
    path = _make_aasx(tmp_path)
    r = _upload(c, path)
    assert r.status_code == 201
    env = r.json()["environment"]
    assert set(env) == {"assetAdministrationShells", "submodels", "conceptDescriptions"}
    assert [s["id"] for s in env["assetAdministrationShells"]] == ["urn:test:shell:1"]
    assert [s["idShort"] for s in env["submodels"]] == ["AINAMEPLATE", "AIDataset"]
    nameplate = env["submodels"][0]["submodelElements"]
    assert [e["idShort"] for e in nameplate] == ["URIOfTheProduct", "Details"]
    assert nameplate[0]["modelType"] == "Property" and nameplate[0]["value"] == "urn:test:product:1"
    assert "environment_omitted" not in r.json()
    assert str(tmp_path) not in r.text and "bkt" not in r.text and "postgresql" not in r.text  # 서버 경로 · 설정 값 없음


def test_큰_AASX도_상한_안이면_구조가_통째로_오고_응답_상한을_넘는_구조는_싣지_않되_올리기는_된다(api, tmp_path):
    build, settings = api
    c = build(Spy())
    path = _make_big_aasx(tmp_path, 3000)
    raw = os.path.getsize(path)
    r = _upload(c, path)
    assert r.status_code == 201
    props = r.json()["environment"]["submodels"][0]["submodelElements"]
    assert len(props) == 3001 and len(r.content) > raw * 5  # 압축되어 작은 파일이 풀리면 크다
    # 상한을 파일 크기보다 조금 크게 두면(파일은 통과) 구조는 응답 상한을 넘어 빠지고 까닭만 온다
    main._state["settings"] = dataclasses.replace(settings, aasx_max_bytes=raw + 1000)
    spy = Spy()
    r = _upload(build(spy), path)
    assert r.status_code == 201 and len(r.content) < raw + 1000 + 2000
    body = r.json()
    assert body["environment"] is None and body["environment_omitted"] == "too_large"
    assert body["shell_id"] == "urn:test:shell:big" and len(spy.uploads) == 1  # 미리 보기 줄 · 저장소 올리기는 그대로


@pytest.mark.parametrize("content,code,message", [
    (b"not a zip at all", "registration.aasx_invalid", "AASX 를 읽을 수 없습니다: zip 패키지가 아닙니다"),
    (None, "registration.dataset_missing", None),  # 구조는 읽히지만 데이터셋이 없는 AASX — 지금과 같은 거절
])
def test_잘못된_AASX는_지금과_같은_코드와_말로_거절하고_구조도_저장소도_없다(api, tmp_path, content, code, message):
    build, _ = api
    spy = Spy()
    c = build(spy)
    if content is None:
        r = _upload(c, _make_aasx(tmp_path, dataset=False))
    else:
        r = c.post("/aasx-uploads", content=content, headers={"X-Actor-User-Id": "7"})
    assert r.status_code == 422 and r.json()["error"]["code"] == code
    if message:
        assert r.json()["error"]["message"] == message
    assert "environment" not in r.json() and not spy.uploads and not spy.rows


@pytest.mark.parametrize("via", ["upload", "register"])
def test_데이터셋이_없는_AASX는_422이고_올리기도_등록도_저장소와_행을_건드리지_않는다(api, tmp_path, via):
    build, _ = api
    path = _make_aasx(tmp_path, dataset=False)
    spy = Spy(path)
    c = build(spy)
    r = _upload(c, path) if via == "upload" else c.post("/model-registrations", content=b"z", headers=HEADERS)
    assert (r.status_code, r.json()["error"]["code"]) == (422, "registration.dataset_missing")
    assert r.json()["error"]["retryable"] is False and "dataset_missing" in r.json()["error"]["message"]
    assert not spy.uploads and not spy.rows


def test_올린_sha로_등록하면_저장소에서_받아_행과_DE_준비까지_가고_실제_판_이름을_싣는다(api, tmp_path):
    # AASX 는 de 시험의 합성 AASX(deploy_engine_fixture.build_aasx)다. de 시험과 같은 길(올리기 → sha 로 등록)에서 명판 일곱 칸 ·
    # 데이터셋 행이 PoC jsonb 와 같은 꼴로 행 쓰기에 넘어가는지도 본다 - de 시험 준비물이 깨지면 엔진 없이 여기서 잡는다.
    build, _ = api
    spy = Spy()
    c = build(spy)
    up = _upload(c, fx.build_aasx(tmp_path / "a.aasx", shell_id="urn:t:shell:1", version="7", revision="2")).json()
    sha = up["aasx_sha256"]
    assert (up["version_label"], up["skipped"]) == ("7.2", [])
    headers = {k: v for k, v in HEADERS.items() if k != "X-Hub-Instance-Key"} | {"X-Aasx-Sha256": sha}
    r = c.post("/model-registrations", content=b"zipbytes", headers=headers)
    assert r.status_code == 201 and spy.fetched == 0 and spy.downloads == 1  # Hub 는 부르지 않는다
    assert r.json()["dataset"]["version"] == "1.0-abc" and r.json()["prepare"] == {"job_id": 9, "status": "queued"}
    kw = spy.rows[0]
    assert (kw["aas_identifier"], kw["aas_version_label"]) == ("urn:t:shell:1", "7.2") and f"sha256/{sha}" in spy.uploads
    cols = kw["columns"]
    assert len(cols) == 7 and cols["inputs"] == fx.INPUTS
    assert cols["details"] == fx.DETAILS | {"_registry": {"python_version": {"value": "3.12", "source": "screen"},
                                                          "aasx_source": "upload", "aasx_sha256": sha, "hub_attachments": None}}  # 0161: 출처 셋도 남는다
    assert cols["outputs"] == {"Dimension1": {"Size": "1", "Result": {"en": "machine_failure: Machine failure 예측(0/1)"}}}
    assert cols["contact_information"] == cols["kind_of_learning"] == cols["training_results"] == {}
    rows = kw["dataset"]
    assert rows.product_aas_identifier == fx.DATASET_URI and rows.problem == "classification"
    assert rows.labeled["Classification"]["Labels"] == {"Label0": {"ClassName": "0"}, "Label1": {"ClassName": "1"}}
    assert rows.labeled["_registry"] == {"problem": "classification", "label_names_source": "none"}  # ClassName "0" · "1" 은 「숫자:이름」 꼴이 아님
    assert rows.metadata["TargetVariable"] == fx.OUTPUT_NAME


@pytest.mark.parametrize(
    "set_headers,drop",
    [
        ({}, "X-Hub-Instance-Key"),  # 둘 다 없음
        ({"X-Aasx-Sha256": "a" * 64}, None),  # 둘 다 있음
        ({"X-Aasx-Sha256": "A" * 64}, "X-Hub-Instance-Key"),  # 대문자
        ({"X-Aasx-Sha256": "a" * 63}, "X-Hub-Instance-Key"),  # 길이
    ],
)
def test_AASX_출처는_정확히_하나여야_하고_틀리면_400이며_어댑터를_부르지_않는다(api, tmp_path, set_headers, drop):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path))
    headers = {k: v for k, v in HEADERS.items() if k != drop} | set_headers
    r = build(spy).post("/model-registrations", content=b"z", headers=headers)
    assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.bad_request")
    assert spy.untouched()


def test_올리지_않은_sha는_404이고_받은_파일의_해시가_다르면_422이며_행을_쓰지_않는다(api, tmp_path):
    build, _ = api
    spy = Spy()
    c = build(spy)
    headers = {k: v for k, v in HEADERS.items() if k != "X-Hub-Instance-Key"}
    r = c.post("/model-registrations", content=b"z", headers=headers | {"X-Aasx-Sha256": "b" * 64})
    assert (r.status_code, r.json()["error"]["code"], r.json()["error"]["retryable"]) == (
        404, "registration.aasx_not_uploaded", False)
    spy.blobs["sha256/" + "c" * 64] = b"other"
    r = c.post("/model-registrations", content=b"z", headers=headers | {"X-Aasx-Sha256": "c" * 64})
    assert (r.status_code, r.json()["error"]["code"]) == (422, "registration.aasx_invalid")
    assert not spy.rows and not spy.uploads


def test_올리기_상한을_넘으면_413_빈_본문은_400이고_저장소를_부르지_않는다(api, tmp_path):
    build, settings = api
    main._state["settings"] = dataclasses.replace(settings, aasx_max_bytes=10)
    spy = Spy()
    c = build(spy)
    r = c.post("/aasx-uploads", content=b"x" * 11, headers={"X-Actor-User-Id": "7"})
    assert (r.status_code, r.json()["error"]["code"]) == (413, "registration.too_large")
    r = c.post("/aasx-uploads", content=b"", headers={"X-Actor-User-Id": "7"})
    assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.empty")
    assert spy.untouched()


def _read_api(api, rows=None, one=None):
    build, _ = api
    calls = []
    build(Spy())
    deps = main._state["deps"]
    main._state["deps"] = dataclasses.replace(
        deps,
        list_registrations=lambda limit: calls.append(limit) or (rows or []),
        get_registration=lambda vid: calls.append(vid) or one,
    )
    return TestClient(main.app), calls


def test_목록은_기본_50을_넘기고_items를_그대로_주며_limit_범위_밖은_400(api):
    client, calls = _read_api(api, rows=[{"ai_model_version_id": 3}, {"ai_model_version_id": 2}])
    r = client.get("/model-registrations", headers=HEADERS)
    assert r.status_code == 200 and r.json() == {"items": [{"ai_model_version_id": 3}, {"ai_model_version_id": 2}]}
    assert client.get("/model-registrations?limit=200", headers=HEADERS).status_code == 200
    assert calls == [50, 200]
    for bad in ("0", "201", "abc", "-1"):
        r = client.get(f"/model-registrations?limit={bad}", headers=HEADERS)
        assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.bad_request")
    assert client.get("/model-registrations").json()["error"]["code"] == "registration.bad_actor"
    assert calls == [50, 200]


def test_한_건은_있으면_200_없으면_404_번호가_틀리면_400(api):
    row = {"ai_model_version_id": 5, "name": "모델"}
    client, calls = _read_api(api, one=row)
    r = client.get("/model-registrations/5", headers=HEADERS)
    assert (r.status_code, r.json()) == (200, row) and calls == [5]
    for bad in ("0", "abc"):
        r = client.get(f"/model-registrations/{bad}", headers=HEADERS)
        assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.bad_request")
    client, _ = _read_api(api, one=None)
    r = client.get("/model-registrations/9", headers=HEADERS)
    assert r.status_code == 404
    assert r.json()["error"] == {"code": "registration.not_found", "message": "등록된 모델 판이 없다", "retryable": False}


class _Req:
    def __init__(self, **headers):
        self.headers = {k.lower().replace("_", "-"): v for k, v in headers.items()}


@pytest.mark.parametrize("source", ["mirror", "hub"])
def test_허브_키의_AASX_출처_갈래는_설정_mirror_hub_를_따른다(api, source):
    from app.register import AasxRef

    _, settings = api
    main._state["settings"] = dataclasses.replace(settings, hub_aasx_source=source)
    assert main._aasx_ref(_Req(x_hub_instance_key="42")) == AasxRef(source, "42")
    assert main._aasx_ref(_Req(x_aasx_sha256="a" * 64)) == AasxRef("upload", "a" * 64)  # 올리기 길은 설정과 상관없다


@pytest.mark.parametrize("key", ["inst-1", "0", "01", "-3", "4 2", "1" * 19])
def test_허브_키가_양의_정수가_아니면_400_bad_request_이고_어댑터를_부르지_않는다(api, tmp_path, key):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path))
    r = build(spy).post("/model-registrations", content=b"z", headers=HEADERS | {"X-Hub-Instance-Key": key})
    assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.bad_request")
    assert "양의 정수" in r.json()["error"]["message"] and spy.untouched()


def _inference_header(**change) -> str:
    obj = {"modality": {"value": "tabular", "source": "aas"},
           "output_target": {"value": "y", "source": "screen"},
           "output_dimensions": {"value": ["y", "prob_P"], "source": "screen"},
           "problem": {"value": "classification", "source": "aas"},
           "class_values": {"value": ["0", "1"], "source": "screen"}} | change
    return quote(json.dumps(obj), safe="")


def test_추론_머리글이_있으면_registry_와_annotation_타깃에_값이_실리고_AAS_칸은_그대로다(api, tmp_path):
    build, _ = api
    csv_text = "column_name,role,data_type\nx,X,float\n"  # Y 행이 없어 첨부는 타깃을 주지 못한다
    spy, plain = Spy(_aasx_with_dataset(tmp_path, csv_text)), Spy(_aasx_with_dataset(tmp_path, csv_text))
    r = build(spy).post("/model-registrations", content=b"z", headers=HEADERS | {"X-Inference-Fields": _inference_header()})
    assert r.status_code == 201
    build(plain).post("/model-registrations", content=b"z", headers=HEADERS)
    kw, old = spy.rows[0], plain.rows[0]
    reg = kw["columns"]["details"]["_registry"]
    assert reg["python_version"] == {"value": "3.12", "source": "screen"}
    assert reg["modality"] == {"value": "tabular", "source": "aas"}
    assert reg["output_dimensions"] == {"value": [{"name": "y", "size": None}, {"name": "prob_P", "size": None}], "source": "screen"}
    assert {k: v for k, v in kw["columns"]["details"].items() if k != "_registry"} == \
        {k: v for k, v in old["columns"]["details"].items() if k != "_registry"}
    assert kw["columns"]["inputs"] == old["columns"]["inputs"] and kw["columns"]["outputs"] == old["columns"]["outputs"]
    assert reg["problem"] == {"value": "classification", "source": "aas"}
    assert reg["class_values"] == {"value": ["0", "1"], "source": "screen"}
    labeled = kw["dataset"].labeled["_registry"]
    assert labeled["annotation"]["target"] == {"column_name": "y", "source": "screen", "categories": ["0", "1"], "categories_source": "screen"}
    assert (labeled["problem"], labeled["problem_source"]) == ("classification", "aas")
    assert "annotation" not in old["dataset"].labeled["_registry"] or "source" not in old["dataset"].labeled["_registry"]["annotation"].get("target", {})


def test_추론_머리글이_있어도_첨부_표의_타깃이_이긴다(api, tmp_path):
    build, _ = api
    spy = Spy(_aasx_with_dataset(tmp_path, "column_name,role,data_type\nx,X,float\nlabel,Y,int\n"))
    build(spy).post("/model-registrations", content=b"z", headers=HEADERS | {"X-Inference-Fields": _inference_header()})
    assert spy.rows[0]["dataset"].labeled["_registry"]["annotation"]["target"]["column_name"] == "label"
    assert spy.rows[0]["columns"]["details"]["_registry"]["output_target"]["value"] == "y"  # 기록은 화면값 그대로


@pytest.mark.parametrize(
    "raw",
    [_inference_header(modality={"value": "SECRETWORD", "source": "aas"}), "SECRETWORD{", quote("[1]")],
)
def test_추론_머리글이_틀리면_400이고_값을_싣지_않으며_어댑터를_부르지_않는다(api, tmp_path, raw):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path))
    r = build(spy).post("/model-registrations", content=b"z", headers=HEADERS | {"X-Inference-Fields": raw})
    assert (r.status_code, r.json()["error"]["code"]) == (400, "registration.bad_request")
    assert "SECRETWORD" not in r.text
    assert spy.untouched()


def test_AAS에_Labeled가_없어도_화면값으로_만들어_행에_가고_task_type은_화면_A4_값이다(api, tmp_path):
    build, _ = api
    plain, spy = Spy(_make_aasx(tmp_path)), Spy(_make_aasx(tmp_path))
    build(plain).post("/model-registrations", content=b"z", headers=HEADERS)
    assert plain.rows[0]["dataset"].labeled is None
    hdr = _inference_header(problem={"value": "regression", "source": "screen"}, class_values={"value": [], "source": "aas"})
    assert build(spy).post("/model-registrations", content=b"z", headers=HEADERS | {"X-Inference-Fields": hdr}).status_code == 201
    rows = spy.rows[0]["dataset"]
    assert rows.labeled == {"_registry": {"problem": "regression", "problem_source": "screen", "problem_aas": None,
                                          "annotation": {"target": {"column_name": "y", "source": "screen"}}}}
    assert plain.rows[0]["dataset"].task_type != "regression"  # 화면값이 없으면 AAS 가 준 대로
    assert rows.task_type == "regression" == rows.labeled["_registry"]["problem"]  # 목록 배지(task_type)와 엔진(_registry.problem)이 한 값
    assert spy.rows[0]["columns"]["details"]["_registry"]["class_values"] == {"value": [], "source": "aas"}


def _bundle_zip(tmp_path, entries: int) -> bytes:
    path = tmp_path / f"bundle-{entries}.zip"
    with zipfile.ZipFile(path, "w") as z:
        for i in range(entries):
            z.writestr(f"f/{i}", b"")
    return path.read_bytes()


def test_묶음_항목이_상한을_넘으면_422_이고_Hub_저장소_행을_건드리지_않으며_poc_꼴_묶음은_그대로_등록된다(api, tmp_path, monkeypatch):
    """0117 ⑤: 기준 입력 읽기가 부를 때마다 목차 전체를 풀므로 항목 수를 등록 때 막는다. zip 이 아닌 묶음은 지금처럼 지난다(다른 시험).
    상한 값(10,000)은 따로 단언하고, 길은 작은 상한을 끼워 빠르게 본다."""
    from app import register

    assert register.BUNDLE_MAX_ENTRIES == 10_000
    monkeypatch.setattr(register, "BUNDLE_MAX_ENTRIES", 5)
    build, settings = api
    main._state["settings"] = dataclasses.replace(settings, max_bytes=100_000)  # 이 파일의 기본 상한 100 바이트는 묶음 zip 에 작다
    spy = Spy(_make_aasx(tmp_path))
    r = build(spy).post("/model-registrations", content=_bundle_zip(tmp_path, 6), headers=HEADERS)
    err = r.json()["error"]
    assert (r.status_code, err["code"]) == (422, "registration.bundle_too_many_entries")
    assert spy.untouched()
    ok = build(spy).post("/model-registrations", content=_bundle_zip(tmp_path, 4), headers=HEADERS)  # poc 묶음은 항목 4개
    assert ok.status_code == 201 and len(spy.rows) == 1


def test_없는_사용자의_등록은_저장소에_올리기_전에_403_이다(api, tmp_path):
    """0117 ⑤: 행 쓰기에서 403 이 나면 이미 올린 묶음이 남았다. 이제 Hub · 저장소 · 행 모두 안 건드린다."""
    build, _ = api
    spy = Spy(_make_aasx(tmp_path))
    r = build(spy).post("/model-registrations", content=b"zipbytes", headers={**HEADERS, "X-Actor-User-Id": "8"})
    assert (r.status_code, r.json()["error"]["code"]) == (403, "registration.unknown_actor")
    assert spy.untouched()
