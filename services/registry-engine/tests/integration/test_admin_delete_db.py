# 관리자 페어 삭제(0254) — 일회용 PG 에서 엔진 schema.sql 그대로. 엔진 표는 길마다 한 행씩 심는다.
# 못 보는 것: 객체 저장소(파일은 지우지 않는다) · 엔진 워커가 실제로 SKIP LOCKED 로 건너뛰는지 · 화면.
import psycopg
import pytest
from psycopg.types.json import Jsonb

from app import db_admin_delete as d
from app.db import ObjectRef, register_rows
from app.errors import RegistrationError
from tests.integration.test_db import AAS_JSON, COLUMNS, _dataset

pytestmark = pytest.mark.pg

TABLES = tuple(table for table, _key, _where in d.DELETE_ORDER)
HEX = "0123456789abcdef"


@pytest.fixture(autouse=True)
def engine_clean(clean, conn):
    """공통 clean 이 FK 로 못 닿는 표를 비운다."""
    conn.execute("TRUNCATE job_output_line, job_output_state, job_slot, train_recipe, env_profile, legacy_dataset,"
                 " hub_aas_instance RESTART IDENTITY CASCADE")
    conn.execute("DELETE FROM ai_dataset WHERE product_aas_identifier <> 'urn:aiworks:dataset:undecided'")


@pytest.fixture
def admin(conn, actor_id):
    conn.execute("UPDATE app_user SET role = 'Admin' WHERE app_user_id = %s", (actor_id,))
    yield actor_id
    conn.execute("UPDATE app_user SET role = 'User' WHERE app_user_id = %s", (actor_id,))


def _obj(char: str, name: str) -> ObjectRef:
    return ObjectRef("aas-models", f"sha256/{char * 64}", char * 64, 10, name, "application/octet-stream")


def _register(db_url, actor, n: int, *, label="1.0", aas=None, dataset="own", bundle_char=None, supersede=False):
    """등록 한 벌. n 마다 AAS · 데이터셋 · 파일이 다르다."""
    bundle, aasx = bundle_char or HEX[n], HEX[n + 6]
    return register_rows(
        db_url, actor_id=actor, bundle=_obj(bundle, "b.zip"), aasx=_obj(aasx, "m.aasx"), name=f"모델{n}",
        task_type="regression", product_aas_identifier=f"urn:test:model:{n}",
        columns={**COLUMNS, "details": {"note": "역\\슬래시 ' 따옴표", "_registry": {"aasx_sha256": aasx * 64}}},
        aas_identifier=aas or f"urn:test:aas:{n}", aas_version_label=label, aas_json=AAS_JSON,
        dataset=_dataset(content_hash=HEX[n] * 64, product=f"urn:test:dataset:{n}") if dataset == "own" else dataset,
        supersede_failed=supersede,
    )


def _one(conn, query, *params):
    return conn.execute(query, params).fetchone()[0]


def _object(conn, name: str, actor) -> int:
    return _one(conn, "INSERT INTO storage_object (bucket_name, object_key, file_name, size_bytes, content_hash, created_at,"
                      " created_by_app_user_id) VALUES ('aas-models', %s, %s, 1, %s, now(), %s) RETURNING storage_object_id",
                f"k/{name}", name, "e" * 64, actor)


def _env(conn) -> int:
    row = conn.execute("SELECT env_profile_id FROM env_profile LIMIT 1").fetchone()
    return row[0] if row else _one(conn, "INSERT INTO env_profile (framework, framework_version, python_version)"
                                         " VALUES ('catboost','1','3.12') RETURNING env_profile_id")


def _engine_rows(conn, ids, actor) -> dict:
    """엔진이 쓰는 표를 길마다 한 행씩. 모두 끝난 상태(가드에 안 걸림)."""
    v, c, env = ids.ai_model_version_id, ids.aas_composition_id, _env(conn)
    prep = _one(conn, "INSERT INTO prep_job (ai_model_version_id, status, claimed_at, finished_at, scan_verdict, target_file_hash,"
                      " trace_id, global_trace_id, created_by_app_user_id) VALUES (%s,'succeeded',now(),now(),'clean',%s,'t','g',%s)"
                      " RETURNING prep_job_id", v, "f" * 64, actor)
    conn.execute("INSERT INTO prep_job_event (prep_job_id, to_status) VALUES (%s,'succeeded')", (prep,))
    conn.execute("INSERT INTO agent_task (prep_job_id, server, kind, state, payload, result) VALUES (%s,'s1','build','done','{}','{}')",
                 (prep,))
    spec = _one(conn, "INSERT INTO model_file_spec (ai_model_version_id, prep_job_id, probe_state, parser_version,"
                      " feature_names_detected) VALUES (%s,%s,'full','1', ARRAY['x','y']) RETURNING model_file_spec_id", v, prep)
    conn.execute("INSERT INTO serving_spec (ai_model_version_id, model_file_spec_id, env_profile_id, modality, provenance)"
                 " VALUES (%s,%s,%s,'tabular','real')", (v, spec, env))
    conn.execute("INSERT INTO serving_feature (ai_model_version_id, order_index, name, dtype, source) VALUES (%s,0,'x','float','aas')",
                 (v,))
    conn.execute("INSERT INTO model_profile (ai_model_version_id, online_fixed_ms) VALUES (%s, 1.5)", (v,))
    conn.execute("INSERT INTO model_serving (ai_model_version_id) VALUES (%s)", (v,))
    legacy = _one(conn, "INSERT INTO legacy_dataset (app_user_id, storage_object_id) VALUES (%s,%s) RETURNING legacy_dataset_id",
                  actor, _object(conn, f"legacy-{v}", actor))
    build = _one(conn, "INSERT INTO dataset_build (legacy_dataset_id, ai_model_version_id) VALUES (%s,%s) RETURNING dataset_build_id",
                 legacy, v)
    ready = _one(conn, "INSERT INTO ai_ready_dataset (dataset_build_id, storage_object_id) VALUES (%s,%s)"
                       " RETURNING ai_ready_dataset_id", build, _object(conn, f"ready-{v}", actor))
    recipe = _one(conn, "INSERT INTO train_recipe (algorithm, split_method, train_ratio, test_ratio, created_by_app_user_id)"
                        " VALUES ('catboost','random',0.8,0.2,%s) RETURNING train_recipe_id", actor)
    run = _one(conn, "INSERT INTO train_run (aas_composition_id, train_recipe_id, base_ai_model_version_id, ai_ready_dataset_id,"
                     " env_profile_id, status, claimed_at, finished_at, trace_id, global_trace_id, created_by_app_user_id)"
                     " VALUES (%s,%s,%s,%s,%s,'succeeded',now(),now(),'t','g',%s) RETURNING train_run_id",
               c, recipe, v, ready, env, actor)
    conn.execute("INSERT INTO train_run_event (train_run_id, to_status) VALUES (%s,'succeeded')", (run,))
    conn.execute("INSERT INTO train_container (train_run_id, image) VALUES (%s,'img')", (run,))
    result = _one(conn, "INSERT INTO train_result (train_run_id, input_data_hash, routine_version, input_contract, provenance,"
                        " bundle_storage_object_id, aasx_storage_object_id) VALUES (%s,%s,'1','{}','real',%s,%s) RETURNING train_result_id",
                  run, "d" * 64, _object(conn, f"bundle-{run}", actor), _object(conn, f"aasx-{run}", actor))
    job = _one(conn, "INSERT INTO inference_job (aas_composition_id, ai_model_version_id, env_profile_id, input_kind,"
                     " input_storage_object_id, input_hash, serving_manifest_hash, status, claimed_at, started_at, finished_at,"
                     " trace_id, global_trace_id, created_by_app_user_id) VALUES (%s,%s,%s,'uploaded_file',%s,%s,%s,'succeeded',"
                     " now(),now(),now(),'t','g',%s) RETURNING inference_job_id",
               c, v, env, _object(conn, f"input-{v}", actor), "0" * 64, "0" * 64, actor)
    conn.execute("INSERT INTO inference_job_event (inference_job_id, to_status) VALUES (%s,'succeeded')", (job,))
    conn.execute("INSERT INTO inference_result (inference_job_id, ai_model_version_id, ai_model_id, aas_composition_id,"
                 " requested_by_app_user_id, input_hash, input_ref, column_list, output, input_row_count, prediction_count, provenance)"
                 " VALUES (%s,%s,%s,%s,%s,%s,%s,'[]','[1]',1,1,'real')",
                 (job, v, ids.ai_model_id, c, actor, "0" * 64, Jsonb({"kind": "inline"})))
    for kind, job_id in (("prep", prep), ("train", run), ("inference", job)):
        conn.execute("INSERT INTO job_output_line (job_kind, job_id, seq, attempt, origin, at, text)"
                     " VALUES (%s,%s,1,1,'engine',now(),%s)", (kind, job_id, "줄 100% ' \\ 끝"))
        conn.execute("INSERT INTO job_output_state (job_kind, job_id, last_seq) VALUES (%s,%s,1)", (kind, job_id))
    return {"prep": prep, "run": run, "job": job, "result": result, "ready": ready, "env": env}


def _snapshot(conn) -> dict[str, list[str]]:
    return {t: sorted(r[0] for r in conn.execute(f"SELECT row_to_json(x)::text FROM {t} x")) for t in TABLES}


def _delete(db_url, version_id, actor, directory) -> dict:
    fingerprint = d.delete_plan(db_url, version_id, actor)["fingerprint"]
    return d.delete_pair(db_url, version_id, fingerprint, actor, str(directory))


def _refused(db_url, version_id, actor, directory) -> RegistrationError:
    with pytest.raises(RegistrationError) as err:
        _delete(db_url, version_id, actor, directory)
    return err.value


def test_지우는_표를_가리키는_FK_는_모두_서비스가_아는_것이다(conn):
    found = {(child, column, parent) for child, column, parent in conn.execute(
        "SELECT c.conrelid::regclass::text, a.attname, c.confrelid::regclass::text FROM pg_constraint c"
        " JOIN LATERAL unnest(c.conkey) k(attnum) ON true"
        " JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum"
        " WHERE c.contype = 'f' AND c.confrelid::regclass::text = ANY(%s)", (list(TABLES),))}
    assert found == set(d.KNOWN_FKS)


def test_짝_하나를_지우면_그_행만_0_이고_되살림은_같고_감사_한_줄(db_url, conn, admin, tmp_path):
    other = _register(db_url, admin, 1)
    _engine_rows(conn, other, admin)
    only_other = _snapshot(conn)
    target = _register(db_url, admin, 2)
    _engine_rows(conn, target, admin)
    both = _snapshot(conn)
    audits = "SELECT count(*) FROM audit_log WHERE action = 'pair.delete'"
    before = _one(conn, audits)

    preview = d.delete_plan(db_url, target.ai_model_version_id, admin)
    assert preview["whole_pair"] and preview["blockers"] == [] and _snapshot(conn) == both  # 미리보기는 읽기만
    assert set(preview["counts"]) == set(TABLES)  # 심은 표가 모두 계획에 든다
    done = d.delete_pair(db_url, target.ai_model_version_id, preview["fingerprint"], admin, str(tmp_path))

    assert _snapshot(conn) == only_other  # 지운 짝 행 0 · 다른 짝 행 그대로
    assert done["counts"] == preview["counts"] and _one(conn, audits) == before + 1
    restore = (tmp_path / done["restore_file"]).read_text(encoding="utf-8")
    conn.execute(restore)
    assert _snapshot(conn) == both


def test_등록하고_지우고_같은_AAS_를_다시_등록하기를_세_번(db_url, conn, admin, tmp_path):
    for _ in range(3):
        ids = _register(db_url, admin, 1)
        _engine_rows(conn, ids, admin)
        with pytest.raises(RegistrationError) as err:
            _register(db_url, admin, 1)
        assert err.value.code == "registration.aas_already_registered"
        _delete(db_url, ids.ai_model_version_id, admin, tmp_path)
    assert _register(db_url, admin, 1).ai_model_version_id > ids.ai_model_version_id
    assert len(list(tmp_path.iterdir())) == 3


def test_관리자가_아니면_403_이고_아무것도_바뀌지_않는다(db_url, conn, actor_id, tmp_path):
    ids = _register(db_url, actor_id, 1)
    before = _snapshot(conn)
    for call in (lambda: d.delete_plan(db_url, ids.ai_model_version_id, actor_id),
                 lambda: d.delete_pair(db_url, ids.ai_model_version_id, "0" * 64, actor_id, str(tmp_path)),
                 lambda: d.delete_plan(db_url, ids.ai_model_version_id, 999_999)):
        with pytest.raises(RegistrationError) as err:
            call()
        assert (err.value.status, err.value.code) == (403, "registration.admin_only")
    assert _snapshot(conn) == before and list(tmp_path.iterdir()) == []


_BUSY = {
    "prep_running": "UPDATE prep_job SET status='queued', claimed_at=NULL, finished_at=NULL WHERE prep_job_id=%(prep)s",
    "agent_running": "UPDATE agent_task SET state='queued', result=NULL WHERE prep_job_id=%(prep)s",
    "train_running": "UPDATE train_run SET status='queued', claimed_at=NULL, finished_at=NULL WHERE train_run_id=%(run)s",
    "inference_running": "UPDATE inference_job SET status='queued', claimed_at=NULL, started_at=NULL, finished_at=NULL"
                         " WHERE inference_job_id=%(job)s",
    "serving_on": "UPDATE model_serving SET state='waking', desired_state='on'",
    "slot_held": "INSERT INTO job_slot (pool, held_by_kind, held_by_job_id, held_since) VALUES ('train','train',%(run)s,now())",
    "hub_reference": "INSERT INTO hub_aas_instance (hub_instance_key, ingested_aas_instance_id) VALUES (1, %(instance)s)",
}


@pytest.mark.parametrize("code", list(_BUSY))
def test_도는_작업_켜진_서빙_Hub_참조가_있으면_까닭과_함께_거절한다(db_url, conn, admin, tmp_path, code):
    ids = _register(db_url, admin, 1)
    seeded = _engine_rows(conn, ids, admin)
    conn.execute(_BUSY[code], {**seeded, "instance": ids.aas_instance_id})
    before = _snapshot(conn)
    preview = d.delete_plan(db_url, ids.ai_model_version_id, admin)
    assert [b["code"] for b in preview["blockers"]] == [code]
    error = _refused(db_url, ids.ai_model_version_id, admin, tmp_path)
    assert (error.status, error.code, error.reason) == (409, "registration.delete_blocked", code)
    assert _snapshot(conn) == before and list(tmp_path.iterdir()) == []


def test_서빙이_재우는_중이면_거절하고_failed_짝은_지워진다(db_url, conn, admin, tmp_path):
    ids = _register(db_url, admin, 1)
    _engine_rows(conn, ids, admin)
    conn.execute("UPDATE model_serving SET state='sleeping', desired_state='off'")
    assert _refused(db_url, ids.ai_model_version_id, admin, tmp_path).reason == "serving_on"
    conn.execute("UPDATE model_serving SET state='failed', desired_state='on', error_code='serving.container_exited'")
    assert _delete(db_url, ids.ai_model_version_id, admin, tmp_path)["counts"]["model_serving"] == 1


def test_다른_연결이_작업_행을_쥐고_있으면_기다리지_않고_거절한다(db_url, conn, admin, tmp_path):
    ids = _register(db_url, admin, 1)
    seeded = _engine_rows(conn, ids, admin)
    fingerprint = d.delete_plan(db_url, ids.ai_model_version_id, admin)["fingerprint"]
    with psycopg.connect(db_url) as worker:
        worker.execute("SELECT 1 FROM prep_job WHERE prep_job_id = %s FOR UPDATE", (seeded["prep"],))
        with pytest.raises(RegistrationError) as err:
            d.delete_pair(db_url, ids.ai_model_version_id, fingerprint, admin, str(tmp_path))
        worker.rollback()
    assert (err.value.status, err.value.code) == (409, "registration.delete_busy")


def test_미리보기_뒤에_바뀌면_409_이고_지우지_않는다(db_url, conn, admin, tmp_path):
    ids = _register(db_url, admin, 1)
    fingerprint = d.delete_plan(db_url, ids.ai_model_version_id, admin)["fingerprint"]
    _engine_rows(conn, ids, admin)
    before = _snapshot(conn)
    with pytest.raises(RegistrationError) as err:
        d.delete_pair(db_url, ids.ai_model_version_id, fingerprint, admin, str(tmp_path))
    assert (err.value.status, err.value.code) == (409, "registration.delete_plan_changed")
    assert _snapshot(conn) == before and list(tmp_path.iterdir()) == []


def test_되살림_자리가_없거나_파일을_못_쓰면_지우지_않는다(db_url, conn, admin, tmp_path, monkeypatch):
    ids = _register(db_url, admin, 1)
    before = _snapshot(conn)
    fingerprint = d.delete_plan(db_url, ids.ai_model_version_id, admin)["fingerprint"]
    for directory in (None, str(tmp_path / "없음")):
        with pytest.raises(RegistrationError) as err:
            d.delete_pair(db_url, ids.ai_model_version_id, fingerprint, admin, directory)
        assert (err.value.status, err.value.code) == (503, "registration.restore_dir_missing")

    def full(*_a):
        raise OSError("disk full")

    monkeypatch.setattr(d, "_write_file", full)
    assert _refused(db_url, ids.ai_model_version_id, admin, tmp_path).code == "registration.restore_unwritable"
    assert _snapshot(conn) == before


def test_학습으로_생긴_버전이_있으면_거절하고_그_버전을_지우면_원래_것도_지울_수_있다(db_url, conn, admin, tmp_path):
    base = _register(db_url, admin, 1)
    seeded = _engine_rows(conn, base, admin)
    child = _register(db_url, admin, 2, dataset=_dataset(content_hash="1" * 64, product="urn:test:dataset:1"))
    conn.execute("UPDATE train_result SET produced_model_version_id = %s WHERE train_result_id = %s",
                 (child.ai_model_version_id, seeded["result"]))
    preview = d.delete_plan(db_url, base.ai_model_version_id, admin)
    assert [b["code"] for b in preview["blockers"]] == ["child_versions"]
    assert preview["blockers"][0]["items"] == [f"{child.ai_model_version_id} · 모델2"]
    assert _refused(db_url, base.ai_model_version_id, admin, tmp_path).reason == "child_versions"

    linked = _snapshot(conn)
    done = _delete(db_url, child.ai_model_version_id, admin, tmp_path)
    assert _one(conn, "SELECT produced_model_version_id IS NULL FROM train_result WHERE train_result_id = %s", seeded["result"])
    assert _one(conn, "SELECT count(*) FROM ai_dataset WHERE ai_dataset_id = %s", base.ai_dataset_id) == 1  # 나눠 쓴 데이터셋
    conn.execute((tmp_path / done["restore_file"]).read_text(encoding="utf-8"))
    assert _snapshot(conn) == linked  # 학습 결과의 이음까지 되살린다
    _delete(db_url, child.ai_model_version_id, admin, tmp_path)
    _delete(db_url, base.ai_model_version_id, admin, tmp_path)
    assert _one(conn, "SELECT count(*) FROM model_version") == 0


def test_같은_모델의_뒤_버전만_지우면_짝과_모델은_남고_current_가_돌아온다(db_url, conn, admin, tmp_path):
    first = _register(db_url, admin, 1)
    columns = "ai_model_id, storage_object_id, storage, content_hash, contact_information, kind_of_learning, inputs, outputs," \
              " training_results, details, ai_type_specific_information"
    later = _one(conn, f"INSERT INTO model_version (version, {columns}) SELECT '2', {columns} FROM model_version"
                       " WHERE ai_model_version_id = %s RETURNING ai_model_version_id", first.ai_model_version_id)
    conn.execute("UPDATE ai_model SET current_model_version_id = %s", (later,))
    before = _snapshot(conn)
    preview = d.delete_plan(db_url, later, admin)
    assert preview["whole_pair"] is False and preview["counts"] == {"model_version": 1}  # 객체 행은 첫 버전이 쓴다
    done = _delete(db_url, later, admin, tmp_path)
    assert _one(conn, "SELECT current_model_version_id FROM ai_model") == first.ai_model_version_id
    assert _one(conn, "SELECT count(*) FROM aas_instance") == 1
    conn.execute((tmp_path / done["restore_file"]).read_text(encoding="utf-8"))
    assert _snapshot(conn) == before


def test_나눠_쓰는_데이터셋_객체와_미정_데이터셋은_남는다(db_url, conn, admin, tmp_path):
    shared = _dataset(content_hash="9" * 64, product="urn:test:dataset:shared")
    a = _register(db_url, admin, 1, dataset=shared, bundle_char="c")
    b = _register(db_url, admin, 2, dataset=shared, bundle_char="c")
    undecided = _register(db_url, admin, 3, dataset=None)
    assert a.bundle_storage_object_id == b.bundle_storage_object_id and a.ai_dataset_id == b.ai_dataset_id
    preview = d.delete_plan(db_url, a.ai_model_version_id, admin)
    assert preview["kept_dataset"] and "ai_dataset" not in preview["counts"] and preview["counts"]["storage_object"] == 1
    _delete(db_url, a.ai_model_version_id, admin, tmp_path)
    _delete(db_url, undecided.ai_model_version_id, admin, tmp_path)
    assert _one(conn, "SELECT count(*) FROM storage_object WHERE storage_object_id = %s", b.bundle_storage_object_id) == 1
    assert _one(conn, "SELECT count(*) FROM ai_dataset") == 2  # 미정 + 나눠 쓴 것
    assert _one(conn, "SELECT count(*) FROM dataset_version") == 1


def test_대신된_흔적은_같은_AAS_같은_판_것만_함께_지운다(db_url, conn, admin, tmp_path):
    def failed(ids):
        conn.execute("INSERT INTO prep_job (ai_model_version_id, status, claimed_at, finished_at, error_code, trace_id,"
                     " global_trace_id, created_by_app_user_id) VALUES (%s,'failed',now(),now(),'prep.output_mismatch','t','g',%s)",
                     (ids.ai_model_version_id, admin))

    failed(_register(db_url, admin, 2, aas="urn:test:aas:x", label="2_0"))
    other = _register(db_url, admin, 3, aas="urn:test:aas:x", label="2_0", supersede=True)  # 다른 판 이름의 흔적 + 지금 것
    only_other = _snapshot(conn)
    failed(_register(db_url, admin, 1, aas="urn:test:aas:x"))
    target = _register(db_url, admin, 1, aas="urn:test:aas:x", supersede=True, bundle_char="c")
    assert target.superseded_version_id is not None and other.superseded_version_id is not None
    preview = d.delete_plan(db_url, target.ai_model_version_id, admin)
    assert preview["counts"]["model_version"] == 2 and preview["counts"]["aas_instance"] == 2
    _delete(db_url, target.ai_model_version_id, admin, tmp_path)
    assert _snapshot(conn) == only_other


def test_다른_모델로_잠겨_대신된_흔적은_새_짝을_지울_때_엔진_행까지_함께_지운다(db_url, conn, admin, tmp_path):
    # 0277: 잠긴 옛 판에는 검사 성공 · 준비 결과 · 서빙 명세 · 꺼진 서빙 행이 있다. 대신하기가 남긴 흔적(0262 와 같은 판 이름)으로 0254 가 함께 찾는다
    old = _register(db_url, admin, 1, aas="urn:test:aas:x")
    v = old.ai_model_version_id
    prep = _one(conn, "INSERT INTO prep_job (ai_model_version_id, status, claimed_at, finished_at, scan_verdict, target_file_hash,"
                      " trace_id, global_trace_id, created_by_app_user_id) VALUES (%s,'succeeded',now(),now(),'clean',%s,'t','g',%s)"
                      " RETURNING prep_job_id", v, "f" * 64, admin)
    spec = _one(conn, "INSERT INTO model_file_spec (ai_model_version_id, prep_job_id, probe_state, parser_version,"
                      " feature_names_detected) VALUES (%s,%s,'full','1', ARRAY['x']) RETURNING model_file_spec_id", v, prep)
    conn.execute("INSERT INTO serving_spec (ai_model_version_id, model_file_spec_id, modality, readiness_state, source_conflict, provenance)"
                 " VALUES (%s,%s,'tabular','risk',%s,'real')",
                 (v, spec, Jsonb({"output_names": {"declared": ["a"], "answer_keys": ["b"]}})))
    conn.execute("INSERT INTO serving_feature (ai_model_version_id, order_index, name, dtype, source) VALUES (%s,0,'x','float','aas')", (v,))
    conn.execute("INSERT INTO model_serving (ai_model_version_id) VALUES (%s)", (v,))
    conn.execute("INSERT INTO model_profile (ai_model_version_id, online_fixed_ms) VALUES (%s, 1.5)", (v,))  # 엔진이 검사 뒤 쓰는 성능 값(3400 실물)
    new = _register(db_url, admin, 1, aas="urn:test:aas:x", supersede=True, bundle_char="c")
    assert new.superseded_version_id == v
    preview = d.delete_plan(db_url, new.ai_model_version_id, admin)
    assert preview["counts"]["model_version"] == 2 and preview["counts"]["serving_spec"] == 1
    _delete(db_url, new.ai_model_version_id, admin, tmp_path)
    for table in ("model_version", "prep_job", "model_file_spec", "serving_spec", "serving_feature", "model_serving", "model_profile", "aas_instance"):
        assert _one(conn, f"SELECT count(*) FROM {table}") == 0, table
