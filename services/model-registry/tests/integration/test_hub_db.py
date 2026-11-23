"""Hub 동기화 표 읽기 통합 시험 — 실제 PostgreSQL (pg 표시). 못 보는 것: 진짜 Hub 가 채운 큰 행(크기는 단위 시험), 서버2 운영 DB.
시험 PG 에만 작은 hub 행을 넣는다. 읽기 길(db_hub)은 쓰기를 못 한다는 것도 본다."""
import json

import psycopg
import pytest

from app import db_hub
from app.errors import RegistrationError

pytestmark = pytest.mark.pg


def _put(conn, key, name, *, deleted="N", status="success", updated="2026-11-10T00:00:00Z", asset="urn:a:1", ident=None,
         submodels=True):
    shells = [{"id": ident or f"urn:aas:{key}", "idShort": f"S{key}", "assetInformation": {"globalAssetId": asset}}]
    conn.execute(
        "INSERT INTO hub_aas_instance (hub_instance_key, hub_instance_name, aas_identifier, aas_id_short, hub_is_deleted,"
        " hub_status, hub_updated_at, hub_submodel_count, aas_shells_json, aas_submodels_json, aas_concept_desc_json)"
        " VALUES (%s,%s,%s,%s,%s,%s,%s,2,%s::jsonb,%s::jsonb,%s::jsonb)",
        (key, name, ident or f"urn:aas:{key}", f"S{key}", deleted, status, updated, json.dumps(shells),
         json.dumps([{"id": f"urn:sm:{key}", "idShort": "Nameplate"}] if submodels else []), "[]"),
    )


def _sub(conn, key, sub_key, capa, missing=None, body=None):
    conn.execute(
        "INSERT INTO hub_aas_instance_submodel (hub_instance_key, hub_submodel_key, capa_submodel_type, missing_since,"
        " submodel_json) VALUES (%s,%s,%s,%s,%s::jsonb)",
        (key, sub_key, capa, missing, json.dumps(body) if body is not None else None))


@pytest.fixture
def hub(conn):
    conn.execute("TRUNCATE hub_aas_instance, hub_aas_instance_submodel, hub_sync_state RESTART IDENTITY")
    _put(conn, 1, "Delta Robot", updated="2026-11-01T00:00:00Z")
    _put(conn, 2, "Himold 100%_CNC", updated="2026-11-12T00:00:00Z", status="fail")
    _put(conn, 3, "Old Gone", deleted="Y", updated="2026-11-13T00:00:00Z")
    _sub(conn, 1, 11, "AID")
    _sub(conn, 1, 12, "AIMN")
    _sub(conn, 1, 13, None)
    _sub(conn, 1, 14, "AIDEPLOY", missing="2026-11-05T00:00:00Z")
    _sub(conn, 2, 21, "AID")
    return conn


def _list(db_url, **kw):
    args = {"q": "", "include_deleted": False, "limit": 20, "offset": 0, **kw}
    return db_hub.list_instances(db_url, **args)


def test_지워진_것은_기본으로_숨기고_새_것이_앞이다(db_url, hub):
    raw = _list(db_url)
    assert [r[0] for r in raw["rows"]] == [2, 1] and raw["total"] == 2
    assert raw["rows"][0][7] == "fail"  # 상태는 그대로 실린다
    shown = _list(db_url, include_deleted=True)
    assert [r[0] for r in shown["rows"]] == [3, 2, 1] and shown["total"] == 3


def test_서브모델_종류는_빈_것과_사라진_것을_빼고_모은다(db_url, hub):
    raw = _list(db_url)
    assert raw["contains"] == {1: ["AID", "AIMN"], 2: ["AID"]}


def test_찾기는_이름_식별자_idShort_키로_찾고_퍼센트_밑줄은_글자_그대로다(db_url, hub):
    assert [r[0] for r in _list(db_url, q="delta")["rows"]] == [1]
    assert [r[0] for r in _list(db_url, q="urn:aas:2")["rows"]] == [2]
    assert [r[0] for r in _list(db_url, q="S1")["rows"]] == [1]
    assert [r[0] for r in _list(db_url, q="2")["rows"]] == [2]  # 키 일치(식별자에도 걸리는 것 포함)
    assert [r[0] for r in _list(db_url, q="100%_C")["rows"]] == [2]
    assert _list(db_url, q="%")["total"] == 1  # 이름에 % 가 든 것만
    assert _list(db_url, q="없는이름")["rows"] == []


def test_쪽_나누기는_전체_수를_그대로_준다(db_url, hub):
    first = _list(db_url, limit=1)
    second = _list(db_url, limit=1, offset=1)
    assert [r[0] for r in first["rows"]] == [2] and [r[0] for r in second["rows"]] == [1]
    assert first["total"] == second["total"] == 2
    assert _list(db_url, limit=1, offset=5)["rows"] == []


def test_동기화_상태가_있으면_함께_온다(db_url, hub, conn):
    assert _list(db_url)["sync"] is None
    conn.execute(
        "INSERT INTO hub_sync_state (target, last_delta_run_at, last_run_at, consecutive_failures, last_error)"
        " VALUES ('aas_instance', '2026-11-13T05:40:00Z', '2026-11-23T08:13:00Z', 3, 'SchemaDriftError: x')")
    sync = _list(db_url)["sync"]
    assert sync[2] == 3 and sync[3].startswith("SchemaDriftError")


def test_구조_칸은_키로_읽고_없으면_None_이다(db_url, hub):
    shells, submodels, concepts, deleted, source = db_hub.get_environment_columns(db_url, 1)
    assert shells[0]["idShort"] == "S1" and submodels[0]["id"] == "urn:sm:1" and concepts == [] and deleted == "N"
    assert source == "instance"
    assert db_hub.get_environment_columns(db_url, 99) is None


def test_인스턴스_서브모델_칸이_비면_서브모델_표의_JSON_으로_채우고_사라진_것은_뺀다(db_url, conn):
    conn.execute("TRUNCATE hub_aas_instance, hub_aas_instance_submodel RESTART IDENTITY")
    _put(conn, 7, "Empty Json", submodels=False)
    _sub(conn, 7, 30, "AIMN", body=[{"id": "urn:sm:b", "idShort": "AIModelNameplate"}])  # 진짜 칸은 한 겹 배열로 감싼 꼴
    _sub(conn, 7, 20, "AID", body={"id": "urn:sm:a", "idShort": "AIDataset"})  # 객체 그대로여도 받는다
    _sub(conn, 7, 40, "AID", missing="2026-11-05T00:00:00Z", body={"id": "urn:sm:gone", "idShort": "Gone"})
    _sub(conn, 7, 50, None, body=None)  # 내용 없는 줄은 뺀다
    shells, submodels, _concepts, _deleted, source = db_hub.get_environment_columns(db_url, 7)
    assert source == "submodel_table"
    assert [s["id"] for s in submodels] == ["urn:sm:a", "urn:sm:b"]  # 서브모델 키 차례
    assert shells[0]["idShort"] == "S7"


def test_읽기_연결은_쓰기를_못_한다(db_url, hub):
    with db_hub._connect(db_url) as c:
        with pytest.raises(psycopg.errors.ReadOnlySqlTransaction):
            c.execute("UPDATE hub_aas_instance SET hub_instance_name = 'x'")


def test_닿지_못하면_503_이다():
    with pytest.raises(RegistrationError) as e:
        _list("postgresql://nobody@127.0.0.1:1/none")
    assert e.value.status == 503 and e.value.retryable is True
