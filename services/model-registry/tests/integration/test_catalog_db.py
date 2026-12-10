"""목록 · 상세 읽기 길(db_catalog) 통합 시험 — 실제 PostgreSQL (pg 표시). 못 보는 것: 사람 스택의 큰 행 · 서버2 운영 DB.
register_rows 로 모델 한 벌(미정 데이터셋)을 만들고, 진짜 데이터셋 한 줄은 SQL 로 직접 넣는다. 읽기 길은 쓰기를 못 한다는 것도 본다."""
import json

import psycopg
import pytest

from app import catalog_view, db_catalog
from app.db import ObjectRef, register_rows

pytestmark = pytest.mark.pg

UNDECIDED = "urn:aiworks:dataset:undecided"
COLUMNS = {
    "contact_information": {"NameOfContact": "시험"}, "kind_of_learning": {"Library": "catboost 1.2.10", "Algorithm": "CatBoostClassifier"},
    "inputs": {"FeatureNames": "a; b"}, "outputs": {"Dimension1": {"Result": {"ko": "고장 예측"}}},
    "training_results": {"HoldoutMetrics": {"rows": "2000", "accuracy": "0.99"}}, "details": {"ai_framework": "CatBoost"},
    "ai_type_specific_information": {},
}


def _ref(key: str, name: str, ch: str) -> ObjectRef:
    return ObjectRef("aas-models", key, ch * 64, 10, name, "application/octet-stream")


def _register(db_url: str, actor_id: int, ident: str, name: str) -> object:
    return register_rows(
        db_url, actor_id=actor_id, bundle=_ref(f"m/{name}.zip", "b.zip", "a"), aasx=_ref(f"m/{name}.aasx", "m.aasx", "b"), name=name,
        task_type="classification", product_aas_identifier=f"urn:test:model:{name}", columns=COLUMNS, aas_identifier=ident,
        aas_version_label="1.0", aas_json={"assetAdministrationShells": [{"id": ident}], "submodels": [{"idShort": "AINAMEPLATE"}]})


@pytest.fixture
def seeded(db_url, conn, actor_id):
    a = _register(db_url, actor_id, "urn:test:aas:1", "첫 모델")
    b = _register(db_url, actor_id, "urn:test:aas:2", "둘째 모델")
    conn.execute("INSERT INTO ai_dataset (name, task_type, product_aas_identifier) VALUES ('진짜 데이터셋', 'classification', 'urn:test:dataset:1')")
    ds = conn.execute("SELECT ai_dataset_id FROM ai_dataset WHERE product_aas_identifier = 'urn:test:dataset:1'").fetchone()[0]
    conn.execute(
        "INSERT INTO dataset_version (aid_id, storage, content_hash, size_information, metadata) VALUES (%s, 's3://x/y', %s, %s::jsonb, %s::jsonb)",
        (ds, "c" * 64, json.dumps({"NumberOfRecords": "10"}), json.dumps({"Source": "시험 출처", "aiworks_train_contract": {"1": {}}})))
    conn.execute("UPDATE aas_composition SET ai_dataset_id = %s WHERE ai_model_id = (SELECT ai_model_id FROM model_version WHERE ai_model_version_id = %s)",
                 (ds, b.ai_model_version_id))
    return a, b, ds


def test_모델_목록은_모델마다_한_줄이고_마지막_판_짝_AAS_를_붙인다(db_url, seeded):
    a, b, ds = seeded
    rows = db_catalog.list_models(db_url, 10)
    assert [r["name"] for r in rows] == ["둘째 모델", "첫 모델"]
    second = catalog_view.model_item(rows[0])
    assert second["first_version_id"] == b.ai_model_version_id and second["dataset"]["ai_dataset_id"] == ds
    assert second["pair"]["aas_identifier"] == "urn:test:aas:2" and second["framework"] == "CatBoost"
    assert second["metrics"] == {"accuracy": 0.99}
    assert db_catalog.list_models(db_url, 1)[0]["name"] == "둘째 모델"


def test_모델_상세는_판_목록_짝_AAS_json_을_주고_없는_판은_None이다(db_url, seeded):
    a, _b, _ds = seeded
    raw = db_catalog.get_model(db_url, a.ai_model_version_id)
    assert raw["model"]["name"] == "첫 모델" and len(raw["versions"]) == 1 and len(raw["pairs"]) == 1
    assert raw["aas_json"]["submodels"] == [{"idShort": "AINAMEPLATE"}]
    assert db_catalog.get_model(db_url, 999_999) is None


def test_데이터셋_목록은_미정_자리를_빼고_판_메타의_학습_계약_거울은_싣지_않는다(db_url, seeded):
    _a, b, ds = seeded
    rows = db_catalog.list_datasets(db_url, 10)
    assert [r["ai_dataset_id"] for r in rows] == [ds]
    assert "aiworks_train_contract" not in rows[0]["metadata"] and rows[0]["metadata"]["Source"] == "시험 출처"
    assert db_catalog.get_dataset(db_url, ds)["pairs"][0]["model_name"] == "둘째 모델"
    undecided = psycopg.connect(db_url).execute("SELECT ai_dataset_id FROM ai_dataset WHERE product_aas_identifier = %s", (UNDECIDED,)).fetchone()[0]
    assert db_catalog.get_dataset(db_url, undecided) is None


def test_찾기는_이름이나_태그에_그_글이_든_줄만_주고_퍼센트는_글자_그대로다(db_url, conn, seeded):
    _a, _b, ds = seeded
    conn.execute("UPDATE ai_model SET tags = ARRAY['Vibration','베어링'] WHERE name = '첫 모델'")
    conn.execute("UPDATE ai_dataset SET tags = ARRAY['spindle'] WHERE ai_dataset_id = %s", (ds,))
    names = lambda q: [r["name"] for r in db_catalog.list_models(db_url, 10, q)]  # noqa: E731
    assert names("둘째") == ["둘째 모델"] and names("vibra") == ["첫 모델"] and names("베어") == ["첫 모델"]
    assert names("모델") == ["둘째 모델", "첫 모델"] and names("%") == [] and names("_") == [] and names("없는 글") == []
    datasets = lambda q: [r["ai_dataset_id"] for r in db_catalog.list_datasets(db_url, 10, q)]  # noqa: E731
    assert datasets("진짜") == [ds] and datasets("SPIN") == [ds] and datasets("vibra") == []
    assert datasets("미정") == []  # 「미정」 자리는 찾아도 나오지 않는다


def test_줄_수는_목록이_보이는_줄만_센다(db_url, conn, seeded):
    # 짝 둘 가운데 하나는 「미정」 데이터셋에 걸려 있어 짝 수에 넣지 않는다
    assert db_catalog.count_rows(db_url) == {"models": 2, "datasets": 1, "pairs": 1}
    conn.execute("UPDATE ai_model SET deleted_at = now() WHERE name = '둘째 모델'")
    assert db_catalog.count_rows(db_url) == {"models": 1, "datasets": 1, "pairs": 0}


def test_짝_목록과_상세는_모델_데이터셋_AAS_를_함께_준다(db_url, seeded):
    a, b, ds = seeded
    pairs = db_catalog.list_pairs(db_url, 10)
    assert len(pairs) == 2 and pairs[0]["aas_composition_id"] > pairs[1]["aas_composition_id"]
    assert catalog_view.pair_item(pairs[0])["ai_model_version_id"] == b.ai_model_version_id  # 관리 화면의 삭제가 부르는 번호(0254)
    raw = db_catalog.get_pair(db_url, pairs[0]["aas_composition_id"])
    assert raw["model"]["model"]["name"] == "둘째 모델" and raw["dataset"]["dataset"]["ai_dataset_id"] == ds and raw["aas_json"]
    assert db_catalog.get_pair(db_url, 999_999) is None


def test_읽기_연결은_쓰기를_DB_가_막는다(db_url, seeded):
    with pytest.raises(psycopg.errors.ReadOnlySqlTransaction):
        with db_catalog._connect(db_url) as c:
            c.execute("UPDATE ai_model SET name = 'x'")


def test_등록_때_답한_바탕_모델과_없음_뿌리를_판_칸에서_읽는다(db_url, conn, actor_id, seeded):
    a, b, ds = seeded
    one = lambda query, *params: conn.execute(query, params).fetchone()[0]
    env = one("INSERT INTO env_profile (framework, framework_version, python_version) VALUES ('catboost', 'base', '3.12') RETURNING env_profile_id")
    recipe = one("INSERT INTO train_recipe (algorithm, split_method, train_ratio, test_ratio, created_by_app_user_id)"
                 " VALUES ('CatBoost', 'random', 0.8, 0.2, %s) RETURNING train_recipe_id", actor_id)
    run = one("INSERT INTO train_run (aas_composition_id, train_recipe_id, base_ai_model_version_id, aid_version_id, env_profile_id,"
              " trace_id, global_trace_id, created_by_app_user_id)"
              " SELECT min(c.aas_composition_id), %s, %s, (SELECT min(aid_version_id) FROM dataset_version WHERE aid_id = %s), %s, 't', 'g', %s"
              " FROM aas_composition c RETURNING train_run_id", recipe, a.ai_model_version_id, ds, env, actor_id)
    conn.execute("INSERT INTO train_result (train_run_id, produced_model_version_id, input_data_hash, routine_version, input_contract, provenance)"
                 " VALUES (%s, %s, %s, 'r1', '{}'::jsonb, 'real')", (run, b.ai_model_version_id, "d" * 64))

    def answered(entry):
        conn.execute("UPDATE model_version SET details = %s::jsonb WHERE ai_model_version_id = %s",
                     (json.dumps({"_registry": {"base_model": entry}}), a.ai_model_version_id))
        return {v: catalog_view.model_body(db_catalog.get_model(db_url, v), 10_000)["ancestry"][0]
                for v in (a.ai_model_version_id, b.ai_model_version_id)}

    lines = answered({"value": "바탕 모델 가", "source": "screen"})
    assert [x["base_model"] for x in lines.values()] == [{"name": "바탕 모델 가", "timestamp": None}] * 2
    lines = answered({"value": None, "source": "none"})
    root, child = lines[a.ai_model_version_id], lines[b.ai_model_version_id]
    assert (root["from_scratch"], root["base_model"], "root_from_scratch" in root) == (True, None, False)
    assert (child["from_scratch"], child["base_model"], child["root_from_scratch"]) == (False, None, True)


def test_학습이_만든_판의_상세에는_원래_모델_학습_작업_데이터셋_계보가_온다(db_url, conn, actor_id, seeded):
    a, b, ds = seeded
    one = lambda query, *params: conn.execute(query, params).fetchone()[0]
    env = one("INSERT INTO env_profile (framework, framework_version, python_version) VALUES ('catboost', %s, '3.12') RETURNING env_profile_id",
              f"t-{b.ai_model_version_id}-{a.ai_model_version_id}-{ds}")
    recipe = one("INSERT INTO train_recipe (algorithm, split_method, train_ratio, test_ratio, created_by_app_user_id)"
                 " VALUES ('CatBoost', 'random', 0.8, 0.2, %s) RETURNING train_recipe_id", actor_id)
    run = one("INSERT INTO train_run (aas_composition_id, train_recipe_id, base_ai_model_version_id, aid_version_id, env_profile_id,"
              " trace_id, global_trace_id, created_by_app_user_id)"
              " SELECT min(c.aas_composition_id), %s, %s, (SELECT min(aid_version_id) FROM dataset_version WHERE aid_id = %s), %s, 't', 'g', %s"
              " FROM aas_composition c RETURNING train_run_id", recipe, a.ai_model_version_id, ds, env, actor_id)
    conn.execute("INSERT INTO train_result (train_run_id, produced_model_version_id, input_data_hash, routine_version, input_contract, provenance)"
                 " VALUES (%s, %s, %s, 'r1', '{}'::jsonb, 'real')", (run, b.ai_model_version_id, "d" * 64))

    made = catalog_view.model_body(db_catalog.get_model(db_url, b.ai_model_version_id), 10_000)["lineage"]
    assert made == [{"ai_model_version_id": b.ai_model_version_id, "train_run_id": run,
                     "base": {"ai_model_version_id": a.ai_model_version_id, "model_name": "첫 모델"},
                     "ai_ready_dataset_id": None, "dataset_name": "진짜 데이터셋", "trained_by": actor_id}]
    assert catalog_view.model_body(db_catalog.get_model(db_url, a.ai_model_version_id), 10_000)["lineage"] == []


def test_계보는_거슬러_세어_세대_바로_위_맨_처음_바탕_모델을_주고_지운_중간_처음부터_고리를_견딘다(db_url, conn, actor_id, seeded):
    # A(바탕 Qwen) → B → C 두 번 학습 · B 모델은 지움 · E 는 위 판 없이 학습 · F ↔ G 고리. 학습 표는 엔진 것이라 SQL 로 직접 넣는다
    a, b, ds = seeded
    c, e, f, g = (_register(db_url, actor_id, f"urn:test:aas:{n}", name) for n, name in ((3, "셋째 모델"), (4, "처음부터 모델"), (5, "고리 하나"), (6, "고리 둘")))
    one = lambda query, *params: conn.execute(query, params).fetchone()[0]
    env = one("INSERT INTO env_profile (framework, framework_version, python_version) VALUES ('catboost', 'anc', '3.12') RETURNING env_profile_id")
    recipe = one("INSERT INTO train_recipe (algorithm, split_method, train_ratio, test_ratio, created_by_app_user_id)"
                 " VALUES ('CatBoost', 'random', 0.8, 0.2, %s) RETURNING train_recipe_id", actor_id)

    def trained(base, made):
        run = one("INSERT INTO train_run (aas_composition_id, train_recipe_id, base_ai_model_version_id, aid_version_id, env_profile_id, trace_id,"
                  " global_trace_id, created_by_app_user_id) SELECT min(aas_composition_id), %s, %s,"
                  " (SELECT min(aid_version_id) FROM dataset_version WHERE aid_id = %s), %s, 't', 'g', %s FROM aas_composition RETURNING train_run_id",
                  recipe, base.ai_model_version_id if base else None, ds, env, actor_id)  # 데이터는 둘 중 하나(ck_train_run_data)
        conn.execute("INSERT INTO train_result (train_run_id, produced_model_version_id, input_data_hash, routine_version, input_contract, provenance)"
                     " VALUES (%s, %s, %s, 'r1', '{}'::jsonb, 'real')", (run, made.ai_model_version_id, "d" * 64))

    for base, made in ((a, b), (b, c), (None, e), (g, f), (f, g)):
        trained(base, made)
    qwen = {"TransferLearning": {"Name": "Qwen2.5-7B", "TimeStamp": ""}}
    conn.execute("UPDATE model_version SET ai_type_specific_information = %s::jsonb WHERE ai_model_version_id = %s", (json.dumps(qwen), a.ai_model_version_id))
    conn.execute("UPDATE ai_model SET deleted_at = now() WHERE ai_model_id = (SELECT ai_model_id FROM model_version WHERE ai_model_version_id = %s)",
                 (b.ai_model_version_id,))

    lines = {it["name"]: it["ancestry"] for it in catalog_view.models_body(db_catalog.list_models(db_url, 50))["items"]}
    assert "둘째 모델" not in lines and all(len(x) == 1 for x in lines.values())
    assert lines["셋째 모델"][0] == {
        "ai_model_version_id": c.ai_model_version_id, "generation": 3,
        "parent": {"ai_model_version_id": b.ai_model_version_id, "model_name": None},  # 지운 중간: 이름만 빈다
        "root": {"ai_model_version_id": a.ai_model_version_id, "model_name": "첫 모델"},
        "base_model": {"name": "Qwen2.5-7B", "timestamp": None}, "from_scratch": False, "broken": False}
    first = lines["첫 모델"][0]
    assert (first["generation"], first["parent"], first["base_model"]["name"], first["from_scratch"]) == (1, None, "Qwen2.5-7B", False)
    assert (lines["처음부터 모델"][0]["generation"], lines["처음부터 모델"][0]["from_scratch"]) == (1, True)
    loop = lines["고리 하나"][0]
    assert (loop["generation"], loop["broken"], loop["root"]["ai_model_version_id"]) == (2, True, g.ai_model_version_id)
    # 상세 · AI 페어 상세(같은 get_model 길)도 같은 줄
    assert catalog_view.model_body(db_catalog.get_model(db_url, c.ai_model_version_id), 10_000)["ancestry"] == lines["셋째 모델"]



def test_도구별_정보와_판의_파일_요약이_상세까지_읽힌다(db_url, conn, seeded):
    a, _b, ds = seeded
    version = conn.execute("SELECT aid_version_id FROM dataset_version WHERE aid_id = %s", (ds,)).fetchone()[0]
    details = {"_registry": {"dataset_version_id": str(version), "dataset_file": {"rows": 12, "column_ranges": {"a": [1, 2]}}}}
    conn.execute("UPDATE model_version SET details = %s::jsonb, kind_of_learning = '{}'::jsonb, ai_type_specific_information = %s::jsonb"
                 " WHERE ai_model_version_id = %s",
                 (json.dumps(details), json.dumps({"TreeBased": {"CatBoostSpecificInformation": {"Type": "CatBoost"}}}), a.ai_model_version_id))
    model = catalog_view.model_body(db_catalog.get_model(db_url, a.ai_model_version_id), 10_000)
    assert model["algorithm"] == "CatBoost" and model["versions"][0]["algorithm"] == "CatBoost"
    assert model["input_ranges"] == {"a": [1, 2]}
    assert catalog_view.dataset_body(db_catalog.get_dataset(db_url, ds), 10_000)["versions"][0]["file_rows"] == 12


def _file_spec(conn, version_id: int, actor_id: int, framework: str | None) -> None:
    """엔진 준비가 남기는 모델 파일 줄(model_file_spec) — 엔진 표라 SQL 로 직접 넣는다."""
    prep = conn.execute("INSERT INTO prep_job (ai_model_version_id, status, claimed_at, finished_at, scan_verdict, target_file_hash,"
                        " trace_id, global_trace_id, created_by_app_user_id) VALUES (%s,'succeeded',now(),now(),'clean',%s,'t','g',%s)"
                        " RETURNING prep_job_id", (version_id, "f" * 64, actor_id)).fetchone()[0]
    conn.execute("INSERT INTO model_file_spec (ai_model_version_id, prep_job_id, probe_state, framework_detected, parser_version)"
                 " VALUES (%s,%s,'full',%s,'1')", (version_id, prep, framework))


def test_엔진이_모델_파일에서_읽은_도구가_목록과_상세의_도구다_AAS_값은_따로(db_url, conn, actor_id, seeded):
    a, _b, _ds = seeded
    conn.execute("UPDATE model_version SET details = %s::jsonb, kind_of_learning = '{}'::jsonb WHERE ai_model_version_id = %s",
                 (json.dumps({"AIFramework": "Tool A 1.0"}), a.ai_model_version_id))
    _file_spec(conn, a.ai_model_version_id, actor_id, "catboost")
    detail = catalog_view.model_body(db_catalog.get_model(db_url, a.ai_model_version_id), 10_000)
    listed = {r["name"]: catalog_view.model_item(r) for r in db_catalog.list_models(db_url, 10)}
    for item in (detail, listed["첫 모델"]):
        assert (item["framework"], item["framework_file"], item["framework_file_checked"]) == ("catboost", "catboost", True)
        assert (item["framework_declared"], item["framework_declared_source"]) == ("Tool A 1.0", "aas")
    # 엔진 줄이 없는 모델은 확인 전이고 명판 값
    second = listed["둘째 모델"]
    assert (second["framework"], second["framework_file"], second["framework_file_checked"]) == ("CatBoost", None, False)


def test_파일_꼴로_도구를_모르면_엔진_줄은_있어도_명판_값이다(db_url, conn, actor_id, seeded):
    a, _b, _ds = seeded
    _file_spec(conn, a.ai_model_version_id, actor_id, None)  # 피클 등
    detail = catalog_view.model_body(db_catalog.get_model(db_url, a.ai_model_version_id), 10_000)
    assert (detail["framework"], detail["framework_file"], detail["framework_file_checked"]) == ("CatBoost", None, True)


def test_마지막_판이_학습_판이면_파일_값을_첫_판_AAS_글과_맞대고_준비_전에는_학습이_적은_값이다(db_url, conn, actor_id, seeded):
    a, _b, ds = seeded
    one = lambda query, *params: conn.execute(query, params).fetchone()[0]
    conn.execute("UPDATE model_version SET details = %s::jsonb, kind_of_learning = '{}'::jsonb WHERE ai_model_version_id = %s",
                 (json.dumps({"AIFramework": "Tool A 1.0"}), a.ai_model_version_id))
    # 학습이 만든 둘째 판(엔진 표라 SQL 로) — 도구 칸은 학습이 적은 KindOfLearning.Library 뿐
    trained = one("INSERT INTO model_version (ai_model_id, version, storage_object_id, storage, content_hash, contact_information,"
                  " kind_of_learning, inputs, outputs, training_results, details, ai_type_specific_information)"
                  " SELECT ai_model_id, 'train-1', storage_object_id, storage, content_hash, contact_information,"
                  " '{\"Library\": \"catboost 1.2.10\"}'::jsonb, inputs, outputs, training_results, '{}'::jsonb, ai_type_specific_information"
                  " FROM model_version WHERE ai_model_version_id = %s RETURNING ai_model_version_id", a.ai_model_version_id)
    env = one("INSERT INTO env_profile (framework, framework_version, python_version) VALUES ('catboost', %s, '3.12') RETURNING env_profile_id",
              f"fw-{trained}")
    recipe = one("INSERT INTO train_recipe (algorithm, split_method, train_ratio, test_ratio, created_by_app_user_id)"
                 " VALUES ('CatBoost', 'random', 0.8, 0.2, %s) RETURNING train_recipe_id", actor_id)
    run = one("INSERT INTO train_run (aas_composition_id, train_recipe_id, base_ai_model_version_id, aid_version_id, env_profile_id,"
              " trace_id, global_trace_id, created_by_app_user_id)"
              " SELECT min(c.aas_composition_id), %s, %s, (SELECT min(aid_version_id) FROM dataset_version WHERE aid_id = %s), %s, 't', 'g', %s"
              " FROM aas_composition c RETURNING train_run_id", recipe, a.ai_model_version_id, ds, env, actor_id)
    conn.execute("INSERT INTO train_result (train_run_id, produced_model_version_id, input_data_hash, routine_version, input_contract, provenance)"
                 " VALUES (%s, %s, %s, 'r1', '{}'::jsonb, 'real')", (run, trained, "d" * 64))

    before = catalog_view.model_body(db_catalog.get_model(db_url, trained), 10_000)
    assert (before["framework"], before["framework_source"], before["framework_file_checked"]) == ("catboost", "train", False)
    assert (before["framework_declared"], before["framework_declared_source"]) == ("Tool A 1.0", "aas")
    _file_spec(conn, trained, actor_id, "catboost")
    after = catalog_view.model_body(db_catalog.get_model(db_url, trained), 10_000)
    assert (after["framework"], after["framework_source"], after["framework_declared"]) == ("catboost", "file", "Tool A 1.0")
