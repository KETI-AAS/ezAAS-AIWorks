# 어긋남 칸 고침 쓰기 · 주인 읽기(0152) — model_version.details._registry.overrides.<칸>.
# psycopg 는 db.py · db_read.py · db_contract.py · db_hub.py · db_catalog.py · db_dataset_card.py · db_dataset_file.py · db_training_dataset.py 와 이 파일에만. 메시지 · 로그에 접속 문자열도 값도 싣지 않는다.
import logging

import psycopg
from psycopg.types.json import Jsonb

from .audit import write_audit
from .errors import RegistrationError

log = logging.getLogger("capability-discovery")

# 주인 = 그 모델의 가장 나중 짝(db_read 와 같은 고르기)을 만든 사람
_OWNER = """
SELECT c.app_user_id
FROM model_version mv
JOIN LATERAL (SELECT c2.app_user_id FROM aas_composition c2 WHERE c2.ai_model_id = mv.ai_model_id
              ORDER BY c2.aas_composition_id DESC LIMIT 1) c ON true
WHERE mv.ai_model_version_id = %s
"""
# details · _registry · overrides 가 사전이 아니면 빈 사전으로 시작한다. 받은 칸만 덮고 다른 칸 · 다른 _registry 값은 그대로 둔다.
_REG = "CASE WHEN jsonb_typeof(details -> '_registry') = 'object' THEN details -> '_registry' ELSE '{}'::jsonb END"
_OV = "CASE WHEN jsonb_typeof(details -> '_registry' -> 'overrides') = 'object' THEN details -> '_registry' -> 'overrides' ELSE '{}'::jsonb END"
_WRITE = f"""
UPDATE model_version
SET details = jsonb_set(CASE WHEN jsonb_typeof(details) = 'object' THEN details ELSE '{{}}'::jsonb END, '{{_registry}}',
                        {_REG} || jsonb_build_object('overrides', {_OV} || %s::jsonb))
WHERE ai_model_version_id = %s
"""


def _db_error(exc: psycopg.Error, what: str) -> RegistrationError:
    if isinstance(exc, psycopg.OperationalError):
        log.error("%s DB 연결 실패: %s", what, type(exc).__name__)
        return RegistrationError(503, "registration.db_unavailable", "DB 에 닿지 못했다", retryable=True)
    log.error("%s DB 오류: %s", what, type(exc).__name__)
    return RegistrationError(500, "registration.db_error", "DB 쓰기에 실패했다")


def registration_owner(db_url: str, version_id: int) -> int | None:
    """그 판을 등록한 사람(app_user_id). 짝이 없으면 None. DB 오류는 RegistrationError."""
    try:
        with psycopg.connect(db_url, connect_timeout=5) as conn:
            row = conn.execute(_OWNER, (version_id,)).fetchone()
            return row[0] if row else None
    except psycopg.Error as exc:
        raise _db_error(exc, "주인 읽기") from None


def write_overrides(db_url: str, version_id: int, entries: dict, actor: int) -> str:
    """고친 칸을 details._registry.overrides 에 쓴다(AAS 에서 온 칸 · 다른 _registry 값은 그대로). 감사 한 행을 같은 트랜잭션에."""
    try:
        with psycopg.connect(db_url, connect_timeout=5) as conn:
            if not conn.execute(_WRITE, (Jsonb(entries), version_id)).rowcount:
                raise RegistrationError(404, "registration.not_found", "등록된 모델 판이 없다")
            write_audit(conn, actor_id=actor, action="model.override", target_table="model_version",
                        target_id=version_id, detail={"status": "written"})
            return "written"
    except psycopg.Error as exc:
        raise _db_error(exc, "고침 쓰기") from None
