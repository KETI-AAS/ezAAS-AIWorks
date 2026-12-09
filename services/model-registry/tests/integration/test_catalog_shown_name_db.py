"""화면에 보이는 데이터셋 이름(0283) 통합 시험 — 실제 PostgreSQL (pg 표시).
학습이 만든 판의 AAS 는 데이터셋 이름이 엔진이 쓴 urn 이라 ai_dataset.name 이 urn 이다. 읽기 길(모델 목록 · 상세 · 짝 · 데이터셋)은
그 판이 쓴 학습 데이터(train_run.ai_ready_dataset_id → ai_ready_dataset.name)의 이름을 보이고, 저장된 이름은 바꾸지 않는다.
학습이 아닌 등록 · 학습이 ai_ready 데이터가 아닌 판(aid_version_id) · 이름이 빈 ai_ready 데이터는 ai_dataset.name 그대로다."""
import json
import uuid

import pytest

from app import catalog_view, db_catalog
from app.db_training_dataset import link_ready_dataset
from tests.integration.test_catalog_db import _register
from tests.integration.test_dataset_file_db import _file

pytestmark = pytest.mark.pg

URN = "urn:aiworks:ai-ready-dataset:1:dfd63052469b"
READABLE = "식각 학습 데이터셋"


def _dataset(conn, name: str, product: str) -> int:
    conn.execute("INSERT INTO ai_dataset (name, task_type, product_aas_identifier) VALUES (%s, 'regression', %s)", (name, product))
    ds = conn.execute("SELECT ai_dataset_id FROM ai_dataset WHERE product_aas_identifier = %s", (product,)).fetchone()[0]
    conn.execute("INSERT INTO dataset_version (aid_id, storage, content_hash, size_information, metadata) VALUES (%s, 's3://x/y', %s, %s::jsonb, %s::jsonb)",
                 (ds, "c" * 64, json.dumps({"NumberOfRecords": "10"}), json.dumps({"Source": "시험"})))
    return ds


def _attach(conn, version_id: int, ds: int) -> None:
    conn.execute("UPDATE aas_composition SET ai_dataset_id = %s WHERE ai_model_id = (SELECT ai_model_id FROM model_version WHERE ai_model_version_id = %s)",
                 (ds, version_id))


def _ready(db_url, actor_id, version_id: int, char: str, name: str | None) -> int:
    f = _file(db_url, actor_id, char)
    entry = link_ready_dataset(db_url, version_id=version_id, storage_object_id=f.storage_object_id, actor_id=actor_id, name=name or "x",
                               version_label="1.0", record_count=7, column_count=3, source_uri="registry:dataset-upload/" + char * 64)
    return entry["ai_ready_dataset_id"]


def _train(conn, actor_id, base_version: int, produced_version: int, *, ready_id: int | None = None, aid_dataset: int | None = None) -> int:
    """학습 표는 엔진 것이라 SQL 로 직접 넣는다. 데이터는 둘 중 하나(ck_train_run_data)."""
    one = lambda query, *params: conn.execute(query, params).fetchone()[0]
    env = one("INSERT INTO env_profile (framework, framework_version, python_version) VALUES ('catboost', %s, '3.12') RETURNING env_profile_id", f"t-{uuid.uuid4().hex}")
    recipe = one("INSERT INTO train_recipe (algorithm, split_method, train_ratio, test_ratio, created_by_app_user_id)"
                 " VALUES ('CatBoost', 'random', 0.8, 0.2, %s) RETURNING train_recipe_id", actor_id)
    run = one("INSERT INTO train_run (aas_composition_id, train_recipe_id, base_ai_model_version_id, aid_version_id, ai_ready_dataset_id, env_profile_id,"
              " trace_id, global_trace_id, created_by_app_user_id)"
              " SELECT min(c.aas_composition_id), %s, %s, (SELECT min(aid_version_id) FROM dataset_version WHERE aid_id = %s), %s, %s, 't', 'g', %s"
              " FROM aas_composition c RETURNING train_run_id", recipe, base_version, aid_dataset, ready_id, env, actor_id)
    conn.execute("INSERT INTO train_result (train_run_id, produced_model_version_id, input_data_hash, routine_version, input_contract, provenance)"
                 " VALUES (%s, %s, %s, 'r1', '{}'::jsonb, 'real')", (run, produced_version, "d" * 64))
    return run


def _shown(db_url, ds: int, model_version: int, pair_id: int) -> dict[str, str]:
    """여섯 읽기 길이 같은 데이터셋에 대해 내놓는 이름."""
    model_list = {r["ai_model_id"]: r for r in db_catalog.list_models(db_url, 50)}
    model = db_catalog.get_model(db_url, model_version)
    mid = model["model"]["ai_model_id"]
    return {
        "모델 목록": catalog_view.model_item(model_list[mid])["dataset"]["name"],
        "모델 상세": catalog_view.model_body(model, 10_000)["dataset"]["name"],
        "짝 목록": next(catalog_view.pair_item(p)["dataset_name"] for p in db_catalog.list_pairs(db_url, 50) if p["aas_composition_id"] == pair_id),
        "짝 하나": catalog_view.pair_item(db_catalog.get_pair(db_url, pair_id)["pair"])["dataset_name"],
        "데이터셋 목록": next(catalog_view.dataset_item(r)["name"] for r in db_catalog.list_datasets(db_url, 50) if r["ai_dataset_id"] == ds),
        "데이터셋 상세": catalog_view.dataset_body(db_catalog.get_dataset(db_url, ds), 10_000)["name"],
    }


def _pair_of(conn, version_id: int) -> int:
    return conn.execute("SELECT max(aas_composition_id) FROM aas_composition WHERE ai_model_id = (SELECT ai_model_id FROM model_version WHERE ai_model_version_id = %s)",
                        (version_id,)).fetchone()[0]


def test_학습이_만든_판의_데이터셋은_여섯_읽기_길_모두에서_학습_데이터_이름이고_저장된_이름은_그대로다(db_url, conn, actor_id):
    base = _register(db_url, actor_id, "urn:test:aas:base", "바탕 모델")
    made = _register(db_url, actor_id, "urn:test:aas:made", "학습 모델")
    ds = _dataset(conn, URN, "urn:test:dataset:urn")
    _attach(conn, made.ai_model_version_id, ds)
    ready = _ready(db_url, actor_id, base.ai_model_version_id, "e", READABLE)
    _train(conn, actor_id, base.ai_model_version_id, made.ai_model_version_id, ready_id=ready)

    shown = _shown(db_url, ds, made.ai_model_version_id, _pair_of(conn, made.ai_model_version_id))
    assert shown == dict.fromkeys(shown, READABLE) and len(shown) == 6
    assert conn.execute("SELECT name FROM ai_dataset WHERE ai_dataset_id = %s", (ds,)).fetchone()[0] == URN  # 저장값 그대로
    # 계보 줄이 보이는 이름과 같다(화면의 한 이름)
    assert catalog_view.model_body(db_catalog.get_model(db_url, made.ai_model_version_id), 10_000)["lineage"][0]["dataset_name"] == READABLE


def test_학습이_아닌_등록과_ai_ready_데이터가_아닌_학습과_이름이_빈_ai_ready_데이터는_저장된_이름_그대로다(db_url, conn, actor_id):
    plain = _register(db_url, actor_id, "urn:test:aas:plain", "보통 모델")
    by_version = _register(db_url, actor_id, "urn:test:aas:byver", "판으로 학습한 모델")
    nameless = _register(db_url, actor_id, "urn:test:aas:nameless", "이름 없는 데이터로 학습한 모델")
    ds_plain = _dataset(conn, "진짜 데이터셋", "urn:test:dataset:plain")
    ds_ver = _dataset(conn, "판 데이터셋", "urn:test:dataset:ver")
    ds_blank = _dataset(conn, URN, "urn:test:dataset:blank")
    _attach(conn, plain.ai_model_version_id, ds_plain)
    _attach(conn, by_version.ai_model_version_id, ds_ver)
    _attach(conn, nameless.ai_model_version_id, ds_blank)
    _train(conn, actor_id, plain.ai_model_version_id, by_version.ai_model_version_id, aid_dataset=ds_ver)  # 데이터는 aid_version_id
    ready = _ready(db_url, actor_id, plain.ai_model_version_id, "f", "x")
    conn.execute("UPDATE ai_ready_dataset SET name = NULL WHERE ai_ready_dataset_id = %s", (ready,))
    _train(conn, actor_id, plain.ai_model_version_id, nameless.ai_model_version_id, ready_id=ready)

    for version, ds, want in ((plain, ds_plain, "진짜 데이터셋"), (by_version, ds_ver, "판 데이터셋"), (nameless, ds_blank, URN)):
        shown = _shown(db_url, ds, version.ai_model_version_id, _pair_of(conn, version.ai_model_version_id))
        assert shown == dict.fromkeys(shown, want), (want, shown)


def test_학습_판이_둘이어도_줄이_늘지_않고_가장_이른_판의_이름_하나로_모든_길이_같다(db_url, conn, actor_id):
    base = _register(db_url, actor_id, "urn:test:aas:base", "바탕 모델")
    one = _register(db_url, actor_id, "urn:test:aas:one", "학습 모델 하나")
    two = _register(db_url, actor_id, "urn:test:aas:two", "학습 모델 둘")
    ds = _dataset(conn, URN, "urn:test:dataset:urn")
    _attach(conn, one.ai_model_version_id, ds)
    _attach(conn, two.ai_model_version_id, ds)
    first = _ready(db_url, actor_id, base.ai_model_version_id, "e", READABLE)
    second = _ready(db_url, actor_id, base.ai_model_version_id, "f", "다른 이름")
    _train(conn, actor_id, base.ai_model_version_id, one.ai_model_version_id, ready_id=first)
    _train(conn, actor_id, base.ai_model_version_id, two.ai_model_version_id, ready_id=second)

    assert [r["ai_model_id"] for r in db_catalog.list_models(db_url, 50)] == sorted({r["ai_model_id"] for r in db_catalog.list_models(db_url, 50)}, reverse=True)
    assert len(db_catalog.list_models(db_url, 50)) == 3 and len(db_catalog.list_pairs(db_url, 50)) == 3
    assert len([r for r in db_catalog.list_datasets(db_url, 50) if r["ai_dataset_id"] == ds]) == 1
    for version in (one, two):
        shown = _shown(db_url, ds, version.ai_model_version_id, _pair_of(conn, version.ai_model_version_id))
        assert shown == dict.fromkeys(shown, READABLE), shown
    assert len(db_catalog.get_dataset(db_url, ds)["pairs"]) == 2  # 데이터셋 상세의 짝 줄도 늘지 않는다
