"""학습 계약 거울 쓰기 통합 시험 — 실제 PostgreSQL. 못 보는 것: 엔진이 이 열쇠를 실제로 읽는 길(엔진 쪽 시험), 동시 쓰기 경쟁."""
import copy

import pytest

from app.dataset import DatasetRows
from app.db_contract import clear_train_contract, write_train_contract
from app.db_read import get_registration
from tests.integration.test_db import _register

pytestmark = pytest.mark.pg

KEY = "aiworks_train_contract"
FORM = {"target": "y", "features": ["a", "b"], "task": "regression"}  # 시험용 작은 사전(엔진 값이 아니다)


def _ds(content_hash="c" * 64, uri="urn:test:dataset:1") -> DatasetRows:
    return DatasetRows(
        product_aas_identifier=uri, name="데이터", task_type="regression", problem="regression",
        version="1", content_hash=content_hash, labeled={"Regression": {"x": "1"}},
        size_information={"NumberOfRows": "10"},
        metadata={"_registry": {"aas_storage": "s"}, "Name": "n"},
        contact_information=None, boundary_conditions=None, annotation_file=None, skipped=(),
    )


def _meta(conn, aid_version_id):
    return conn.execute("SELECT metadata FROM dataset_version WHERE aid_version_id=%s", (aid_version_id,)).fetchone()[0]


def _current_meta(conn, ids):
    cur = conn.execute(
        "SELECT current_dataset_version_id FROM ai_dataset WHERE ai_dataset_id=%s", (ids.ai_dataset_id,)
    ).fetchone()[0]
    return cur, _meta(conn, cur)


def test_쓰기_전후_다른_열은_그대로이고_같은_값_두번째는_unchanged(db_url, conn, actor_id):
    ids = _register(db_url, actor_id, dataset=_ds())
    before = conn.execute(
        "SELECT content_hash, labeled, size_information, metadata FROM dataset_version"
    ).fetchone()
    assert get_registration(db_url, ids.ai_model_version_id)["has_train_contract"] is False  # ⑤ 전
    assert write_train_contract(db_url, ids.ai_model_version_id, FORM) == "written"
    assert write_train_contract(db_url, ids.ai_model_version_id, FORM) == "unchanged"
    after = conn.execute(
        "SELECT content_hash, labeled, size_information, metadata FROM dataset_version"
    ).fetchone()
    assert after[:3] == before[:3]
    expect = copy.deepcopy(before[3])
    expect[KEY] = {str(ids.ai_model_version_id): FORM}
    assert after[3] == expect
    assert get_registration(db_url, ids.ai_model_version_id)["has_train_contract"] is True  # ⑤ 뒤


def test_한_판을_쓰는_모델_둘은_열쇠가_둘이고_다시_쓰기에도_남고_지우기는_그_판만(db_url, conn, actor_id):
    a = _register(db_url, actor_id, aas_identifier="urn:test:aas:a", dataset=_ds())
    b = _register(db_url, actor_id, aas_identifier="urn:test:aas:b", dataset=_ds())
    assert a.aid_version_id == b.aid_version_id
    assert write_train_contract(db_url, a.ai_model_version_id, FORM) == "written"
    assert write_train_contract(db_url, b.ai_model_version_id, {**FORM, "target": "z"}) == "written"
    ka, kb = str(a.ai_model_version_id), str(b.ai_model_version_id)
    c = _register(db_url, actor_id, aas_identifier="urn:test:aas:c", dataset=_ds())  # 같은 해시 다시 쓰기
    meta = _meta(conn, c.aid_version_id)
    assert set(meta[KEY]) == {ka, kb} and meta["Name"] == "n"
    assert clear_train_contract(db_url, a.ai_model_version_id) is True
    assert clear_train_contract(db_url, a.ai_model_version_id) is False
    meta = _meta(conn, c.aid_version_id)
    assert set(meta[KEY]) == {kb} and meta["_registry"] == {"aas_storage": "s"}


def test_같은_주소에_다른_해시로_등록하면_앞_계약이_새_현재_판에_옮겨진다(db_url, conn, actor_id):
    a = _register(db_url, actor_id, aas_identifier="urn:test:aas:a", dataset=_ds("c" * 64))
    assert write_train_contract(db_url, a.ai_model_version_id, FORM) == "written"
    b = _register(db_url, actor_id, aas_identifier="urn:test:aas:b", dataset=_ds("d" * 64))
    assert b.aid_version_id != a.aid_version_id and b.dataset_reused is False
    cur, meta = _current_meta(conn, b)
    assert cur == b.aid_version_id
    assert meta[KEY] == {str(a.ai_model_version_id): FORM}


def test_옛_판을_다시_쓰는_등록은_판_칸도_계약도_그대로이고_현재_판은_가장_높은_판에_남는다(db_url, conn, actor_id):
    # 11-26 관제 기본값(리뷰 짚음): 데이터셋의 현재 = 가장 높은 판. 옛 판을 다시 쓰는 등록이 현재를 되돌리지 않고,
    # 계약은 현재 판(엔진이 읽는 곳)에 모인다. 앞 뜻(다시 쓴 판이 현재가 되고 계약이 그 판으로 합쳐짐)은 이것으로 바뀜.
    a = _register(db_url, actor_id, aas_identifier="urn:test:aas:a", dataset=_ds("c" * 64))  # 판 1
    assert write_train_contract(db_url, a.ai_model_version_id, FORM) == "written"
    b = _register(db_url, actor_id, aas_identifier="urn:test:aas:b", dataset=_ds("d" * 64))  # 판 2 = 현재 판, a 계약이 옮겨 옴
    assert b.aid_version_id != a.aid_version_id
    form_b = {**FORM, "target": "z"}
    assert write_train_contract(db_url, b.ai_model_version_id, form_b) == "written"
    cols = "labeled, size_information, contact_information, boundary_conditions, version, content_hash"
    before_cols = conn.execute(f"SELECT {cols} FROM dataset_version WHERE aid_version_id=%s", (a.aid_version_id,)).fetchone()
    before_meta = _meta(conn, a.aid_version_id)
    assert set(before_meta[KEY]) == {str(a.ai_model_version_id)}  # 판 1 에는 아직 a 계약만
    c = _register(db_url, actor_id, aas_identifier="urn:test:aas:c", dataset=_ds("c" * 64))  # 판 1 과 같은 해시 · 같은 칸
    assert (c.aid_version_id, c.dataset_reused) == (a.aid_version_id, True)
    after_cols = conn.execute(f"SELECT {cols} FROM dataset_version WHERE aid_version_id=%s", (a.aid_version_id,)).fetchone()
    assert after_cols == before_cols  # 판 칸은 그대로
    after_meta = _meta(conn, a.aid_version_id)
    assert {k: v for k, v in after_meta.items() if k != KEY} == {k: v for k, v in before_meta.items() if k != KEY}
    assert after_meta[KEY] == {str(a.ai_model_version_id): FORM}  # 옛 판 메타는 그대로(계약도)
    cur, cur_meta = _current_meta(conn, c)
    assert cur == b.aid_version_id  # 현재는 가장 높은 판(판 2)에 남는다
    assert cur_meta[KEY] == {str(a.ai_model_version_id): FORM, str(b.ai_model_version_id): form_b}  # 계약은 현재 판에 다 있다


def test_미정_데이터셋_판은_no_dataset(db_url, actor_id):
    ids = _register(db_url, actor_id)
    assert write_train_contract(db_url, ids.ai_model_version_id, FORM) == "no_dataset"
    assert write_train_contract(db_url, 999999, FORM) == "no_dataset"
    assert get_registration(db_url, ids.ai_model_version_id)["has_train_contract"] is False



def test_동시에_둘이_같은_계약을_쓰면_한_번만_쓰고_다른_하나는_unchanged(db_url, conn, actor_id):
    # 행 잠금을 쥔 채 둘을 들여보내 겹치게 한다 — 기다린 쪽은 잠금이 풀린 뒤 새 행으로 조건을 다시 본다(READ COMMITTED).
    import threading
    import time

    import psycopg

    ids = _register(db_url, actor_id, dataset=_ds())
    results: list[str] = []
    with psycopg.connect(db_url, connect_timeout=5) as holder:
        holder.execute("SELECT 1 FROM dataset_version WHERE aid_version_id=%s FOR UPDATE", (ids.aid_version_id,))
        workers = [threading.Thread(target=lambda: results.append(
            write_train_contract(db_url, ids.ai_model_version_id, FORM))) for _ in range(2)]
        for w in workers:
            w.start()
        waiting, deadline = 0, time.monotonic() + 3
        while waiting < 2 and time.monotonic() < deadline:  # 둘 다 잠금 앞에서 기다릴 때까지
            waiting = conn.execute(
                "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()"
            ).fetchone()[0]
        assert waiting == 2, f"두 쓰기가 잠금 앞에서 겹치지 않았다(기다린 수 {waiting})"
        holder.commit()  # 잠금을 푼다
    for w in workers:
        w.join(timeout=5)
    assert sorted(results) == ["unchanged", "written"], (results, waiting)
    assert _meta(conn, ids.aid_version_id)[KEY] == {str(ids.ai_model_version_id): FORM}
