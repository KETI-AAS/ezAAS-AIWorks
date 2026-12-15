"""감사 쓰기 통합 시험 — 실제 PostgreSQL (pg 표시). 못 보는 것: HTTP 머리글에서 요청 ID 가 오는 길(단위 시험), 엔진이 쓰는 감사 행."""
import json
import uuid

import pytest

from app.audit import ALLOWED_DETAIL
from app.db_contract import write_train_contract
from app.errors import RegistrationError
from app.logsetup import request_id_var
from app.db import register_rows
from tests.integration.test_db import AAS_JSON, COLUMNS, _ref, _register
from tests.integration.test_train_contract_db import FORM, _ds

pytestmark = pytest.mark.pg


def _audit_rows(conn):
    return conn.execute(
        "SELECT actor_kind, actor_app_user_id, action, target_table, target_id, request_id::text, result, detail"
        " FROM audit_log ORDER BY audit_log_id"
    ).fetchall()


@pytest.fixture
def rid():
    conn_token = request_id_var.set(str(uuid.uuid4()))
    yield request_id_var.get()
    request_id_var.reset(conn_token)


def test_모델_등록_한_번은_감사_한_행이고_요청_ID가_같고_detail에_표식_값이_없다(db_url, conn, actor_id, rid):
    conn.execute("TRUNCATE audit_log")
    ids = _register(db_url, actor_id, dataset=_ds())  # 파일 이름 b.zip · 해시 aaaa… · 이름 「모델」 이 들어간 등록
    (row,) = _audit_rows(conn)
    assert row[:7] == ("user", actor_id, "model.register", "model_version", ids.ai_model_version_id, rid, "ok")
    detail = row[7]
    assert set(detail) <= ALLOWED_DETAIL
    assert detail["ai_model_id"] == ids.ai_model_id and detail["aas_instance_id"] == ids.aas_instance_id
    text = json.dumps(detail, ensure_ascii=False)
    for marker in ("b.zip", "a" * 12, "모델", "urn:test", "m.aasx"):
        assert marker not in text


def test_등록이_실패하면_감사_행도_남지_않고_계약_맞추기는_쓴_때만_한_행(db_url, conn, actor_id, rid):
    conn.execute("TRUNCATE audit_log")
    with pytest.raises(RegistrationError):
        _register(db_url, actor_id, aas_identifier=None)
    assert _audit_rows(conn) == []
    ids = _register(db_url, actor_id, dataset=_ds())
    conn.execute("TRUNCATE audit_log")
    vid = ids.ai_model_version_id
    assert write_train_contract(db_url, vid, FORM) == "written"  # 감사 없는 길(읽기 때 · 명령)
    assert _audit_rows(conn) == []
    other = {**FORM, "task": "classification"}
    assert write_train_contract(db_url, vid, other, audit_actor=actor_id) == "written"
    assert write_train_contract(db_url, vid, other, audit_actor=actor_id) == "unchanged"  # 안 쓰면 감사도 없다
    (row,) = _audit_rows(conn)
    assert row[:7] == ("user", actor_id, "train_contract.sync", "model_version", vid, rid, "ok")
    assert row[7] == {"status": "written"}


def test_학습_번호_등록은_다른_action과_학습_번호를_남기고_허용_밖_detail이면_등록도_남지_않는다(db_url, conn, actor_id, rid):
    conn.execute("TRUNCATE audit_log")
    kw = dict(actor_id=actor_id, bundle=_ref("m/b.zip", "b.zip", "a"), aasx=_ref("m/m.aasx", "m.aasx", "b"),
              name="모델", task_type="regression", product_aas_identifier="urn:test:model:1", columns=COLUMNS,
              aas_identifier="urn:test:aas:1", aas_version_label="1.0", aas_json=AAS_JSON, dataset=_ds())
    with pytest.raises(ValueError):
        register_rows(db_url, **kw, audit_action="model.register_from_train", audit_extra={"file_name": "b.zip"})
    assert conn.execute("SELECT count(*) FROM model_version").fetchone()[0] == 0 and _audit_rows(conn) == []
    ids = register_rows(db_url, **kw, audit_action="model.register_from_train", audit_extra={"train_job_id": 31})
    (row,) = _audit_rows(conn)
    assert row[2:5] == ("model.register_from_train", "model_version", ids.ai_model_version_id)
    assert row[7]["train_job_id"] == 31 and set(row[7]) <= ALLOWED_DETAIL
