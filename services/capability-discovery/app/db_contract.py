# 학습 계약 거울 쓰기 — 짝 → 데이터셋 → 현재 판의 metadata.aiworks_train_contract["<판 번호>"].
# psycopg 는 db.py · db_read.py · 이 파일만 가져온다. 메시지 · 로그에 접속 문자열도 행 내용도 싣지 않는다.
# 서명은 개발 관제(aiworks-dev-0063)가 정했다.
import logging
from typing import Literal

import psycopg
from psycopg.types.json import Jsonb

from .audit import write_audit
from .errors import RegistrationError

log = logging.getLogger("capability-discovery")

CONTRACT_KEY = "aiworks_train_contract"  # 엔진 training/contract/repository.py 가 읽는 열쇠
WriteStatus = Literal["written", "unchanged", "no_dataset"]
_UNDECIDED = "urn:aiworks:dataset:undecided"

# 판 → 모델 → 가장 나중 짝(db_read 와 같은 고르기) → 데이터셋 → 현재 판. 미정 · 지워진 · 현재 판 없음은 나오지 않는다.
_TARGET = f"""
SELECT d.current_dataset_version_id AS vid
FROM model_version mv
JOIN LATERAL (SELECT c.ai_dataset_id FROM aas_composition c WHERE c.ai_model_id = mv.ai_model_id
              ORDER BY c.aas_composition_id DESC LIMIT 1) pair ON true
JOIN ai_dataset d ON d.ai_dataset_id = pair.ai_dataset_id AND d.deleted_at IS NULL
 AND d.product_aas_identifier <> '{_UNDECIDED}' AND d.current_dataset_version_id IS NOT NULL
WHERE mv.ai_model_version_id = %(vid)s
"""
_CUR = f"(dv.metadata -> '{CONTRACT_KEY}')"
_DICT = f"CASE WHEN jsonb_typeof({_CUR}) = 'object' THEN {_CUR} ELSE '{{}}'::jsonb END"
_WRITE = f"""
UPDATE dataset_version dv
SET metadata = jsonb_set(dv.metadata, '{{{CONTRACT_KEY}}}',
                         {_DICT} || jsonb_build_object(%(key)s::text, %(form)s::jsonb))
FROM ({_TARGET}) t
WHERE dv.aid_version_id = t.vid AND {_DICT} -> %(key)s IS DISTINCT FROM %(form)s::jsonb
"""
_CLEAR = f"""
UPDATE dataset_version dv
SET metadata = jsonb_set(dv.metadata, '{{{CONTRACT_KEY}}}', {_CUR} - %(key)s::text)
FROM ({_TARGET}) t
WHERE dv.aid_version_id = t.vid AND jsonb_typeof({_CUR}) = 'object' AND {_CUR} ? %(key)s::text
"""


def _db_error(exc: psycopg.Error, what: str) -> RegistrationError:
    if isinstance(exc, psycopg.OperationalError):
        log.error("%s DB 연결 실패: %s", what, type(exc).__name__)
        return RegistrationError(503, "registration.db_unavailable", "DB 에 닿지 못했다", retryable=True)
    log.error("%s DB 오류: %s", what, type(exc).__name__)
    return RegistrationError(500, "registration.db_error", "DB 쓰기에 실패했다")


def write_train_contract(db_url: str, version_id: int, form: dict, *, audit_actor: int | None = None) -> WriteStatus:
    """그 판 짝의 데이터셋 현재 판에 계약을 쓴다. 같은 값이면 쓰지 않는다. DB 오류는 RegistrationError.

    audit_actor 가 있으면(사람이 맞추기를 누른 길) 실제로 썼을 때만 같은 트랜잭션에서 audit_log 한 행을 남긴다.
    읽기 때 게으른 맞추기 · 전부 맞추기 명령은 사람 행위가 아니라 주지 않는다.
    """
    params = {"vid": version_id, "key": str(version_id), "form": Jsonb(form)}
    try:
        with psycopg.connect(db_url, connect_timeout=5) as conn:
            if conn.execute(_WRITE, params).rowcount:
                if audit_actor is not None:
                    write_audit(conn, actor_id=audit_actor, action="train_contract.sync", target_table="model_version",
                                target_id=version_id, detail={"status": "written"})
                return "written"
            found = conn.execute(_TARGET, {"vid": version_id}).fetchone()
            return "unchanged" if found else "no_dataset"
    except psycopg.Error as exc:
        raise _db_error(exc, "계약 쓰기") from None


def clear_train_contract(db_url: str, version_id: int) -> bool:
    """그 판 짝의 데이터셋 현재 판에서 그 판 열쇠만 지운다. 지웠으면 True. DB 오류는 RegistrationError."""
    try:
        with psycopg.connect(db_url, connect_timeout=5) as conn:
            return conn.execute(_CLEAR, {"vid": version_id, "key": str(version_id)}).rowcount > 0
    except psycopg.Error as exc:
        raise _db_error(exc, "계약 지우기") from None


def _contracts_of(conn: psycopg.Connection, version_id: int | None) -> dict:
    if version_id is None:
        return {}
    # FOR UPDATE: 읽은 뒤 메타를 덮기까지 다른 계약 쓰기가 끼어들어 잃지 않게 행을 잠근다(트랜잭션 끝까지)
    row = conn.execute(
        "SELECT metadata -> %s FROM dataset_version WHERE aid_version_id=%s FOR UPDATE", (CONTRACT_KEY, version_id)
    ).fetchone()
    return row[0] if row and isinstance(row[0], dict) else {}


def contracts_before_write(conn: psycopg.Connection, dataset_id: int, reuse_version_id: int | None) -> dict | None:
    """새 판 넣기 · 판 다시 쓰기(같은 판 쓰기) 전에 지킬 계약 사전. 쓸 판의 것 ∪ 지금 현재 판의 것(현재 판이 이김)."""
    cur = conn.execute(
        "SELECT current_dataset_version_id FROM ai_dataset WHERE ai_dataset_id=%s", (dataset_id,)
    ).fetchone()
    merged = {**_contracts_of(conn, reuse_version_id), **_contracts_of(conn, cur[0] if cur else None)}
    return merged or None


def put_contracts(conn: psycopg.Connection, aid_version_id: int, contracts: dict) -> None:
    """판 행 하나의 예약 열쇠를 contracts 로 둔다(다른 열쇠는 그대로). 같은 값이면 쓰지 않는다. 같은 트랜잭션 안에서 부른다."""
    conn.execute(
        "UPDATE dataset_version SET metadata = jsonb_set(metadata, %s::text[], %s::jsonb)"
        " WHERE aid_version_id=%s AND metadata -> %s::text IS DISTINCT FROM %s::jsonb",
        ([CONTRACT_KEY], Jsonb(contracts), aid_version_id, CONTRACT_KEY, Jsonb(contracts)),
    )
