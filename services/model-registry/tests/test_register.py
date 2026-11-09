# 가짜 저장소 · Hub · DB · DE 로 순서와 응답만 본다. 진짜 S3 · PG 는 못 본다.
# 진짜 DE 는 나중에 de 표시 시험이, 진짜 Hub 는 접속 정보가 온 뒤에 본다. AASX 읽기 · 명판 옮기기는 진짜 코드가 돈다.
import json
import shutil
import tempfile
import zipfile

import aas_core3.jsonization as jsz
import aas_core3.types as t
import pytest
from fastapi.testclient import TestClient

from app import main
from app.db import RegisteredIds
from app.de import PrepareResult
from app.hub import make_hub
from app.register import Deps
from app.settings import Settings
from tests.test_aasx import CT, _rels

PREFIX = "http://admin-shell.io/aasx/relationships/"
HEADERS = {
    "X-Actor-User-Id": "7",
    "X-Hub-Instance-Key": "inst-1",
    "X-Model-Name": "%EB%AA%A8%EB%8D%B8",
    "X-Task-Type": "classification",
    "X-Python-Version": "3.12",
}


def _prop(name: str, value: str) -> t.Property:
    return t.Property(id_short=name, value_type=t.DataTypeDefXSD.STRING, value=value)


def _make_aasx(tmp_path, nameplate_id_short: str = "AINAMEPLATE") -> str:
    details = t.SubmodelElementCollection(id_short="Details", value=[_prop("Framework", "torch")])
    uri = _prop("URIOfTheProduct", "urn:test:product:1")
    sm = t.Submodel(id="urn:test:sm:1", id_short=nameplate_id_short, submodel_elements=[uri, details])
    shell = t.AssetAdministrationShell(
        id="urn:test:shell:1",
        asset_information=t.AssetInformation(asset_kind=t.AssetKind.INSTANCE),
        administration=t.AdministrativeInformation(version="2", revision="1"),
    )
    env = t.Environment(asset_administration_shells=[shell], submodels=[sm])
    path = tmp_path / "src.aasx"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("[Content_Types].xml", CT)
        z.writestr("_rels/.rels", _rels(PREFIX + "aasx-origin", "/aasx/aasx-origin"))
        z.writestr("aasx/aasx-origin", "")
        z.writestr("aasx/_rels/aasx-origin.rels", _rels(PREFIX + "aas-spec", "/aasx/data.json"))
        z.writestr("aasx/data.json", json.dumps(jsz.to_jsonable(env)))
    return str(path)


class Spy:
    def __init__(self, aasx_path=None, prepare=None):
        self.aasx_path, self.fetched, self.uploads, self.rows, self.dirs = aasx_path, 0, {}, [], []
        self.prepare_result = prepare or PrepareResult(True, 202, {"job_id": 9, "status": "queued"}, None)

    def fetch_aasx(self, key, dest_dir):
        self.fetched += 1
        self.dirs.append(dest_dir)
        return shutil.copy(self.aasx_path, dest_dir)

    def exists(self, key):
        return key in self.uploads

    def upload(self, path, key, content_type):
        self.uploads[key] = content_type

    def register_rows(self, db_url, **kw):
        self.rows.append(kw)
        return RegisteredIds(1, 2, 3, 4, 5, 6)

    def prepare(self, version_id, actor):
        return self.prepare_result

    def untouched(self):
        return self.fetched == 0 and not self.uploads and not self.rows


@pytest.fixture
def api(monkeypatch):
    main._state.clear()
    settings = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 100)
    main._state["settings"] = settings

    def build(spy, hub=None):
        main._state["deps"] = Deps(spy, hub or spy, spy.register_rows, spy.prepare, "postgresql://x", "bkt")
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
    assert len(kw["columns"]) == 7
    details = kw["columns"]["details"]
    assert details["_registry"] == {"python_version": {"value": "3.12", "source": "screen"}}
    assert details["Framework"] == "torch"
    assert len(spy.uploads) == 2 and all(k.startswith("sha256/") for k in spy.uploads)
    assert kw["dataset"] is None  # 이 AASX 에는 데이터셋이 없다 - 등록은 계속되고 알림 낱말만 남는다
    assert body["dataset"] == {"ai_dataset_id": None, "aid_version_id": None, "reused": None,
                               "notes": ["dataset_missing"]}


def test_Hub_미설정이면_503이고_올리지도_행을_쓰지도_않는다(api, tmp_path):
    build, settings = api
    spy = Spy(_make_aasx(tmp_path))
    r = build(spy, hub=make_hub(settings)).post("/model-registrations", content=b"z", headers=HEADERS)
    assert (r.status_code, r.json()["error"]["code"]) == (503, "registration.hub_not_configured")
    assert spy.untouched()


def test_명판이_없는_AASX는_422이고_올리지도_행을_쓰지도_않는다(api, tmp_path):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path, nameplate_id_short="Other"))
    r = build(spy).post("/model-registrations", content=b"z", headers=HEADERS)
    assert (r.status_code, r.json()["error"]["code"]) == (422, "registration.nameplate_missing")
    assert not spy.uploads and not spy.rows


def test_DE에_닿지_못해도_행은_남고_201에_prepare_error가_실린다(api, tmp_path):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path), prepare=PrepareResult(False, None, None, "registration.de_unreachable"))
    r = build(spy).post("/model-registrations", content=b"z", headers=HEADERS)
    assert r.status_code == 201
    assert r.json()["prepare"] is None
    assert r.json()["prepare_error"] == {"code": "registration.de_unreachable", "status": None}
    assert len(spy.rows) == 1


def test_다시_부르기는_DE_202를_그대로_주고_닿지_못하면_503_Retry_After(api, tmp_path):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path))
    c = build(spy)
    r = c.post("/model-registrations/2/prepare", headers={"X-Actor-User-Id": "7"})
    assert (r.status_code, r.json()) == (202, {"job_id": 9, "status": "queued"})
    spy.prepare_result = PrepareResult(False, None, None, "registration.de_unreachable")
    r = c.post("/model-registrations/2/prepare", headers={"X-Actor-User-Id": "7"})
    assert (r.status_code, r.json()["error"]["code"]) == (503, "registration.de_unreachable")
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


def _aasx_with_dataset(tmp_path, csv_text, file_value="/aasx/suppl/a.csv"):
    base = _make_aasx(tmp_path)
    with zipfile.ZipFile(base) as z:
        env = json.loads(z.read("aasx/data.json"))
    file_el = t.File(id_short="AnnotationFile", content_type="text/csv", value=file_value)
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
        dst.writestr("aasx/suppl/a.csv", csv_text)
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
