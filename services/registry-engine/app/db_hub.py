# Hub 동기화 표(hub_aas_instance · hub_aas_instance_submodel · hub_sync_state) 읽기. 쓰기 0 — 연결 자체를 읽기 전용으로 연다.
# 이 파일과 db.py · db_read.py · db_contract.py 만 psycopg 를 가져온다. 모양 만들기(순수)는 hub_view.py.
import logging
from typing import Any

import psycopg

from .aasx import version_label
from .db_supersede import _LOCKED_CANDIDATE, _REPLACEABLE, _SERVING_ON
from .errors import RegistrationError
from .other_model_lock import locked_by_other_model

log = logging.getLogger("registry-engine")
_READ_ONLY = "-c default_transaction_read_only=on"

_LIST_SELECT = """
SELECT h.hub_instance_key, h.hub_instance_name, h.aas_identifier, h.aas_id_short,
       h.aas_shells_json -> 0 -> 'assetInformation' ->> 'globalAssetId',
       h.hub_updated_at, h.hub_submodel_count, h.hub_status, h.hub_is_deleted
FROM hub_aas_instance h
"""
_CONTAINS = """
SELECT hub_instance_key, array_agg(DISTINCT capa_submodel_type ORDER BY capa_submodel_type)
FROM hub_aas_instance_submodel
WHERE hub_instance_key = ANY(%s) AND capa_submodel_type IS NOT NULL AND missing_since IS NULL
GROUP BY hub_instance_key
"""
_SYNC = """
SELECT last_delta_run_at, last_run_at, consecutive_failures, last_error
FROM hub_sync_state WHERE target = 'aas_instance'
"""
_ENV = """
SELECT h.aas_shells_json, h.aas_submodels_json, h.aas_concept_desc_json, h.hub_is_deleted
FROM hub_aas_instance h WHERE h.hub_instance_key = %s
"""
_EXISTS = "SELECT 1 FROM hub_aas_instance WHERE hub_instance_key = %s"
_NOT_DELETED = "SELECT count(*) FROM hub_aas_instance WHERE hub_is_deleted = 'N'"
# 목록 조건(카드 0134): 지워지지 않음 · 검증 success · 안 사라진 서브모델 줄에 AID 와 AIMN 이 둘 다 있음. 기본은 이 조건이고 include_deleted=true 일 때만 푼다.
# 목록 · 전체 수 · 환경(상세) 셋이 같은 글을 쓴다 — 목록에 안 보이는 것이 상세로는 열리는 일이 없게.
_HAS_SUBMODEL = ("EXISTS (SELECT 1 FROM hub_aas_instance_submodel s WHERE s.hub_instance_key = h.hub_instance_key"
                 " AND s.missing_since IS NULL AND s.capa_submodel_type = '{}')")
LIST_CONDITION = f"h.hub_is_deleted = 'N' AND h.hub_status = 'success' AND {_HAS_SUBMODEL.format('AID')} AND {_HAS_SUBMODEL.format('AIMN')}"
# 인스턴스 행의 aas_submodels_json 이 빈 배열인 행이 대부분이다(PC 사본 446 중 416). 서브모델 내용은 서브모델 표 submodel_json 에 있고,
# 그 칸은 서브모델 객체를 한 겹 배열로 감싼 꼴이다(PC 사본 2202 전부 원소 하나) — 풀어서 모은다.
_SUBMODELS = """
SELECT submodel_json FROM hub_aas_instance_submodel
WHERE hub_instance_key = %s AND missing_since IS NULL AND submodel_json IS NOT NULL
ORDER BY hub_submodel_key
"""


# 목록 한 쪽 줄의 「제품 주소 없음」 표시 재료(카드 0172). 등록이 읽는 칸과 같은 자리 — 인스턴스 행의 aas_submodels_json 이 비어 있지 않으면 그것,
# 아니면 서브모델 표의 submodel_json(get_environment_columns 와 같은 규칙). 읽기만.
# 서브모델 표에서는 명판 줄(capa_submodel_type = 'AIMN')만 읽는다 — 목록 조건이 이미 AIMN 줄을 요구하고, 판정(nameplate.product_uri)은 명판만 본다.
# 다 읽으면 한 쪽(20)에 서브모델 JSON 약 6 MB · 0.5 ~ 0.7 초, 명판만이면 약 3.4 MB · 0.16 ~ 0.33 초(사람 스택 PG 11-30 · 212 건 판정 25 그대로 ·
# AIMN 아닌 줄 가운데 명판처럼 보이는 것 0).
_PAGE_INSTANCE_SUBMODELS = """
SELECT hub_instance_key, aas_submodels_json FROM hub_aas_instance
WHERE hub_instance_key = ANY(%s) AND jsonb_typeof(aas_submodels_json) = 'array' AND jsonb_array_length(aas_submodels_json) > 0
"""
_PAGE_TABLE_SUBMODELS = """
SELECT hub_instance_key, submodel_json FROM hub_aas_instance_submodel
WHERE hub_instance_key = ANY(%s) AND missing_since IS NULL AND submodel_json IS NOT NULL AND capa_submodel_type = 'AIMN'
ORDER BY hub_instance_key, hub_submodel_key
"""
# 목록 한 쪽 줄의 올린 사람 로그인(Hub 의 사용자 아이디 — 대개 메일). 올린 사람, 비면 소유자.
_PAGE_UPLOADERS = """
SELECT h.hub_instance_key, COALESCE(NULLIF(btrim(c.login_id), ''), NULLIF(btrim(o.login_id), ''))
FROM hub_aas_instance h
LEFT JOIN hub_user c ON c.hub_user_key = h.hub_creator_key
LEFT JOIN hub_user o ON o.hub_user_key = h.hub_owner_key
WHERE h.hub_instance_key = ANY(%s)
"""
# 목록 한 쪽 줄의 「이미 등록됨」. 등록이 409 로 거절할 줄만 참이다 — 대신할 수 있는 판인지는 db_supersede 의 조건 글을 그대로 쓴다.
# 그 조건 안쪽에 별칭 c 가 있어 바깥 짝은 oc 로 부른다. 묘비 이름(~superseded-)의 옛 행은 판 이름이 달라 걸리지 않는다.
_PAGE_SHELLS = "SELECT hub_instance_key, aas_shells_json FROM hub_aas_instance WHERE hub_instance_key = ANY(%s)"
_OUTER_MODEL = "oc.ai_model_id"
_PAGE_REGISTERED = f"""
SELECT pg.hub_instance_key,
       EXISTS ({_REPLACEABLE.replace("%(model)s", _OUTER_MODEL)}),
       lk.version_id IS NOT NULL, lk.source_conflict, lk.outputs,
       EXISTS (SELECT 1 FROM model_serving ms WHERE ms.ai_model_version_id = lk.version_id AND ms.state = ANY(%s))
FROM unnest(%s::bigint[], %s::text[], %s::text[]) AS pg(hub_instance_key, aas_identifier, version_label)
JOIN aas_instance oa ON oa.aas_identifier = pg.aas_identifier AND oa.version_label = pg.version_label
JOIN aas_composition oc ON oc.aas_composition_id = oa.aas_composition_id
LEFT JOIN LATERAL ({_LOCKED_CANDIDATE.replace("%(model)s", _OUTER_MODEL)}) lk(version_id, source_conflict, outputs) ON true
"""


def _like(text: str) -> str:
    """ILIKE 패턴에서 % · _ · \\ 를 글자 그대로 찾게 막는다."""
    return "%" + text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def _where(q: str, include_deleted: bool) -> tuple[str, list[Any]]:
    parts, params = [], []
    if not include_deleted:
        parts.append(LIST_CONDITION)
    if q:
        like = _like(q)
        clause = "(h.hub_instance_name ILIKE %s OR h.aas_identifier ILIKE %s OR h.aas_id_short ILIKE %s"
        params += [like, like, like]
        if q.isdigit() and len(q) <= 18:
            clause += " OR h.hub_instance_key = %s"
            params.append(int(q))
        parts.append(clause + ")")
    return (" WHERE " + " AND ".join(parts)) if parts else "", params


def _connect(db_url: str):
    return psycopg.connect(db_url, connect_timeout=5, options=_READ_ONLY)


def _guard(fn):
    try:
        return fn()
    except psycopg.OperationalError as exc:
        log.error("허브 표 읽기 DB 연결 실패: %s", type(exc).__name__)
        raise RegistrationError(503, "registration.db_unavailable", "DB 에 연결하지 못했습니다", retryable=True) from None
    except psycopg.Error as exc:
        log.error("허브 표 읽기 DB 오류: %s", type(exc).__name__)
        raise RegistrationError(500, "registration.db_error", "DB 읽기에 실패했다") from None


def list_instances(db_url: str, *, q: str, include_deleted: bool, limit: int, offset: int) -> dict[str, Any]:
    """허브 인스턴스 한 쪽 + 전체 수 + 서브모델 종류 모음 + 동기화 상태. 칸만 담은 날 값(모양 만들기는 hub_view)."""
    where, params = _where(q, include_deleted)

    def _read() -> dict[str, Any]:
        with _connect(db_url) as conn:
            total = conn.execute("SELECT count(*) FROM hub_aas_instance h" + where, params).fetchone()[0]
            not_deleted = conn.execute(_NOT_DELETED).fetchone()[0]  # 거르기 전 수 — 찾기 · 조건과 상관없이 지워지지 않은 전체
            order = " ORDER BY h.hub_updated_at DESC NULLS LAST, h.hub_instance_key DESC LIMIT %s OFFSET %s"
            rows = conn.execute(_LIST_SELECT + where + order, [*params, limit, offset]).fetchall()
            keys = [r[0] for r in rows]
            contains = dict(conn.execute(_CONTAINS, (keys,)).fetchall()) if keys else {}
            submodels = _page_submodels(conn, keys) if keys else {}
            uploaders = _page_uploaders(conn, keys) if keys else {}
            registered = _page_registered(conn, keys) if keys else {}
            sync = conn.execute(_SYNC).fetchone()
            newest = conn.execute("SELECT max(hub_updated_at) FROM hub_aas_instance").fetchone()[0]
        return {"rows": rows, "total": total, "total_not_deleted": not_deleted, "contains": contains, "sync": sync, "newest_updated_at": newest,
                "submodels": submodels, "uploaders": uploaders, "registered": registered}

    return _guard(_read)


def _unwrap(values) -> list[Any]:
    """submodel_json 한 칸(배열로 감싼 객체 또는 객체)을 서브모델 객체 목록으로 편다. 객체가 아닌 것은 버린다."""
    out: list[Any] = []
    for v in values:
        out.extend(x for x in (v if isinstance(v, list) else [v]) if isinstance(x, dict))
    return out


def _page_submodels(conn, keys: list[int]) -> dict[int, list[Any]]:
    """목록 한 쪽 인스턴스마다 등록이 읽는 서브모델 객체 목록(인스턴스 칸 우선, 비면 서브모델 표). 쓰기 0."""
    out: dict[int, list[Any]] = {k: v for k, v in conn.execute(_PAGE_INSTANCE_SUBMODELS, (keys,)).fetchall()}
    table: dict[int, list[Any]] = {}
    for key, value in conn.execute(_PAGE_TABLE_SUBMODELS, ([k for k in keys if k not in out],)).fetchall():
        table.setdefault(key, []).append(value)
    out.update({k: _unwrap(v) for k, v in table.items()})
    return out


def _page_uploaders(conn, keys: list[int]) -> dict[int, str]:
    """인스턴스 키 → 올린 사람 로그인. 저장점 안에서 따로 읽는다 — 이 접속이 hub_user 를 못 읽어도 목록은 그대로 뜨고 칸만 빈다. 쓰기 0."""
    try:
        with conn.transaction():
            rows = conn.execute(_PAGE_UPLOADERS, (keys,)).fetchall()
    except psycopg.Error as exc:
        log.warning("허브 올린 사람 읽기 실패(목록은 그대로): %s", type(exc).__name__)
        return {}
    return {key: login for key, login in rows if login}


def _registry_pair(shells: Any) -> tuple[str, str] | None:
    """등록이 쓰는 (AAS 번호, 판 이름). 셸이 정확히 하나일 때만(아니면 등록이 다른 까닭으로 거절한다)."""
    shells = [shells] if isinstance(shells, dict) else shells
    if not isinstance(shells, list) or len(shells) != 1 or not isinstance(shells[0], dict):
        return None
    shell = shells[0]
    if not isinstance(shell.get("id"), str) or not isinstance(shell.get("administration") or {}, dict):
        return None
    return shell["id"], str(version_label(shell))


def _page_registered(conn, keys: list[int]) -> dict[int, bool]:
    """인스턴스 키 → 지금 등록하면 「이미 등록됨」 으로 거절되는가. 모르는 줄은 키가 없다. 저장점 안에서 읽는다(_page_uploaders 와 같은 까닭). 쓰기 0."""
    try:
        with conn.transaction():
            pairs = {k: p for k, s in conn.execute(_PAGE_SHELLS, (keys,)).fetchall() if (p := _registry_pair(s))}
            rows = conn.execute(_PAGE_REGISTERED, (list(_SERVING_ON), list(pairs), [p[0] for p in pairs.values()],
                                                   [p[1] for p in pairs.values()])).fetchall()
    except psycopg.Error as exc:
        log.warning("허브 이미 등록됨 읽기 실패(목록은 그대로): %s", type(exc).__name__)
        return {}
    out = dict.fromkeys(pairs, False)
    for key, replaceable, locked, conflicts, outputs, serving in rows:
        out[key] = not (replaceable or (locked and not serving and locked_by_other_model(conflicts, outputs)))
    return out


def get_environment_columns(db_url: str, instance_key: int, include_deleted: bool = False) -> tuple[Any, Any, Any, str, str] | None:
    """인스턴스 하나의 (셸 JSON, 서브모델 JSON 목록, 개념 설명 JSON, 지움 표시, 서브모델 출처). 표에 없으면 None.
    기본은 목록 조건(LIST_CONDITION) 안의 것만 연다 — 표에는 있으나 조건 밖이면 404 `registration.hub_instance_not_in_list`. include_deleted=True 면 조건 없이 연다(검수용).
    서브모델 출처: "instance"(인스턴스 행의 aas_submodels_json) · "submodel_table"(그 칸이 비어 서브모델 표의 submodel_json 으로 채움)."""

    def _read():
        with _connect(db_url) as conn:
            row = conn.execute(_ENV + ("" if include_deleted else f" AND {LIST_CONDITION}"), (instance_key,)).fetchone()
            if row is None:
                if not include_deleted and conn.execute(_EXISTS, (instance_key,)).fetchone():
                    raise RegistrationError(404, "registration.hub_instance_not_in_list",
                                            "허브 인스턴스가 목록 조건(지워지지 않음 · 검증 success · AID 와 AIMN 있음) 밖이다")
                return None
            shells, submodels, concepts, deleted = row
            if isinstance(submodels, list) and submodels:
                return shells, submodels, concepts, deleted, "instance"
            rows = conn.execute(_SUBMODELS, (instance_key,)).fetchall()
            return shells, _unwrap(r[0] for r in rows), concepts, deleted, "submodel_table"

    return _guard(_read)
