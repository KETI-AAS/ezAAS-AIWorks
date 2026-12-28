"""Hub 동기화 표 읽기 통합 시험 — 실제 PostgreSQL (pg 표시). 못 보는 것: 진짜 Hub 가 채운 큰 행(크기는 단위 시험), 서버2 운영 DB.
시험 PG 에만 작은 hub 행을 넣는다. 읽기 길(db_hub)은 쓰기를 못 한다는 것도 본다."""
import functools
import json

import psycopg
import pytest

from app import aasx, db, db_hub, hub_view
from app.db import register_rows
from app.deploy_engine import PrepareResult
from app.errors import RegistrationError
from app.register import AasxRef, BundleInfo, Deps, register_model
from tests.integration.test_db import AAS_JSON, COLUMNS, _ref
from tests.integration.test_supersede_db import LOCKED, _prep, _spec
from tests.test_register import _make_aasx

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
    _put(conn, 2, "Sample 100%_CNC", updated="2026-11-12T00:00:00Z")
    _put(conn, 3, "Old Gone", deleted="Y", updated="2026-11-13T00:00:00Z")
    _sub(conn, 1, 11, "AID")
    _sub(conn, 1, 12, "AIMN")
    _sub(conn, 1, 13, None)
    _sub(conn, 1, 14, "AIDEPLOY", missing="2026-11-05T00:00:00Z")
    _sub(conn, 2, 21, "AID")
    _sub(conn, 2, 22, "AIMN")
    return conn


@pytest.fixture
def hub_filtered(hub, conn):
    """목록 조건(0134)에서 하나씩 빠지는 인스턴스들 — 지움(3)은 hub 에 이미 있다. 4 fail · 5 AID 만 · 6 AIMN 만 · 9 AIMN 줄이 사라짐 · 10 서브모델 없음."""
    _put(conn, 4, "Failed One", status="fail")
    _put(conn, 5, "Only AID")
    _put(conn, 6, "Only AIMN")
    _put(conn, 9, "Gone AIMN")
    _put(conn, 10, "No Subs")
    for key, kinds in {4: ("AID", "AIMN"), 5: ("AID",), 6: ("AIMN",), 9: ("AID",)}.items():
        for i, kind in enumerate(kinds):
            _sub(conn, key, key * 10 + i, kind)
    _sub(conn, 9, 91, "AIMN", missing="2026-11-05T00:00:00Z")
    return conn


def _list(db_url, **kw):
    args = {"q": "", "include_deleted": False, "limit": 20, "offset": 0, **kw}
    return db_hub.list_instances(db_url, **args)


def test_지워진_것은_기본으로_숨기고_새_것이_앞이다(db_url, hub):
    raw = _list(db_url)
    assert [r[0] for r in raw["rows"]] == [2, 1] and raw["total"] == 2
    assert raw["rows"][0][7] == "success"  # 상태는 그대로 실린다(fail 이 실리는 것은 아래 새 시험의 include_deleted)
    shown = _list(db_url, include_deleted=True)
    assert [r[0] for r in shown["rows"]] == [3, 2, 1] and shown["total"] == 3


def test_서브모델_종류는_빈_것과_사라진_것을_빼고_모은다(db_url, hub):
    raw = _list(db_url)
    assert raw["contains"] == {1: ["AID", "AIMN"], 2: ["AID", "AIMN"]}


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


def test_기본_목록은_지움_fail_AID만_AIMN만_사라진_줄_서브모델_없음을_모두_숨긴다(db_url, hub_filtered):
    raw = _list(db_url)
    assert [r[0] for r in raw["rows"]] == [2, 1] and raw["total"] == 2
    # 거르기 전 수 = 지워지지 않은 전체(1 2 4 5 6 9 10). 찾기 · 조건과 상관없다
    assert raw["total_not_deleted"] == 7
    assert _list(db_url, q="Only")["total"] == 0 and _list(db_url, q="Only")["total_not_deleted"] == 7


def test_조건_셋_각각이_따로_빠뜨린다(db_url, hub_filtered):
    for name, why in {"Old Gone": "지움", "Failed One": "fail", "Only AID": "AID 만", "Only AIMN": "AIMN 만",
                      "Gone AIMN": "AIMN 줄 사라짐(missing_since)", "No Subs": "서브모델 없음"}.items():
        assert _list(db_url, q=name)["rows"] == [], why  # 이름으로 정확히 찾아도 안 나온다
        assert [r[0] for r in _list(db_url, q=name, include_deleted=True)["rows"]] != [], why  # 풀면 나온다
    assert [r[0] for r in _list(db_url, q="Delta")["rows"]] == [1]  # 조건 안의 것은 찾기에 그대로 잡힌다


def test_include_deleted_는_조건을_풀어_지금처럼_다_보인다(db_url, hub_filtered):
    shown = _list(db_url, include_deleted=True, limit=100)
    assert sorted(r[0] for r in shown["rows"]) == [1, 2, 3, 4, 5, 6, 9, 10] and shown["total"] == 8
    assert {r[0]: r[7] for r in shown["rows"]}[4] == "fail"  # fail 상태가 실린다
    assert shown["total_not_deleted"] == 7  # 지움(3)은 거르기 전 수에서도 빠진다


def test_상세도_같은_조건_조건_밖은_404_목록_밖_코드_표에_없으면_None(db_url, hub_filtered):
    assert db_hub.get_environment_columns(db_url, 1)[0][0]["idShort"] == "S1"
    for key in (3, 4, 5, 6, 9, 10):
        with pytest.raises(RegistrationError) as e:
            db_hub.get_environment_columns(db_url, key)
        assert e.value.status == 404 and e.value.code == "registration.hub_instance_not_in_list", key
    assert db_hub.get_environment_columns(db_url, 99) is None  # 표에 없음 — 목록 밖과 다른 코드(라우트가 not_found)


def test_상세도_include_deleted_면_조건_없이_연다(db_url, hub_filtered):
    for key in (3, 4, 5, 6, 9, 10):
        assert db_hub.get_environment_columns(db_url, key, include_deleted=True)[0][0]["idShort"] == f"S{key}"
    assert db_hub.get_environment_columns(db_url, 99, include_deleted=True) is None


class _FakeStore:
    """저장소만 가짜(이 시험은 DB 행 쓰기를 본다)."""

    def __init__(self):
        self.keys = set()

    def exists(self, key):
        return key in self.keys

    def upload(self, path, key, content_type):
        self.keys.add(key)


def _mirror_row(conn, key, aasx_path):
    """합성 AASX 의 셸 · 서브모델을 거울 표 칸에 넣고 목록 조건(success · AID · AIMN)을 채운다."""
    env = aasx.read_environment(aasx_path)["environment"]
    conn.execute("TRUNCATE hub_aas_instance, hub_aas_instance_submodel, hub_sync_state RESTART IDENTITY")
    conn.execute(
        "INSERT INTO hub_aas_instance (hub_instance_key, hub_instance_name, aas_identifier, aas_id_short, hub_is_deleted,"
        " hub_status, hub_updated_at, hub_submodel_count, aas_shells_json, aas_submodels_json, aas_concept_desc_json)"
        " VALUES (%s,'Mirror One','urn:test:shell:1','S1','N','success','2026-11-10T00:00:00Z',2,%s::jsonb,%s::jsonb,%s::jsonb)",
        (key, json.dumps(env["assetAdministrationShells"]), json.dumps(env["submodels"]), json.dumps(env["conceptDescriptions"])))
    _sub(conn, key, key * 10 + 1, "AID")
    _sub(conn, key, key * 10 + 2, "AIMN")


def _register_mirror(db_url, actor_id, key, tmp_path):
    bundle = tmp_path / "bundle.zip"
    bundle.write_bytes(b"zipbytes")
    deps = Deps(_FakeStore(), None, db.register_rows, lambda v, a: PrepareResult(True, 202, {"job_id": 1, "status": "queued"}, None),
                db_url, "aas-models", lambda a: True, hub_environment_columns=functools.partial(db_hub.get_environment_columns, db_url))
    info = BundleInfo(str(bundle), "a" * 64, 8, "model.zip")
    return register_model(deps, info, actor_id=actor_id, aasx_ref=AasxRef("mirror", str(key)), name="거울 모델",
                          task_type="classification", python_version=None)


def test_거울_표_자료로_진짜_등록_행이_써지고_AASX_저장_객체가_포장_이름으로_생긴다(db_url, conn, actor_id, tmp_path):
    _mirror_row(conn, 5, _make_aasx(tmp_path))
    ids = _register_mirror(db_url, actor_id, 5, tmp_path)
    count = lambda table: conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0]  # noqa: E731
    assert (count("ai_model"), count("model_version"), count("aas_composition"), count("aas_instance")) == (1, 1, 1, 1)
    assert conn.execute("SELECT aas_identifier FROM aas_instance").fetchone()[0] == "urn:test:shell:1"
    assert conn.execute("SELECT file_name FROM storage_object WHERE file_name LIKE '%.aasx'").fetchone()[0] == "hub-5.aasx"
    assert ids["aas_instance_id"] == conn.execute("SELECT aas_instance_id FROM aas_instance").fetchone()[0]


def test_같은_거울_자료를_두_번_등록하면_기존_409_aas_already_registered_이고_행이_늘지_않는다(db_url, conn, actor_id, tmp_path):
    _mirror_row(conn, 5, _make_aasx(tmp_path))
    _register_mirror(db_url, actor_id, 5, tmp_path)
    with pytest.raises(RegistrationError) as e:
        _register_mirror(db_url, actor_id, 5, tmp_path)
    assert (e.value.status, e.value.code) == (409, "registration.aas_already_registered")
    assert conn.execute("SELECT count(*) FROM model_version").fetchone()[0] == 1


def test_이미_등록됨은_지금_등록하면_거절될_줄만_참이다(db_url, hub, conn, actor_id):
    """1 대기(거절) · 2 검사 실패(다시 등록이 대신) · 20 판 이름 다름 · 21 셸 administration 판 · 22 묘비만 · 23 다른 모델 잠김."""
    def add(key, ident, label="1.0"):
        return register_rows(
            db_url, actor_id=actor_id, bundle=_ref(f"m/{key}.zip", "b.zip", "a"), aasx=_ref(f"m/{key}.aasx", "m.aasx", "b"), name=f"모델{key}",
            task_type="regression", product_aas_identifier=f"urn:test:model:{key}", columns=COLUMNS, aas_identifier=ident,
            aas_version_label=label, aas_json=AAS_JSON)

    for key in (20, 21, 22, 23):
        _put(conn, key, f"Row {key}")
        _sub(conn, key, key * 10, "AID")
        _sub(conn, key, key * 10 + 1, "AIMN")
    conn.execute("UPDATE hub_aas_instance SET aas_shells_json = jsonb_set(aas_shells_json, '{0,administration}',"
                 " '{\"version\": \"2\", \"revision\": \"1\"}') WHERE hub_instance_key = 21")
    add(1, "urn:aas:1")
    _prep(conn, add(2, "urn:aas:2").ai_model_version_id, actor_id, "failed")
    add(20, "urn:aas:20", "3.0")
    add(21, "urn:aas:21", "2.1")
    add(22, "urn:aas:22", "1.0~superseded-9")
    locked = add(23, "urn:aas:23").ai_model_version_id
    _prep(conn, locked, actor_id, "succeeded")
    _spec(conn, locked, LOCKED)

    def flags():
        raw = _list(db_url)
        return {i["instance_key"]: i["already_registered"] for i in hub_view.list_body(raw, 20, 0)["items"]}

    assert flags() == {1: True, 2: False, 20: False, 21: True, 22: False, 23: False}
    conn.execute("INSERT INTO model_serving (ai_model_version_id, desired_state, state, endpoint) VALUES (%s,'on','on','http://x')", (locked,))
    assert flags()[23] is True  # 서빙이 켜진 잠긴 판은 다시 등록도 거절된다
