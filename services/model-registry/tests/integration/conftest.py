"""통합 시험 픽스처 — 새 DB 를 만들고 엔진 schema.sql 과 미정 데이터셋 SQL 을 올린다.

필요한 환경 변수: AAS_TEST_DATABASE_URL(서버 접속, 127.0.0.1), REGISTRY_TEST_SCHEMA_SQL(schema.sql 경로).
없으면 건너뛰지 않고 실패한다.
"""
import os
import uuid
from collections.abc import Iterator
from pathlib import Path

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import make_conninfo

UNDECIDED_SQL = (
    Path(__file__).resolve().parents[4]
    / "database"
    / "migrations"
    / "model-registry"
    / "20261107-panghoon-undecided-dataset.sql"
)
# db_role 표식과 ai_dataset(미정 행)은 비우지 않는다. 미정이 아닌 ai_dataset 행은 아래에서 지운다
TABLES = ("aas_instance", "aas_composition", "model_version", "ai_model", "storage_object", "dataset_version")


def _need(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        pytest.fail(f"환경 변수 {name} 이 없다 — pg 표시 시험에 필요하다", pytrace=False)
    return value


@pytest.fixture(scope="session")
def db_url() -> Iterator[str]:
    server = _need("AAS_TEST_DATABASE_URL")
    schema_sql = Path(_need("REGISTRY_TEST_SCHEMA_SQL")).read_text(encoding="utf-8")
    name = f"reg_test_{uuid.uuid4().hex[:8]}"
    with psycopg.connect(server, autocommit=True, connect_timeout=5) as admin:
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
    try:
        test_url = make_conninfo(server, dbname=name)
        with psycopg.connect(test_url, autocommit=True, connect_timeout=5) as conn:
            conn.execute(schema_sql)
        # schema.sql 의 ALTER DATABASE 는 새 연결부터 search_path=aiworks 로 둔다 — 연결을 새로 연다
        with psycopg.connect(test_url, autocommit=True, connect_timeout=5) as conn:
            conn.execute(UNDECIDED_SQL.read_text(encoding="utf-8"))
            conn.execute(
                "INSERT INTO app_user (email, created_at) VALUES ('t@example.test', now())"
            )
        yield test_url
    finally:
        with psycopg.connect(server, autocommit=True, connect_timeout=5) as admin:
            admin.execute(
                sql.SQL("DROP DATABASE IF EXISTS {} WITH (FORCE)").format(sql.Identifier(name))
            )


@pytest.fixture
def conn(db_url: str) -> Iterator[psycopg.Connection]:
    with psycopg.connect(db_url, autocommit=True, connect_timeout=5) as c:
        yield c


@pytest.fixture(autouse=True)
def clean(request: pytest.FixtureRequest) -> None:
    """pg 표시 시험에서만 돈다(de 시험은 DB 를 모른다). 등록 표 · 데이터셋 판 · 미정이 아닌 데이터셋 행을 비우고 미정 데이터셋 행을 되살린다(멱등 SQL 을 다시 올린다)."""
    if request.node.get_closest_marker("pg") is None:
        return
    conn = request.getfixturevalue("conn")
    conn.execute("TRUNCATE " + ", ".join(TABLES) + " RESTART IDENTITY CASCADE")
    conn.execute("DELETE FROM ai_dataset WHERE product_aas_identifier <> 'urn:aiworks:dataset:undecided'")
    conn.execute(UNDECIDED_SQL.read_text(encoding="utf-8"))


@pytest.fixture
def actor_id(conn: psycopg.Connection) -> int:
    return conn.execute("SELECT app_user_id FROM app_user LIMIT 1").fetchone()[0]
