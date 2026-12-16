"""학습 번호로 등록 — 실제 PostgreSQL 17 에 행을 쓰고 이어하기를 본다(pg 표시).

이 시험이 못 보는 것: 실제 엔진(받기 스트림 · 머리글 · 잇기 응답) · 실제 객체 저장소. 엔진 받기 · 잇기 · 준비와 저장소는
가짜 어댑터(TrainSpy)다. 진짜인 것은 행 쓰기(register_rows)와 이어하기가 쓰는 읽기(find_by_aas)와 행위자 확인뿐이다.
"""
import psycopg
import pytest

from app import db, db_read, db_training_dataset
from app.deploy_engine import EngineFailure, LinkResult
from app.errors import RegistrationError
from app.register import Deps
from app.train_register import register_from_train
from tests.test_register import _make_aasx
from tests.integration.test_dataset_file_db import _file
from tests.integration.test_db import _dataset, _register as _register_rows
from tests.integration.test_training_dataset_db import _ENGINE_LIST, _link
from tests.test_train_register import TrainSpy

pytestmark = pytest.mark.pg

TABLES = ("ai_model", "model_version", "aas_composition", "aas_instance")


def _deps(db_url: str, spy: TrainSpy) -> Deps:
    return Deps(
        spy, spy, db.register_rows, spy.prepare, db_url, "bkt", lambda actor: db.actor_exists(db_url, actor),
        fetch_artifact=spy.fetch_artifact, link_produced=spy.link_produced,
        find_registration_by_aas=lambda shell_id, label, content_hash=None: db_read.find_by_aas(
            db_url, shell_id, label, content_hash),
    )


def _counts(conn: psycopg.Connection) -> dict[str, int]:
    return {t: conn.execute(f"SELECT count(*) FROM {t}").fetchone()[0] for t in TABLES}


def _register(db_url, spy, actor_id):
    return register_from_train(_deps(db_url, spy), 31, actor_id=actor_id, name="모델", task_type="Classification")


def test_행은_있고_안_이어진_판을_두_번째_호출이_이어서_잇고_새_행은_없다(db_url, conn, actor_id, tmp_path):
    spy = TrainSpy(_make_aasx(tmp_path))
    spy.link_result = LinkResult(False, EngineFailure(None, None, None))  # 행을 쓴 뒤 잇기에서 끊긴다
    with pytest.raises(RegistrationError) as err:
        _register(db_url, spy, actor_id)
    assert err.value.code == "registration.deploy_engine_unreachable"
    once = _counts(conn)
    assert once == {"ai_model": 1, "model_version": 1, "aas_composition": 1, "aas_instance": 1}
    version_id = conn.execute("SELECT ai_model_version_id FROM model_version").fetchone()[0]
    spy.link_result, spy.calls = LinkResult(True), []
    body = _register(db_url, spy, actor_id)
    assert (body["state"], body["ai_model_version_id"]) == ("resumed", version_id)
    assert _counts(conn) == once  # 새 행 0
    assert spy.linked[-1] == (31, version_id, actor_id) and spy.calls[-2:] == ["link", "prepare"]
    assert body["dataset"]["ai_dataset_id"] is not None


_COPY_VERSION = """
INSERT INTO model_version (ai_model_id, version, storage_object_id, storage, content_hash, contact_information,
                           kind_of_learning, inputs, preprocessing, outputs, training_results, details,
                           ai_type_specific_information)
SELECT ai_model_id, '2.0', storage_object_id, storage, %s, contact_information, kind_of_learning,
       inputs, preprocessing, outputs, training_results, details, ai_type_specific_information
FROM model_version WHERE ai_model_version_id = %s RETURNING ai_model_version_id
"""


def test_같은_모델에_판이_여럿이면_이어하기는_가장_작은_판이_아니라_그_묶음의_판을_고른다(db_url, conn, actor_id, tmp_path):
    spy = TrainSpy(_make_aasx(tmp_path))
    spy.link_result = LinkResult(False, EngineFailure(None, None, None))  # 행을 쓴 뒤 잇기에서 끊긴다
    with pytest.raises(RegistrationError):
        _register(db_url, spy, actor_id)
    first_id, own_hash = conn.execute("SELECT ai_model_version_id, content_hash FROM model_version").fetchone()
    # 같은 모델에 번호가 더 작은 다른 묶음의 판이 있고, 이 학습의 묶음 판은 그 뒤 번호다
    conn.execute("UPDATE model_version SET content_hash = %s WHERE ai_model_version_id = %s", ("0" * 64, first_id))
    exact_id = conn.execute(_COPY_VERSION, (own_hash, first_id)).fetchone()[0]
    assert exact_id > first_id
    spy.link_result, spy.calls = LinkResult(True), []
    body = _register(db_url, spy, actor_id)
    assert (body["state"], body["ai_model_version_id"]) == ("resumed", exact_id)  # 가장 작은 판(first_id)이면 빨강
    assert spy.linked[-1] == (31, exact_id, actor_id)
    assert conn.execute("SELECT count(*) FROM model_version").fetchone()[0] == 2  # 새 행 0


def test_같은_학습으로_두_번_부르면_판은_하나이고_같은_번호를_돌려준다(db_url, conn, actor_id, tmp_path):
    spy = TrainSpy(_make_aasx(tmp_path))
    first = _register(db_url, spy, actor_id)
    assert first["state"] == "created"
    once = _counts(conn)
    assert once == {"ai_model": 1, "model_version": 1, "aas_composition": 1, "aas_instance": 1}
    spy.produced, spy.calls = first["ai_model_version_id"], []  # 엔진이 잇기를 기록했다
    second = _register(db_url, spy, actor_id)
    assert (second["state"], second["ai_model_version_id"]) == ("already", first["ai_model_version_id"])
    assert spy.calls == ["fetch:aasx"] and _counts(conn) == once  # 쓰기 0
    spy.produced = None  # 엔진 기록이 없어도(잇기만 빠진 경우) 같은 판으로 이어진다
    third = _register(db_url, spy, actor_id)
    assert (third["state"], third["ai_model_version_id"]) == ("resumed", first["ai_model_version_id"])
    assert _counts(conn) == once


# ── 학습 결과 판이 그 학습이 쓴 데이터셋을 이어받는다(0278). 엔진이 보는 칸은 엔진 SQL 그대로(_ENGINE_LIST · 접수 검사 셋째)로 건다.
# 못 보는 것: 엔진이 실제로 학습 접수를 받는지(계약 · 열 수 맞춤은 엔진 몫 — 3400 실물이 본다).
_ENGINE_SHAPE = """
SELECT b.ai_model_version_id, a.column_count FROM ai_ready_dataset a
JOIN dataset_build b ON b.dataset_build_id = a.dataset_build_id WHERE a.ai_ready_dataset_id = %s
"""
_CHAIN_TABLES = ("legacy_dataset", "dataset_build", "ai_ready_dataset")


def _held(conn) -> dict[str, int]:
    """사슬 표의 행 수 + 데이터셋 파일 행 수(등록이 쓰는 묶음 · AASX 행은 다른 버킷이라 세지 않는다)."""
    held = {t: conn.execute(f"SELECT count(*) FROM {t}").fetchone()[0] for t in _CHAIN_TABLES}
    return held | {"dataset_files": conn.execute("SELECT count(*) FROM storage_object WHERE bucket_name = 'aas-datasets'").fetchone()[0]}


def _inherit_deps(db_url: str, spy: TrainSpy) -> Deps:
    return Deps(
        spy, spy, db.register_rows, spy.prepare, db_url, "bkt", lambda actor: db.actor_exists(db_url, actor),
        fetch_artifact=spy.fetch_artifact, link_produced=spy.link_produced,
        find_registration_by_aas=lambda shell_id, label, content_hash=None: db_read.find_by_aas(
            db_url, shell_id, label, content_hash),
        inherit_training_dataset=lambda job_id, version_id: db_training_dataset.inherit_from_train_run(db_url, job_id, version_id),
        mark_link_failed=lambda version_id: db_training_dataset.mark_link_failed(db_url, version_id),
    )


def _seed_run(conn, actor_id, composition_id, base_version_id, *, ready_id=None, aid_version_id=None) -> int:
    """엔진이 학습을 접수하며 쓰는 행(train_run). 데이터는 둘 중 하나(ck_train_run_data)."""
    one = lambda query, *params: conn.execute(query, params).fetchone()[0]
    env = one("INSERT INTO env_profile (framework, framework_version, python_version) VALUES ('catboost', %s, '3.12')"
              " ON CONFLICT (framework, framework_version, python_version, accelerator) WHERE image_key IS NULL"
              " DO UPDATE SET updated_at = now() RETURNING env_profile_id", "inherit-0278")
    recipe = one("INSERT INTO train_recipe (algorithm, split_method, train_ratio, test_ratio, created_by_app_user_id)"
                 " VALUES ('CatBoost', 'random', 0.8, 0.2, %s) RETURNING train_recipe_id", actor_id)
    return one("INSERT INTO train_run (aas_composition_id, train_recipe_id, base_ai_model_version_id, ai_ready_dataset_id, aid_version_id,"
               " env_profile_id, trace_id, global_trace_id, created_by_app_user_id) VALUES (%s,%s,%s,%s,%s,%s,'t','g',%s)"
               " RETURNING train_run_id", composition_id, recipe, base_version_id, ready_id, aid_version_id, env, actor_id)


def _parent(db_url, actor_id):
    """화면 등록으로 이어진 1대째: 판 · 데이터셋 파일 · 사슬."""
    f = _file(db_url, actor_id, "e")
    ids = _register_rows(db_url, actor_id, aas_identifier="urn:test:parent", dataset=_dataset(), dataset_file=f)
    return ids, f, _link(db_url, actor_id, ids.ai_model_version_id, f)


def test_학습_결과_판의_사슬은_새_판용_빌드이고_엔진_목록과_접수_검사가_그_판으로_찾으며_새_파일은_없다(db_url, conn, actor_id, tmp_path):
    parent, f, chain = _parent(db_url, actor_id)
    run = _seed_run(conn, actor_id, parent.aas_composition_id, parent.ai_model_version_id, ready_id=chain["ai_ready_dataset_id"])
    before = _held(conn)
    spy = TrainSpy(_make_aasx(tmp_path))
    body = register_from_train(_inherit_deps(db_url, spy), run, actor_id=actor_id, name="모델", task_type="Classification")
    child = body["ai_model_version_id"]
    assert body["state"] == "created" and body["training_dataset"]["state"] == "linked" and child != parent.ai_model_version_id
    ready = body["training_dataset"]["ai_ready_dataset_id"]
    assert ready != chain["ai_ready_dataset_id"]
    # 엔진 GET /ai-ready-datasets?ai_model_version_id= 와 접수 검사 셋째(dataset_not_for_model)가 보는 칸
    assert conn.execute(_ENGINE_LIST, (child,)).fetchall() == [(ready, child, 3, "csv")]
    assert conn.execute(_ENGINE_SHAPE, (ready,)).fetchone() == (child, 3)
    assert [r[0] for r in conn.execute(_ENGINE_LIST, (parent.ai_model_version_id,))] == [chain["ai_ready_dataset_id"]]  # 1대째는 그대로
    after = _held(conn)
    assert after == {**before, "dataset_build": before["dataset_build"] + 1, "ai_ready_dataset": before["ai_ready_dataset"] + 1}  # 파일 · 원본 행 0
    same = conn.execute("SELECT b.legacy_dataset_id, a.storage_object_id, a.name, a.version, a.record_count FROM ai_ready_dataset a"
                        " JOIN dataset_build b USING (dataset_build_id) WHERE a.ai_ready_dataset_id IN (%s, %s) ORDER BY 1, 2, 3, 4, 5",
                        (ready, chain["ai_ready_dataset_id"])).fetchall()
    assert len(same) == 2 and same[0] == same[1]  # 원본 legacy · 파일 · 이름 · 판 · 줄 수 그대로
    details = conn.execute("SELECT details -> '_registry' -> 'training_dataset' FROM model_version WHERE ai_model_version_id = %s", (child,)).fetchone()[0]
    assert details == {**body["training_dataset"], "inherited_from": {"train_run_id": run, "ai_ready_dataset_id": chain["ai_ready_dataset_id"]}}


def test_같은_학습을_다시_등록해도_사슬은_하나이고_3대째는_2대째의_사슬을_이어받아_파일은_하나다(db_url, conn, actor_id, tmp_path):
    parent, f, chain = _parent(db_url, actor_id)
    run = _seed_run(conn, actor_id, parent.aas_composition_id, parent.ai_model_version_id, ready_id=chain["ai_ready_dataset_id"])
    spy = TrainSpy(_make_aasx(tmp_path))
    spy.link_result = LinkResult(False, EngineFailure(None, None, None))  # 엔진 잇기의 답이 끊긴다 — 사슬은 그 앞에서 이미 이어졌다
    with pytest.raises(RegistrationError):
        register_from_train(_inherit_deps(db_url, spy), run, actor_id=actor_id, name="모델", task_type="Classification")
    child = conn.execute("SELECT max(ai_model_version_id) FROM model_version").fetchone()[0]
    assert conn.execute("SELECT count(*) FROM dataset_build WHERE ai_model_version_id = %s", (child,)).fetchone()[0] == 1
    spy.link_result = LinkResult(True)
    again = register_from_train(_inherit_deps(db_url, spy), run, actor_id=actor_id, name="모델", task_type="Classification")
    assert again["state"] == "resumed" and again["ai_model_version_id"] == child and again["training_dataset"]["state"] == "linked"
    assert conn.execute("SELECT count(*) FROM dataset_build WHERE ai_model_version_id = %s", (child,)).fetchone()[0] == 1  # 두 번째도 하나
    second_ready = again["training_dataset"]["ai_ready_dataset_id"]
    third = _register_rows(db_url, actor_id, aas_identifier="urn:test:third", version_label="3.0", dataset=_dataset())
    run2 = _seed_run(conn, actor_id, third.aas_composition_id, child, ready_id=second_ready)  # 2대째가 쓴 것을 3대째가 이어받는다
    got = db_training_dataset.inherit_from_train_run(db_url, run2, third.ai_model_version_id)
    assert conn.execute(_ENGINE_SHAPE, (got["ai_ready_dataset_id"],)).fetchone() == (third.ai_model_version_id, 3)
    assert got["storage_object_id"] == f.storage_object_id and got["legacy_dataset_id"] == chain["legacy_dataset_id"]
    assert conn.execute("SELECT count(*) FROM storage_object WHERE bucket_name = 'aas-datasets'").fetchone()[0] == 1
    assert db_training_dataset.inherit_from_train_run(db_url, run2, third.ai_model_version_id) == got  # 다시 불러도 같은 사슬


@pytest.mark.parametrize("broken", ["deleted", "purged", "hash_missing", "aid_version"])
def test_쓴_데이터셋을_엔진이_받지_않거나_없으면_사슬_0이고_등록은_201_link_failed_가_details_에_남는다(db_url, conn, actor_id, tmp_path, broken):
    parent, f, chain = _parent(db_url, actor_id)
    if broken == "aid_version":  # 옛 길: 변환 산출 데이터셋이 아니라 데이터셋 판을 직접 쓴 학습
        run = _seed_run(conn, actor_id, parent.aas_composition_id, parent.ai_model_version_id, aid_version_id=parent.aid_version_id)
    else:
        run = _seed_run(conn, actor_id, parent.aas_composition_id, parent.ai_model_version_id, ready_id=chain["ai_ready_dataset_id"])
        conn.execute({"deleted": "UPDATE ai_ready_dataset SET deleted_at = now()", "purged": "UPDATE storage_object SET purged_at = now()",
                      "hash_missing": "UPDATE storage_object SET content_hash = NULL"}[broken])
    before = _held(conn)
    spy = TrainSpy(_make_aasx(tmp_path))
    body = register_from_train(_inherit_deps(db_url, spy), run, actor_id=actor_id, name="모델", task_type="Classification")
    assert body["state"] == "created" and body["training_dataset"] == {"state": "link_failed"} and body["prepare_error"] is None
    assert _held(conn) == before
    child = body["ai_model_version_id"]
    assert conn.execute("SELECT details -> '_registry' -> 'training_dataset' FROM model_version WHERE ai_model_version_id = %s",
                        (child,)).fetchone()[0] == {"state": "link_failed"}
    assert conn.execute(_ENGINE_LIST, (child,)).fetchall() == []
