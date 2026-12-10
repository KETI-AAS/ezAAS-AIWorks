"""데이터셋 줄의 출처(0297 · walk 발견 p) 통합 시험 — 실제 PostgreSQL (pg 표시).
학습 결과 등록은 엔진 AAS 의 데이터셋 urn(urn:aiworks:ai-ready-dataset:…)으로 새 ai_dataset 을 만들고, 화면 이름 · 제목은 원래 데이터셋과 같아진다.
읽기 길(데이터셋 목록 · 상세)은 줄마다 origin 을 낸다: 그 데이터셋 판에 묶인 모델 판이 학습 결과면 trained(학습 · 모델 · 원본 데이터셋), 아니면 uploaded.
이 시험이 못 보는 것: 실제 엔진이 쓰는 urn · 판 이름(여기서는 엔진 꼴을 흉내 낸 지어낸 글) · 학습 결과 등록 경로 전체(train_register 시험이 본다).
학습 표(train_run · train_result)는 엔진 것이라 SQL 로 직접 넣는다. 시험 자료의 이름 · urn 은 지어낸 것이다."""
import dataclasses

import pytest

from app import catalog_view, db_catalog, db_training_dataset
from app.db import register_rows
from tests.integration.test_dataset_file_db import _file
from tests.integration.test_db import AAS_JSON, COLUMNS, _dataset, _ref
from tests.integration.test_train_register_db import _seed_run
from tests.integration.test_training_dataset_db import _link

pytestmark = pytest.mark.pg

NAME = "지어낸 출처 시험 데이터셋"


def _reg(db_url, actor_id, ident: str, model: str, product: str, *, dataset_file=None):
    return register_rows(
        db_url, actor_id=actor_id, bundle=_ref(f"m/{model}.zip", "b.zip", "a"), aasx=_ref(f"m/{ident}.aasx", "m.aasx", "b"),
        name=model, task_type="classification", product_aas_identifier=f"urn:example:model:{model}", columns=COLUMNS,
        aas_identifier=ident, aas_version_label="1.0", aas_json=AAS_JSON,
        dataset=dataclasses.replace(_dataset(product=product), name=NAME), dataset_file=dataset_file)


def _result(conn, run: int, produced_version: int) -> None:
    conn.execute("INSERT INTO train_result (train_run_id, produced_model_version_id, input_data_hash, routine_version, input_contract, provenance)"
                 " VALUES (%s, %s, %s, 'r1', '{}'::jsonb, 'real')", (run, produced_version, "d" * 64))


def _train(db_url, conn, actor_id, base, *, ready_id: int, model: str):
    """base 판에서 학습 한 번 → 결과 등록(엔진 꼴 urn) → train_result → 이어받기. (학습 번호, 결과 등록 번호, 이어받은 사슬)."""
    run = _seed_run(conn, actor_id, base.aas_composition_id, base.ai_model_version_id, ready_id=ready_id)
    child = _reg(db_url, actor_id, f"urn:example:aas:{model}", model, f"urn:aiworks:ai-ready-dataset:{ready_id}:abcdef012345")
    _result(conn, run, child.ai_model_version_id)
    chain = db_training_dataset.inherit_from_train_run(db_url, run, child.ai_model_version_id)
    return run, child, chain


def _origins(db_url) -> dict[int, dict]:
    """목록 줄과 상세가 같은 origin 을 내는지 보고, 데이터셋 번호 → (origin, product)."""
    lines = {r["ai_dataset_id"]: catalog_view.dataset_item(r) for r in db_catalog.list_datasets(db_url, 50)}
    for ds, line in lines.items():
        one = catalog_view.dataset_body(db_catalog.get_dataset(db_url, ds), 10_000)
        assert one["origin"] == line["origin"], ds
        # 맞대기: 학습 결과 줄은 엔진 urn 머리, 올린 줄은 아니다(출처는 urn 글이 아니라 판 묶기에서 나온다)
        assert line["product_aas_identifier"].startswith("urn:aiworks:") == (line["origin"]["kind"] == "trained"), ds
    return {ds: line["origin"] for ds, line in lines.items()}


def _runs(origin: dict) -> list[tuple]:
    return [(r["train_run_id"], r["model_name"]) for r in origin["runs"]]


@pytest.fixture
def base(db_url, actor_id):
    f = _file(db_url, actor_id, "e")
    ids = _reg(db_url, actor_id, "urn:example:aas:base", "바탕 모델", "urn:example:dataset:origin:base", dataset_file=f)
    return ids, _link(db_url, actor_id, ids.ai_model_version_id, f)


def test_학습_결과_등록은_새_데이터셋_줄이_되고_그_줄만_학습_데이터로_원래_줄은_올린_데이터다(db_url, conn, actor_id, base):
    ids, chain = base
    assert _origins(db_url) == {ids.ai_dataset_id: {"kind": "uploaded"}}
    run, child, _ = _train(db_url, conn, actor_id, ids, ready_id=chain["ai_ready_dataset_id"], model="학습 1 모델")
    assert child.ai_dataset_id != ids.ai_dataset_id  # 두 줄은 서로 다른 ai_dataset 행
    got = _origins(db_url)
    assert got[ids.ai_dataset_id] == {"kind": "uploaded"}
    assert got[child.ai_dataset_id] == {"kind": "trained", "source_dataset_id": ids.ai_dataset_id, "runs": [
        {"train_run_id": run, "ai_model_id": child.ai_model_id, "model_name": "학습 1 모델", "ai_model_version_id": child.ai_model_version_id}]}


def test_같은_바탕_판에서_두_번_학습하면_학습_데이터_한_줄에_학습_둘이_모인다(db_url, conn, actor_id, base):
    ids, chain = base
    run1, child1, _ = _train(db_url, conn, actor_id, ids, ready_id=chain["ai_ready_dataset_id"], model="학습 1 모델")
    run2, child2, _ = _train(db_url, conn, actor_id, ids, ready_id=chain["ai_ready_dataset_id"], model="학습 2 모델")
    assert child2.ai_dataset_id == child1.ai_dataset_id  # 같은 학습 데이터 → 같은 urn → 같은 줄
    got = _origins(db_url)
    assert len(got) == 2
    assert _runs(got[child1.ai_dataset_id]) == [(run1, "학습 1 모델"), (run2, "학습 2 모델")]
    assert got[child1.ai_dataset_id]["source_dataset_id"] == ids.ai_dataset_id


def test_결과_판에서_이어_학습하면_새_줄이_생기고_원본은_앞_학습_데이터다(db_url, conn, actor_id, base):
    ids, chain = base
    _, child1, inherited = _train(db_url, conn, actor_id, ids, ready_id=chain["ai_ready_dataset_id"], model="학습 1 모델")
    run2, child2, _ = _train(db_url, conn, actor_id, child1, ready_id=inherited["ai_ready_dataset_id"], model="이어 학습 모델")
    assert len({ids.ai_dataset_id, child1.ai_dataset_id, child2.ai_dataset_id}) == 3  # N 번 이어 학습 → N+1 줄
    got = _origins(db_url)
    assert got[ids.ai_dataset_id] == {"kind": "uploaded"}
    assert _runs(got[child2.ai_dataset_id]) == [(run2, "이어 학습 모델")]
    assert got[child2.ai_dataset_id]["source_dataset_id"] == child1.ai_dataset_id


def test_학습_모델을_지워도_학습_데이터로_남고_모델_이름만_비운다(db_url, conn, actor_id, base):
    ids, chain = base
    run, child, _ = _train(db_url, conn, actor_id, ids, ready_id=chain["ai_ready_dataset_id"], model="지울 학습 모델")
    conn.execute("UPDATE ai_model SET deleted_at = now() WHERE ai_model_id = %s", (child.ai_model_id,))
    got = _origins(db_url)
    assert got[child.ai_dataset_id]["kind"] == "trained" and _runs(got[child.ai_dataset_id]) == [(run, None)]


def test_데이터셋_판으로_한_학습은_원본을_그_판의_데이터셋으로_찾는다(db_url, conn, actor_id, base):
    ids, _ = base
    run = _seed_run(conn, actor_id, ids.aas_composition_id, ids.ai_model_version_id, aid_version_id=ids.aid_version_id)
    child = _reg(db_url, actor_id, "urn:example:aas:aid-train", "판 학습 모델", f"urn:aiworks:train-run:{run}:t:dataset")
    _result(conn, run, child.ai_model_version_id)
    got = _origins(db_url)
    assert got[child.ai_dataset_id]["source_dataset_id"] == ids.ai_dataset_id and _runs(got[child.ai_dataset_id]) == [(run, "판 학습 모델")]
