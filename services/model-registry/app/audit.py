# 감사 쓰기 — 사람이 한 행위를 그 행위의 행을 쓰는 같은 트랜잭션에서 audit_log 한 행으로 남긴다(conn 은 부르는 쪽의 것).
# detail 은 허용 낱말만: 번호 · 종류 · 짧은 코드. 파일 이름 · 해시 · 입력 값 · 오류 글은 넣지 않는다(허용 목록 밖 키 · 값은 ValueError).
import re

import psycopg
from psycopg.types.json import Jsonb

from .logsetup import current_request_id

ALLOWED_DETAIL = frozenset({
    "ai_model_id", "ai_dataset_id", "aid_version_id", "aas_composition_id", "aas_instance_id",
    "train_job_id", "dataset_reused", "status", "superseded_by",
})
_CODE = re.compile(r"[a-z][a-z0-9_]{0,39}")


def _checked(detail: dict) -> dict:
    for key, value in detail.items():
        if key not in ALLOWED_DETAIL:
            raise ValueError(f"감사 detail 에 허용되지 않은 키: {key}")
        if value is None or isinstance(value, (bool, int)):
            continue
        if not (isinstance(value, str) and _CODE.fullmatch(value)):
            raise ValueError(f"감사 detail 의 값은 번호 · 참거짓 · 짧은 코드만: {key}")
    return detail


def write_audit(conn: psycopg.Connection, *, actor_id: int, action: str, target_table: str,
                target_id: int | None, detail: dict) -> None:
    """행위자는 사람(actor_kind=user, 요청의 X-Actor-User-Id). request_id 는 지금 요청의 번호(없으면 NULL)."""
    rid = current_request_id()
    conn.execute(
        "INSERT INTO audit_log (actor_kind, actor_app_user_id, action, target_table, target_id, request_id, result, detail)"
        " VALUES ('user', %s, %s, %s, %s, %s::uuid, 'ok', %s)",
        (actor_id, action, target_table, target_id, None if rid == "-" else rid, Jsonb(_checked(detail))),
    )
