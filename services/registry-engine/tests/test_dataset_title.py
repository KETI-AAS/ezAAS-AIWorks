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


def test_2단계_제목이_있으면_AAS_이름보다_앞서고_없으면_AAS_그대로():
    # 2026-12-06 결정: 등록 화면에서 사용자가 입력한 제목이 기준이다(AAS 에 이름이 있어도 제목이 앞선다).
    sm = _ai4i()
    sm["submodelElements"].append({"modelType": "Property", "idShort": "Name", "valueType": "xs:string", "value": "AI4I"})  # 맨 위 Name
    rows, _ = extract({"submodels": [sm]})
    assert rows.name == "AI4I"
    assert with_screen_title(rows, "화면 제목").name == "화면 제목" and rows.name == "AI4I"  # 제목이 앞선다 · 입력은 그대로
    assert with_screen_title(rows, "  ") is rows  # 제목이 비면 AAS 값 그대로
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


class _ExistingDatasetSpy(Spy):
    """이미 있던 데이터셋에 새 버전만 붙은 등록: 저장된 이름은 먼저 등록한 것이다."""

    def register_rows(self, db_url, **kw):
        return dataclasses.replace(super().register_rows(db_url, **kw), dataset_name="먼저 등록한 이름")


def test_이미_있던_데이터셋이면_적은_제목이_아니라_저장된_이름을_답한다(api, tmp_path):
    build, _ = api
    headers = {**HEADERS, "X-Dataset-Title": quote("이번에 적은 제목")}
    r = build(_ExistingDatasetSpy(_make_aasx(tmp_path))).post("/model-registrations", content=b"zipbytes", headers=headers)
    assert r.status_code == 201
    assert (r.json()["dataset"]["name"], r.json()["dataset"]["reused"]) == ("먼저 등록한 이름", False)
