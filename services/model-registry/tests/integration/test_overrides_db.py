"""어긋남 칸 고침 쓰기 통합 시험 — 실제 PostgreSQL (pg 표시). 못 보는 것: 엔진이 이 칸을 읽는 길(엔진 쪽 0153), 동시 쓰기 경쟁."""
import copy

import pytest

from app.db_overrides import registration_owner, write_overrides
from tests.integration.test_db import COLUMNS, _register

pytestmark = pytest.mark.pg

ENTRY = {"value": "label", "source": "user", "aas_value": "Torque", "conflict": "output_target", "actor": 1, "at": "2026-11-25T17:00:00+00:00"}


def _details(conn, vid):
    return conn.execute("SELECT details FROM model_version WHERE ai_model_version_id=%s", (vid,)).fetchone()[0]


def test_고침은_overrides_칸만_더하고_AAS에서_온_칸_기존_registry_값_다른_열은_그대로이다(db_url, conn, actor_id):
    conn.execute("TRUNCATE audit_log")
    ids = _register(db_url, actor_id)
    vid = ids.ai_model_version_id
    conn.execute(
        "UPDATE model_version SET details = details || %s::jsonb WHERE ai_model_version_id=%s",
        ('{"_registry": {"python_version": {"value": "3.12", "source": "screen"}}}', vid),
    )
    before = _details(conn, vid)
    others = conn.execute("SELECT inputs, outputs, content_hash FROM model_version WHERE ai_model_version_id=%s", (vid,)).fetchone()
    assert registration_owner(db_url, vid) == actor_id

    assert write_overrides(db_url, vid, {"output_target": ENTRY}, actor_id) == "written"
    assert write_overrides(db_url, vid, {"class_labels": {**ENTRY, "value": ["a"]}}, actor_id) == "written"  # 둘째 고침이 첫째를 지우지 않는다

    after = _details(conn, vid)
    expect = copy.deepcopy(before)
    expect["_registry"]["overrides"] = {"output_target": ENTRY, "class_labels": {**ENTRY, "value": ["a"]}}
    assert after == expect
    assert after["note"] == COLUMNS["details"]["note"]  # AAS 에서 온 칸
    assert conn.execute("SELECT inputs, outputs, content_hash FROM model_version WHERE ai_model_version_id=%s", (vid,)).fetchone() == others
    audit = conn.execute("SELECT action, actor_app_user_id, target_id FROM audit_log WHERE action='model.override'").fetchall()
    assert audit == [("model.override", actor_id, vid)] * 2

    assert write_overrides(db_url, vid, {"output_target": {**ENTRY, "value": "y"}}, actor_id) == "written"  # 같은 칸은 새 값으로 덮는다
    assert _details(conn, vid)["_registry"]["overrides"]["output_target"]["value"] == "y"


def test_registry가_없던_details에도_쓰고_없는_판은_404이다(db_url, conn, actor_id):
    from app.errors import RegistrationError

    ids = _register(db_url, actor_id)
    assert "_registry" not in _details(conn, ids.ai_model_version_id)
    write_overrides(db_url, ids.ai_model_version_id, {"output_target": ENTRY}, actor_id)
    assert _details(conn, ids.ai_model_version_id)["_registry"] == {"overrides": {"output_target": ENTRY}}
    with pytest.raises(RegistrationError) as e:
        write_overrides(db_url, ids.ai_model_version_id + 99, {"output_target": ENTRY}, actor_id)
    assert e.value.status == 404
    assert registration_owner(db_url, ids.ai_model_version_id + 99) is None
