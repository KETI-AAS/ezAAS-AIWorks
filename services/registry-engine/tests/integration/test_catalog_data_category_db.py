"""데이터 카테고리 읽기 통합 시험 — 실제 PostgreSQL (pg 표시). ai_dataset.data_category 칸이 있는 DB 와 없는 DB(마이그레이션 전)."""
import pytest

from app import catalog_view, db_catalog
from tests.integration.test_db import _dataset, _register

pytestmark = pytest.mark.pg


def _read(db_url, dataset_id) -> list:
    """목록 · 상세 응답의 data_category."""
    listed = catalog_view.datasets_body(db_catalog.list_datasets(db_url, 10))["items"]
    detail = catalog_view.dataset_body(db_catalog.get_dataset(db_url, dataset_id), 100_000)
    return [next(i for i in listed if i["ai_dataset_id"] == dataset_id)["data_category"], detail["data_category"]]


def test_칸이_있는_DB_는_목록과_상세에_저장한_낱말을_준다(db_url, conn, actor_id):
    ds = _register(db_url, actor_id, dataset=_dataset()).ai_dataset_id
    conn.execute("UPDATE ai_dataset SET data_category = '표' WHERE ai_dataset_id = %s", (ds,))
    assert _read(db_url, ds) == ["표", "표"]


def test_칸이_없는_DB_도_목록과_상세가_읽히고_None_이다(db_url, conn, actor_id):
    ds = _register(db_url, actor_id, dataset=_dataset()).ai_dataset_id
    # 시험 DB 는 세션이 함께 쓴다 — 지우지 않고 이름만 잠시 바꿨다가 되돌린다
    conn.execute("ALTER TABLE ai_dataset RENAME COLUMN data_category TO data_category_off")
    try:
        assert _read(db_url, ds) == [None, None]
    finally:
        conn.execute("ALTER TABLE ai_dataset RENAME COLUMN data_category_off TO data_category")
