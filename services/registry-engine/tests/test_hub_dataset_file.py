# 카드 0360: 고른 Instance 의 AASX 에서 데이터 표 꺼내기. 진짜 Hub 에 닿지 않는다 — 시험 AASX 를 주는 대역(Spy)만 쓴다.
import io

import openpyxl
import pytest
from fastapi.testclient import TestClient

from app import hub_dataset, main
from app.register import Deps
from app.settings import Settings
from tests.test_register import Spy, _aasx_with_dataset, _cols

H = {"X-Actor-User-Id": "7"}
DATA = "temp,speed,label\n1,2,0\n3,4,1\n"
GUIDE = "column_name,role,data_type\ntemp,X,float\nlabel,Y,int\n"
U = "0123456789abcdef0123456789abcdef"


def _xlsx(rows) -> bytes:
    book, out = openpyxl.Workbook(), io.BytesIO()
    for row in rows:
        book.active.append(row)
    book.save(out)
    return out.getvalue()


@pytest.fixture
def call(tmp_path):
    def go(content, *, source="hub", path="/hub-instances/5/dataset-file", cols=None, **kw):
        src = _aasx_with_dataset(tmp_path, content, **kw)
        spy = Spy(src)
        main._state.clear()
        main._state["deps"] = Deps(None, spy, None, None, "postgresql://x", "bkt", None,
                                   hub_environment_columns=lambda key, include_deleted=False: cols or _cols(src))
        main._state["settings"] = Settings("http://s3", "ak", "sk", "r", "bkt", "postgresql://x", "http://de", "", 1,
                                           aasx_max_bytes=10_000_000, hub_aasx_source=source)
        return TestClient(main.app).get(path, headers=H), spy

    yield go
    main._state.clear()


def test_데이터_표면_파일을_그대로_주고_Hub_앞붙이를_뗀_이름을_준다(call):
    r, spy = call(DATA, file_value=f"/aas_files/aas/5/{U}_data.csv", member=f"aasx/files/{U}_data.csv")
    assert r.status_code == 200 and r.content == DATA.encode() and spy.fetched == 1
    assert 'filename="data.csv"' in r.headers["content-disposition"]


@pytest.mark.parametrize("guide", [GUIDE, "Column_Name,role\ntemp,X\n"])
def test_열_설명표는_필수_칸이_덜_있어도_데이터셋으로_주지_않는다(call, guide):
    r, _ = call(guide)
    assert r.json() == {"state": "no_table", "names": []}


def test_엑셀도_내용으로_가른다():
    assert hub_dataset.is_data_table(_xlsx([["temp", "label"], [1, 0]]))
    assert not hub_dataset.is_data_table(_xlsx([["안내"], ["column_name", "role", "data_type"], ["temp", "X", "float"]]))
    assert not hub_dataset.is_data_table(b"PK\x03\x04broken") and not hub_dataset.is_data_table(b"\xff\xfe\x00")
    assert not hub_dataset.is_data_table(b"just one line,with comma") and not hub_dataset.is_data_table(b"a\n1\n")


def test_mirror_면_Hub_에_닿지_않고_까닭만_말한다(call):
    r, spy = call(DATA, source="mirror")
    assert r.json() == {"state": "not_connected", "names": []} and spy.fetched == 0


def test_표가_아닌_첨부만_있으면_Hub_에_닿지_않는다(call):
    r, spy = call(DATA, file_value="/aasx/suppl/a.py", member="aasx/suppl/a.py")
    assert r.json()["state"] == "none" and spy.fetched == 0


def test_데이터_표가_여럿이면_이름을_주고_고른_것을_준다(monkeypatch):
    files = {"p/a.csv": DATA.encode(), "p/b.csv": DATA.encode(), "p/guide.csv": GUIDE.encode()}
    monkeypatch.setattr(hub_dataset, "_mirror_columns", lambda deps, key: ([], [], [], "N", "instance"))
    monkeypatch.setattr(hub_dataset, "file_paths", lambda env, ids: list(files))
    monkeypatch.setattr(hub_dataset, "_hub_attachments", lambda deps, key, tmp, paths: (files, {}))
    deps = Deps(None, None, None, None, "postgresql://x", "bkt", None)
    got = hub_dataset.find(deps, "5", source="hub")
    assert (got.state, got.names, got.data) == ("choose", ("a.csv", "b.csv"), None)
    assert hub_dataset.find(deps, "5", source="hub", name="b.csv").data == DATA.encode()
    with pytest.raises(hub_dataset.RegistrationError) as e:
        hub_dataset.find(deps, "5", source="hub", name="guide.csv")
    assert e.value.code == "registration.dataset_file_not_found"


def test_잘못된_키는_400이다(call):
    r, spy = call(DATA, path="/hub-instances/0/dataset-file")
    assert r.status_code == 400 and spy.fetched == 0


CP949_DATA = "온도,속도,라벨\n1,2,0\n3,4,1\n".encode("cp949")
CP949_GUIDE = "column_name,role,data_type\n온도,X,float\n라벨,Y,int\n".encode("cp949")


@pytest.mark.parametrize("files, missed, state", [
    ({"p/d.csv": CP949_DATA}, {}, "not_utf8"),
    ({"p/d.csv": CP949_DATA}, {"not_in_hub_aasx": 1}, "not_utf8"),
    ({"p/g.csv": CP949_GUIDE}, {}, "no_table"),
    ({"p/d.csv": b"\xff\xfe\x00"}, {}, "no_table"),
    ({}, {"not_in_hub_aasx": 1}, "not_extracted"),
    ({"p/g.csv": GUIDE.encode()}, {"ambiguous_name": 1}, "not_extracted"),
    ({"p/g.csv": GUIDE.encode()}, {}, "no_table"),
])
def test_데이터_표를_못_주는_까닭을_가른다(monkeypatch, files, missed, state):
    monkeypatch.setattr(hub_dataset, "_mirror_columns", lambda deps, key: ([], [], [], "N", "instance"))
    monkeypatch.setattr(hub_dataset, "file_paths", lambda env, ids: ["p/d.csv"])
    monkeypatch.setattr(hub_dataset, "_hub_attachments", lambda deps, key, tmp, paths: (files, missed))
    got = hub_dataset.find(Deps(None, None, None, None, "postgresql://x", "bkt", None), "5", source="hub")
    assert (got.state, got.names, got.data) == (state, (), None)


def test_AASX_안에_그_파일이_없으면_못_찾았다고_답한다(call):
    r, spy = call(DATA, file_value="/aasx/files/other.csv", member="aasx/files/data.csv")
    assert r.json() == {"state": "not_extracted", "names": []} and spy.fetched == 1
