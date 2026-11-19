"""학습 번호로 등록 — 실제 PostgreSQL 17 에 행을 쓰고 이어하기를 본다(pg 표시).

이 시험이 못 보는 것: 실제 엔진(받기 스트림 · 머리글 · 잇기 응답) · 실제 객체 저장소. 엔진 받기 · 잇기 · 준비와 저장소는
가짜 어댑터(TrainSpy)다. 진짜인 것은 행 쓰기(register_rows)와 이어하기가 쓰는 읽기(find_by_aas)와 행위자 확인뿐이다.
"""
import psycopg
import pytest

from app import db, db_read
from app.de import EngineFailure, LinkResult
from app.errors import RegistrationError
from app.register import Deps
from app.train_register import register_from_train
from tests.test_register import _make_aasx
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
    assert err.value.code == "registration.de_unreachable"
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
