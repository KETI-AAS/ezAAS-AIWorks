"""학습 데이터셋 사슬 쓰기 통합 시험(0245) — 실제 PostgreSQL 17 (pg 표시). 새 표 · 칸 없이 엔진 schema.sql 의 세 표만 쓴다."""
import pytest

from app.db_read import get_registration, list_registrations
from app.db_catalog import get_model
from app.db_training_dataset import link_ready_dataset, mark_link_failed
from app.catalog_view import model_body
from app.errors import RegistrationError
from tests.integration.test_dataset_file_db import _file
from tests.integration.test_db import _dataset, _register

pytestmark = pytest.mark.pg

# 엔진 training/repository.py ready_dataset_rows 의 조건과 같다(쓸 수 있는 데이터셋 = 지우지 않음 · 파일 정리 안 됨 · 파일 해시 있음) + 판 조건
_ENGINE_LIST = """
SELECT a.ai_ready_dataset_id, b.ai_model_version_id, a.column_count, a.format
FROM ai_ready_dataset a LEFT JOIN storage_object so ON so.storage_object_id = a.storage_object_id
LEFT JOIN dataset_build b ON b.dataset_build_id = a.dataset_build_id
WHERE NOT (a.deleted_at IS NOT NULL) AND NOT (so.purged_at IS NOT NULL) AND NOT (so.content_hash IS NULL)
  AND b.ai_model_version_id = %s ORDER BY a.ai_ready_dataset_id DESC
"""
_TABLES = ("storage_object", "legacy_dataset", "dataset_build", "ai_ready_dataset")


def _link(db_url, actor_id, version_id, f, **over):
    kw = dict(version_id=version_id, storage_object_id=f.storage_object_id, actor_id=actor_id, name="식각 데이터셋",
              version_label="1.0", record_count=7, column_count=3, source_uri="registry:dataset-upload/" + f.key.split("/")[1])
    return link_ready_dataset(db_url, **{**kw, **over})


def _count(conn, table):
    return conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0]


def test_한_번_이으면_세_표에_한_행씩이고_올리기_행을_그대로_가리키며_엔진_목록에_나온다(db_url, conn, actor_id):
    f = _file(db_url, actor_id, "e")
    ids = _register(db_url, actor_id, dataset=_dataset(), dataset_file=f)
    before = {t: _count(conn, t) for t in _TABLES}
    entry = _link(db_url, actor_id, ids.ai_model_version_id, f)
    assert {t: _count(conn, t) for t in _TABLES} == {**before, "legacy_dataset": 1, "dataset_build": 1, "ai_ready_dataset": 1}  # storage_object 는 그대로
    assert entry["state"] == "linked" and entry["storage_object_id"] == f.storage_object_id
    legacy = conn.execute("SELECT app_user_id, storage_object_id, name, source_uri, record_count, column_count, status, created_at"
                          " FROM legacy_dataset").fetchone()
    assert legacy[:7] == (actor_id, f.storage_object_id, "식각 데이터셋", "registry:dataset-upload/" + "e" * 64, 7, 3, "ready") and legacy[7]
    build = conn.execute("SELECT legacy_dataset_id, ai_model_version_id, current_step, completed_at FROM dataset_build").fetchone()
    assert build[:3] == (entry["legacy_dataset_id"], ids.ai_model_version_id, "completed") and build[3]
    ready = conn.execute("SELECT dataset_build_id, storage_object_id, name, format, version, record_count, column_count, deleted_at"
                         " FROM ai_ready_dataset").fetchone()
    assert ready == (entry["dataset_build_id"], f.storage_object_id, "식각 데이터셋", "csv", "1.0", 7, 3, None)
    assert conn.execute(_ENGINE_LIST, (ids.ai_model_version_id,)).fetchall() == [(entry["ai_ready_dataset_id"], ids.ai_model_version_id, 3, "csv")]


def test_판_details_에_번호가_적히고_다른_registry_칸과_details_칸은_그대로다(db_url, conn, actor_id):
    f = _file(db_url, actor_id, "e")
    ids = _register(db_url, actor_id, dataset=_dataset(), dataset_file=f)
    conn.execute("UPDATE model_version SET details = jsonb_build_object('note', '한글', '_registry', jsonb_build_object('aasx_source', 'mirror'))")
    entry = _link(db_url, actor_id, ids.ai_model_version_id, f)
    details = conn.execute("SELECT details FROM model_version").fetchone()[0]
    assert details == {"note": "한글", "_registry": {"aasx_source": "mirror", "training_dataset": entry}}
    assert set(entry) == {"state", "legacy_dataset_id", "dataset_build_id", "ai_ready_dataset_id", "storage_object_id"}


def test_details_가_사전이_아니거나_registry_가_없어도_쓴다(db_url, conn, actor_id):
    f = _file(db_url, actor_id, "e")
    ids = _register(db_url, actor_id, dataset=_dataset(), dataset_file=f)
    conn.execute("UPDATE model_version SET details = '[]'::jsonb")
    entry = _link(db_url, actor_id, ids.ai_model_version_id, f)
    assert conn.execute("SELECT details FROM model_version").fetchone()[0] == {"_registry": {"training_dataset": entry}}


def test_같은_파일로_두_번째_판을_이어도_storage_object_는_하나이고_사슬은_판마다_하나씩이다(db_url, conn, actor_id):
    f = _file(db_url, actor_id, "e")
    first = _register(db_url, actor_id, version_label="1.0", dataset=_dataset(), dataset_file=f)
    second = _register(db_url, actor_id, version_label="2.0", dataset=_dataset(), dataset_file=f)
    assert first.ai_model_version_id != second.ai_model_version_id
    stored = conn.execute("SELECT count(*) FROM storage_object WHERE bucket_name = 'aas-datasets'").fetchone()[0]
    a, b = _link(db_url, actor_id, first.ai_model_version_id, f), _link(db_url, actor_id, second.ai_model_version_id, f)
    assert conn.execute("SELECT count(*) FROM storage_object WHERE bucket_name = 'aas-datasets'").fetchone()[0] == stored == 1
    assert (_count(conn, "legacy_dataset"), _count(conn, "dataset_build"), _count(conn, "ai_ready_dataset")) == (2, 2, 2)
    assert a["dataset_build_id"] != b["dataset_build_id"] and a["ai_ready_dataset_id"] != b["ai_ready_dataset_id"]
    assert [r[0] for r in conn.execute(_ENGINE_LIST, (first.ai_model_version_id,))] == [a["ai_ready_dataset_id"]]
    assert [r[0] for r in conn.execute(_ENGINE_LIST, (second.ai_model_version_id,))] == [b["ai_ready_dataset_id"]]


def test_거래_중간에_실패하면_사슬의_어느_행도_남지_않는다(db_url, conn, actor_id):
    f = _file(db_url, actor_id, "e")
    ids = _register(db_url, actor_id, dataset=_dataset(), dataset_file=f)
    before = {t: _count(conn, t) for t in _TABLES}
    details = conn.execute("SELECT details FROM model_version").fetchone()[0]
    with pytest.raises(RegistrationError) as err:  # legacy_dataset 는 들어가고 dataset_build 에서 FK 가 깨진다
        _link(db_url, actor_id, ids.ai_model_version_id + 99, f)
    assert (err.value.status, err.value.code) == (500, "registration.db_error")
    with pytest.raises(RegistrationError):  # 파일 행이 없으면 첫 INSERT 에서 깨진다
        _link(db_url, actor_id, ids.ai_model_version_id, f, storage_object_id=9999)
    assert {t: _count(conn, t) for t in _TABLES} == before
    assert conn.execute("SELECT details FROM model_version").fetchone()[0] == details


def test_등록_읽기가_잇기_결과를_내보내고_이은_적이_없는_판은_None이다(db_url, conn, actor_id):
    f = _file(db_url, actor_id, "e")
    plain = _register(db_url, actor_id, version_label="1.0", dataset=_dataset())
    linked = _register(db_url, actor_id, version_label="2.0", dataset=_dataset(), dataset_file=f)
    entry = _link(db_url, actor_id, linked.ai_model_version_id, f)
    want = {"state": "linked", "ai_ready_dataset_id": entry["ai_ready_dataset_id"]}
    assert get_registration(db_url, linked.ai_model_version_id)["training_dataset"] == want
    assert get_registration(db_url, plain.ai_model_version_id)["training_dataset"] is None
    assert {r["ai_model_version_id"]: r["training_dataset"] for r in list_registrations(db_url, 10)} == {
        linked.ai_model_version_id: want, plain.ai_model_version_id: None}


def test_잇기_실패_표시는_training_dataset_한_칸만_남기고_등록_읽기와_모델_상세가_내보낸다(db_url, conn, actor_id):
    f = _file(db_url, actor_id, "e")
    ids = _register(db_url, actor_id, dataset=_dataset(), dataset_file=f)
    conn.execute("UPDATE model_version SET details = jsonb_build_object('note', '한글', '_registry', jsonb_build_object('aasx_source', 'mirror'))")
    with pytest.raises(RegistrationError):  # 진짜 거래 실패(파일 행 없음) 뒤에 표시를 쓴다
        _link(db_url, actor_id, ids.ai_model_version_id, f, storage_object_id=9999)
    mark_link_failed(db_url, ids.ai_model_version_id)
    want = {"state": "link_failed"}
    details = conn.execute("SELECT details FROM model_version").fetchone()[0]
    assert details == {"note": "한글", "_registry": {"aasx_source": "mirror", "training_dataset": want}}
    assert get_registration(db_url, ids.ai_model_version_id)["training_dataset"] == want
    assert model_body(get_model(db_url, ids.ai_model_version_id), 1_000_000)["training_dataset"] == want


def test_이어진_판은_실패_표시가_덮지_않는다(db_url, conn, actor_id):
    f = _file(db_url, actor_id, "e")
    ids = _register(db_url, actor_id, dataset=_dataset(), dataset_file=f)
    entry = _link(db_url, actor_id, ids.ai_model_version_id, f)
    mark_link_failed(db_url, ids.ai_model_version_id)
    assert conn.execute("SELECT details -> '_registry' -> 'training_dataset' FROM model_version").fetchone()[0] == entry
