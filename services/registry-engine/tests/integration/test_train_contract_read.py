"""목록 · 한 건 읽기의 게으른 맞추기 통합 시험 — 실제 PostgreSQL · 실제 읽기 경로. 못 보는 것: 엔진 꼴(엔진은 가짜 응답), 시간 상한."""
import pytest
from fastapi.testclient import TestClient

from app import db_contract, db_read, main
from app.deploy_engine import EngineRead
from app.register import Deps
from tests.integration.test_db import _register
from tests.integration.test_train_contract_db import KEY, _ds, _meta
from tests.test_register import HEADERS, Spy

pytestmark = pytest.mark.pg


def test_화면_없이_목록_읽기만으로_메타가_채워지고_다음_읽기는_엔진을_다시_부르지_않는다(db_url, conn, actor_id):
    # 엔진은 가짜(판 상태 · 계약 응답) — 엔진 꼴은 못 본다. 읽기 경로 · 실제 DB 쓰기 · 행 꼴은 실제다.
    ids = _register(db_url, actor_id, dataset=_ds())
    vid = ids.ai_model_version_id
    form = {"ai_model_version_id": vid, "trainable": True, "reason": None, "algorithm": "xgboost"}
    reads = []
    spy = Spy()
    main._state.clear()
    main._state["deps"] = Deps(
        spy, spy, spy.register_rows, spy.prepare, db_url, "bkt", spy.actor_exists,
        list_registrations=lambda limit: db_read.list_registrations(db_url, limit),
        get_registration=lambda v: db_read.get_registration(db_url, v),
        model_status=lambda v: reads.append(v) or EngineRead(True, 200, {"prepare": {"status": "succeeded"}}, None),
        read_train_contract=lambda v: EngineRead(True, 200, {"provenance": "real", "metadata_form": form}, None),
        write_train_contract=lambda v, f: db_contract.write_train_contract(db_url, v, f),
    )
    try:
        client = TestClient(main.app)
        first = client.get("/model-registrations", headers=HEADERS)
        assert first.status_code == 200
        assert first.json()["items"][0]["train_contract"] == {"present": True, "notice": None}
        assert _meta(conn, ids.aid_version_id)[KEY] == {str(vid): form}
        again = client.get(f"/model-registrations/{vid}", headers=HEADERS).json()
        assert again["train_contract"] == {"present": True, "notice": None} and reads == [vid]
    finally:
        main._state.clear()
