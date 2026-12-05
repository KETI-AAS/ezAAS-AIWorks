"""DuckDB 연결 헬퍼 — 객체 저장소(S3 호환) 접근 설정 포함.

확장(httpfs: s3 접근, encodings: CP949 등)은 다음 순서로 로드한다.
  1) 이미 설치되어 있으면 LOAD
  2) pip 패키지 duckdb-extension-<name> 에 포함된 파일로 설치 (오프라인/폐쇄망 환경)
  3) 네트워크로 INSTALL
"""
from __future__ import annotations

import logging
from pathlib import Path

import duckdb

from .config import IngestionSettings

log = logging.getLogger(__name__)


def ensure_extension(con: duckdb.DuckDBPyConnection, name: str) -> None:
    """확장 로드: 설치됨 → LOAD / pip 패키지(duckdb-extension-<name>) 동봉 파일 → INSTALL / 네트워크 INSTALL."""
    try:
        con.execute(f"LOAD {name}")
        return
    except Exception:
        pass
    try:
        import importlib

        pkg = importlib.import_module(f"duckdb_extension_{name}")
        found = sorted((Path(pkg.__file__).parent / "extensions").glob(f"*/{name}.duckdb_extension"))
        if found:
            con.execute(f"INSTALL '{found[-1].as_posix()}'")
            con.execute(f"LOAD {name}")
            return
    except ImportError:
        pass
    con.execute(f"INSTALL {name}")
    con.execute(f"LOAD {name}")


def _ensure_httpfs(con: duckdb.DuckDBPyConnection) -> None:
    ensure_extension(con, "httpfs")


def sql_str(s: str) -> str:
    """SQL 문자열 리터럴 이스케이프 (파라미터 바인딩이 불가능한 위치용)."""
    return "'" + str(s).replace("'", "''") + "'"


def quote_ident(name: str) -> str:
    return '"' + str(name).replace('"', '""') + '"'


def connect(settings: IngestionSettings, s3: bool = False) -> duckdb.DuckDBPyConnection:
    con = duckdb.connect()
    if s3:
        if not settings.s3_endpoint:
            raise ValueError("객체 저장소 경로(s3://)를 쓰려면 S3_ENDPOINT(또는 MINIO_ENDPOINT) 설정이 필요합니다")
        _ensure_httpfs(con)
        con.execute(
            "CREATE OR REPLACE SECRET ingestion_s3 (TYPE s3, KEY_ID {k}, SECRET {s}, ENDPOINT {e}, "
            "URL_STYLE {u}, USE_SSL {ssl}, REGION {r})".format(
                k=sql_str(settings.s3_access_key), s=sql_str(settings.s3_secret_key),
                e=sql_str(settings.s3_endpoint.replace("http://", "").replace("https://", "")),
                u=sql_str(settings.s3_url_style), ssl="true" if settings.s3_use_ssl else "false",
                r=sql_str(settings.s3_region),
            )
        )
    return con
