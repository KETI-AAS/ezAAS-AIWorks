# 카드 registry 0172 ①: AAS 에 데이터셋 이름이 없을 때만 등록 2단계 제목(X-Dataset-Title · 선택)이 새 데이터셋 이름이 된다.
# 머리글이 없으면 지금과 같다(옛 요청 그대로 통과). 값은 X-Model-Name 과 같이 UTF-8 퍼센트 인코딩.
import dataclasses
from urllib.parse import quote

import pytest

from app.dataset import aas_name_missing, extract, with_screen_title
from tests.test_dataset import _ai4i
from tests.test_register import HEADERS, Spy, _make_aasx, api  # noqa: F401  (api: 픽스처)

PRODUCT = "urn:example:dataset:ai4i"


@pytest.mark.parametrize("name", ["Null", "null", "None", "", "   ", "-", "--", "N/A", "undefined", None, PRODUCT])
def test_빈_자리_글이면_이름이_없는_것(name):
    assert aas_name_missing(name, PRODUCT)


@pytest.mark.parametrize("name", ["AI4I", "Nullable set", "AI4I 2020", "베어링"])
def test_진짜_이름이면_있는_것(name):
    assert not aas_name_missing(name, PRODUCT)


def test_이름이_있으면_AAS_그대로_없으면_2단계_제목():
    sm = _ai4i()
    sm["submodelElements"].append({"modelType": "Property", "idShort": "Name", "valueType": "xs:string", "value": "AI4I"})  # 맨 위 Name
    rows, _ = extract({"submodels": [sm]})
    assert rows.name == "AI4I"
    assert with_screen_title(rows, "화면 제목") is rows  # AAS 값이 있으면 그대로
    null = dataclasses.replace(rows, name="Null")
    titled = with_screen_title(null, "  베어링 진동 2024  ")
    assert titled.name == "베어링 진동 2024" and null.name == "Null"  # 입력은 고치지 않는다
    assert with_screen_title(null, None) is null and with_screen_title(null, "  ") is null  # 제목 없으면 그대로


def test_머리글이_있고_AAS_이름이_없으면_한글_제목이_저장_이름_응답_이름(api, tmp_path):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path))  # 이 AAS 의 데이터셋 Name 은 비어 extract 가 제품 주소를 넣는다
    headers = {**HEADERS, "X-Dataset-Title": quote("베어링 진동 데이터")}
    r = build(spy).post("/model-registrations", content=b"zipbytes", headers=headers)
    assert r.status_code == 201
    assert spy.rows[0]["dataset"].name == "베어링 진동 데이터"
    assert r.json()["dataset"]["name"] == "베어링 진동 데이터"


def test_머리글이_없으면_지금과_같다(api, tmp_path):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path))
    r = build(spy).post("/model-registrations", content=b"zipbytes", headers=HEADERS)
    assert r.status_code == 201
    assert spy.rows[0]["dataset"].name == "urn:test:dataset:1" and r.json()["dataset"]["name"] == "urn:test:dataset:1"


# 0296: 제목은 늘 모델 판 details._registry.dataset_title 에 남고(AAS 이름이 있어도) 응답 dataset.title 로 돌아온다. 저장 이름 규칙은 위 그대로.
def test_with_dataset_title_은_trim_한_제목을_details_에만_더하고_다른_값은_두며_빈_제목이면_그대로():
    from app.register import with_dataset_title
    cols = {"details": {"note": "x", "_registry": {"dataset_screen": {"detail_type": "표"}}}, "inputs": []}
    got = with_dataset_title(cols, "  지어낸 제목  ")
    assert got["details"] == {"note": "x", "_registry": {"dataset_screen": {"detail_type": "표"}, "dataset_title": "지어낸 제목"}}
    assert cols["details"]["_registry"] == {"dataset_screen": {"detail_type": "표"}}  # 입력은 고치지 않는다
    assert with_dataset_title(cols, None) is cols and with_dataset_title(cols, "   ") is cols


def test_제목은_판_details_와_응답_title_에_trim_해_남는다(api, tmp_path):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path))
    headers = {**HEADERS, "X-Dataset-Title": quote("  지어낸 시험 데이터  ")}
    r = build(spy).post("/model-registrations", content=b"zipbytes", headers=headers)
    assert r.status_code == 201
    assert spy.rows[0]["columns"]["details"]["_registry"]["dataset_title"] == "지어낸 시험 데이터"
    assert r.json()["dataset"]["title"] == "지어낸 시험 데이터"


def test_머리글이_없으면_응답_title_은_None_이고_details_에_제목_칸이_없다(api, tmp_path):
    build, _ = api
    spy = Spy(_make_aasx(tmp_path))
    r = build(spy).post("/model-registrations", content=b"zipbytes", headers=HEADERS)
    assert r.status_code == 201 and r.json()["dataset"]["title"] is None
    assert "dataset_title" not in (spy.rows[0]["columns"]["details"].get("_registry") or {})


def test_읽기_줄에_제목_칸이_없거나_공백이면_title_은_None():
    from app.catalog_view import _title
    assert [_title(v) for v in (None, "", "  ", 3, " 지어낸 제목 ")] == [None, None, None, None, "지어낸 제목"]
