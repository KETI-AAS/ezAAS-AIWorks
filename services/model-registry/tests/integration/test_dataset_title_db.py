"""데이터셋 제목(0296 · 사람 12-10 「2단계 제목 우선 · urn 은 작은 글자로 곁에」) 통합 시험 — 실제 PostgreSQL (pg 표시).
등록 2단계 제목은 새 모델 판 details._registry.dataset_title 에만 남는다. 읽기 길(모델 목록 · 상세 · 짝 · 데이터셋)은 name(저장된 이름)을
그대로 두고 제목을 따로 낸다. 짝 · 모델 줄은 그 모델 판의 제목, 데이터셋 줄은 지우지 않은 모델 중 가장 새 제목. 학습 결과 판은 이어받기가 제목을 옮긴다.
시험 자료의 urn · 제목은 지어낸 것이다."""
import dataclasses

import pytest

from app import catalog_view, db_catalog, db_training_dataset
from app.db import register_rows
from app.db_read import get_registration
from tests.integration.test_dataset_file_db import _file
from tests.integration.test_db import AAS_JSON, COLUMNS, _dataset, _ref
from tests.integration.test_train_register_db import _seed_run
from tests.integration.test_training_dataset_db import _link

pytestmark = pytest.mark.pg

URN = "urn:example:dataset:title-test:0001"


def _rows(product="urn:example:dataset:title-test:product"):
    return dataclasses.replace(_dataset(product=product), name=URN)


def _reg(db_url, actor_id, ident: str, title: str | None, *, model: str = "제목 모델", dataset=None, dataset_file=None):
    details = {**COLUMNS["details"], **({"_registry": {"dataset_title": title}} if title is not None else {})}
    return register_rows(
        db_url, actor_id=actor_id, bundle=_ref(f"m/{model}.zip", "b.zip", "a"), aasx=_ref(f"m/{ident}.aasx", "m.aasx", "b"),
        name=model, task_type="classification", product_aas_identifier=f"urn:example:model:{model}",
        columns={**COLUMNS, "details": details}, aas_identifier=ident, aas_version_label="1.0", aas_json=AAS_JSON,
        dataset=dataset or _rows(), dataset_file=dataset_file)


def _seen(db_url, version_id: int, ds: int) -> dict[str, tuple]:
    """여섯 읽기 길이 같은 데이터셋에 대해 내놓는 (이름, 제목)."""
    model = db_catalog.get_model(db_url, version_id)
    mid = model["model"]["ai_model_id"]
    item = next(catalog_view.model_item(r) for r in db_catalog.list_models(db_url, 50) if r["ai_model_id"] == mid)
    body = catalog_view.model_body(model, 10_000)
    pair_id = item["pair"]["aas_composition_id"]
    pair_line = next(catalog_view.pair_item(p) for p in db_catalog.list_pairs(db_url, 50) if p["aas_composition_id"] == pair_id)
    pair_one = catalog_view.pair_item(db_catalog.get_pair(db_url, pair_id)["pair"])
    ds_line = next(catalog_view.dataset_item(r) for r in db_catalog.list_datasets(db_url, 50) if r["ai_dataset_id"] == ds)
    ds_one = catalog_view.dataset_body(db_catalog.get_dataset(db_url, ds), 10_000)
    return {
        "모델 목록": (item["dataset"]["name"], item["dataset"]["title"]),
        "모델 상세": (body["dataset"]["name"], body["dataset"]["title"]),
        "짝 목록": (pair_line["dataset_name"], pair_line["dataset_title"]),
        "짝 하나": (pair_one["dataset_name"], pair_one["dataset_title"]),
        "데이터셋 목록": (ds_line["name"], ds_line["title"]),
        "데이터셋 상세": (ds_one["name"], ds_one["title"]),
    }


def test_제목을_준_등록은_여섯_읽기_길_모두에서_이름은_그대로_제목은_따로이고_저장된_이름은_바뀌지_않는다(db_url, conn, actor_id):
    ids = _reg(db_url, actor_id, "urn:example:aas:t1", "  지어낸 시험 데이터셋  ")
    seen = _seen(db_url, ids.ai_model_version_id, ids.ai_dataset_id)
    assert seen == dict.fromkeys(seen, (URN, "지어낸 시험 데이터셋")) and len(seen) == 6
    assert conn.execute("SELECT name FROM ai_dataset WHERE ai_dataset_id = %s", (ids.ai_dataset_id,)).fetchone()[0] == URN
    meta = conn.execute("SELECT metadata FROM dataset_version WHERE aid_id = %s", (ids.ai_dataset_id,)).fetchone()[0]
    assert "dataset_title" not in str(meta)  # 판 metadata 에는 넣지 않는다(판 다시 쓰기 판정 그대로)


def test_제목_없는_옛_등록과_공백_제목은_제목_칸이_None_이고_이름은_그대로다(db_url, conn, actor_id):
    old = _reg(db_url, actor_id, "urn:example:aas:t2", None)
    seen = _seen(db_url, old.ai_model_version_id, old.ai_dataset_id)
    assert seen == dict.fromkeys(seen, (URN, None))
    blank = _reg(db_url, actor_id, "urn:example:aas:t3", "   ", model="공백 모델", dataset=_rows("urn:example:dataset:title-test:blank"))
    seen = _seen(db_url, blank.ai_model_version_id, blank.ai_dataset_id)
    assert seen == dict.fromkeys(seen, (URN, None))


def test_같은_데이터셋을_다른_제목으로_다시_등록하면_데이터셋_줄은_가장_새_제목_짝_줄은_그_모델의_제목이고_판은_다시_쓴다(db_url, conn, actor_id):
    first = _reg(db_url, actor_id, "urn:example:aas:t4", "첫 제목", model="첫 모델")
    second = _reg(db_url, actor_id, "urn:example:aas:t5", "둘째 제목", model="둘째 모델")
    assert second.ai_dataset_id == first.ai_dataset_id and second.dataset_reused  # 같은 데이터셋 · 같은 판(제목이 판 다시 쓰기를 깨지 않음)
    assert second.aid_version_id == first.aid_version_id
    a = _seen(db_url, first.ai_model_version_id, first.ai_dataset_id)
    b = _seen(db_url, second.ai_model_version_id, second.ai_dataset_id)
    assert a["모델 목록"] == a["짝 하나"] == (URN, "첫 제목")  # 판마다 그 판의 제목
    assert b["모델 목록"] == b["짝 하나"] == (URN, "둘째 제목")
    assert a["데이터셋 상세"] == b["데이터셋 목록"] == (URN, "둘째 제목")  # 데이터셋 단위는 가장 새 제목
    conn.execute("UPDATE ai_model SET deleted_at = now() WHERE ai_model_id = %s", (second.ai_model_id,))
    assert _seen(db_url, first.ai_model_version_id, first.ai_dataset_id)["데이터셋 목록"] == (URN, "첫 제목")  # 지운 모델의 제목은 빠진다


def test_학습_결과_판은_그_학습이_쓴_데이터셋의_제목을_이어받고_3대째까지_간다(db_url, conn, actor_id):
    f = _file(db_url, actor_id, "e")
    parent = _reg(db_url, actor_id, "urn:example:aas:parent", "이어질 제목", model="바탕", dataset_file=f)
    chain = _link(db_url, actor_id, parent.ai_model_version_id, f)
    child = _reg(db_url, actor_id, "urn:example:aas:child", None, model="2대째", dataset=_rows("urn:example:dataset:title-test:train1"))
    run = _seed_run(conn, actor_id, parent.aas_composition_id, parent.ai_model_version_id, ready_id=chain["ai_ready_dataset_id"])
    got = db_training_dataset.inherit_from_train_run(db_url, run, child.ai_model_version_id)
    title = lambda vid: conn.execute("SELECT details -> '_registry' ->> 'dataset_title' FROM model_version WHERE ai_model_version_id = %s",
                                     (vid,)).fetchone()[0]
    assert title(child.ai_model_version_id) == "이어질 제목"
    assert _seen(db_url, child.ai_model_version_id, child.ai_dataset_id)["데이터셋 상세"] == (URN, "이어질 제목")
    third = _reg(db_url, actor_id, "urn:example:aas:third", None, model="3대째", dataset=_rows("urn:example:dataset:title-test:train2"))
    run2 = _seed_run(conn, actor_id, child.aas_composition_id, child.ai_model_version_id, ready_id=got["ai_ready_dataset_id"])
    db_training_dataset.inherit_from_train_run(db_url, run2, third.ai_model_version_id)
    assert title(third.ai_model_version_id) == "이어질 제목"
    names = conn.execute("SELECT DISTINCT name FROM ai_ready_dataset").fetchall()
    assert names == [("식각 데이터셋",)]  # 학습 데이터셋 이름(6단계 미리 고르기가 맞추는 칸)은 바꾸지 않는다


def test_제목_없는_판에서_학습해도_이어받기는_제목을_쓰지_않는다(db_url, conn, actor_id):
    f = _file(db_url, actor_id, "f")
    parent = _reg(db_url, actor_id, "urn:example:aas:p2", None, model="제목 없는 바탕", dataset_file=f)
    chain = _link(db_url, actor_id, parent.ai_model_version_id, f)
    child = _reg(db_url, actor_id, "urn:example:aas:c2", None, model="제목 없는 2대째", dataset=_rows("urn:example:dataset:title-test:train3"))
    run = _seed_run(conn, actor_id, parent.aas_composition_id, parent.ai_model_version_id, ready_id=chain["ai_ready_dataset_id"])
    db_training_dataset.inherit_from_train_run(db_url, run, child.ai_model_version_id)
    reg = conn.execute("SELECT details -> '_registry' FROM model_version WHERE ai_model_version_id = %s", (child.ai_model_version_id,)).fetchone()[0]
    assert "dataset_title" not in reg and reg["training_dataset"]["state"] == "linked"


def test_주소로_다시_연_등록_결과의_행도_그_판의_제목을_싣고_옛_행은_None(db_url, conn, actor_id):
    titled = _reg(db_url, actor_id, "urn:example:aas:row1", " 지어낸 행 제목 ", model="행 모델")
    old = _reg(db_url, actor_id, "urn:example:aas:row2", None, model="옛 행 모델", dataset=_rows("urn:example:dataset:title-test:row"))
    assert get_registration(db_url, titled.ai_model_version_id)["dataset"]["title"] == "지어낸 행 제목"
    assert get_registration(db_url, old.ai_model_version_id)["dataset"]["title"] is None
    assert get_registration(db_url, titled.ai_model_version_id)["dataset"]["name"] == URN  # 이름은 저장된 그대로
