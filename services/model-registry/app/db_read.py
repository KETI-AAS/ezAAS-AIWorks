# 등록 행 읽기(올린 모델 목록 · 한 건). 이 파일과 db.py 만 psycopg 를 가져온다.
# 판 → 모델 → 짝 → AAS → 데이터셋 → 데이터셋의 현재 판. 짝 · AAS 가 없는 판은 나오지 않는다.
# 올린 판은 그 모델의 첫 판뿐이다: 등록은 판마다 새 모델을 만들고, 엔진 학습은 학습한 짝의 모델 아래에 판을 더한다.
# 학습으로 생긴 뒤 판(later)은 등록 행이 없다. 목록은 첫 판 행에 later_versions 로 뒤 판 번호만 알리고(행을 늘리지 않는다),
# 한 건 읽기(GET)는 뒤 판 번호를 받으면 그 모델의 첫 판 행을 as_later_version 으로 돌려준다 — 읽기만, 새 행 · 쓰기 없음.
import logging
from collections.abc import Callable
from typing import Any

import psycopg

from .db import UNDECIDED_DATASET
from .errors import RegistrationError

log = logging.getLogger("model-registry")

_SELECT = """
SELECT mv.ai_model_version_id, m.ai_model_id, m.name, m.task_type, mv.created_at,
       c.aas_composition_id, ai.aas_identifier, ai.version_label,
       d.ai_dataset_id, d.name, d.product_aas_identifier,
       dv.aid_version_id, dv.version,
       COALESCE(jsonb_typeof(dv.metadata -> 'aiworks_train_contract') = 'object'
                AND (dv.metadata -> 'aiworks_train_contract') ? mv.ai_model_version_id::text, false),
       mv.details -> '_registry',
       ARRAY(SELECT lv.ai_model_version_id FROM model_version lv
             WHERE lv.ai_model_id = m.ai_model_id AND lv.ai_model_version_id <> mv.ai_model_version_id ORDER BY 1)
FROM model_version mv
JOIN ai_model m ON m.ai_model_id = mv.ai_model_id AND m.deleted_at IS NULL
 AND mv.ai_model_version_id = (SELECT min(v.ai_model_version_id) FROM model_version v WHERE v.ai_model_id = m.ai_model_id)
JOIN LATERAL (SELECT c2.* FROM aas_composition c2 WHERE c2.ai_model_id = m.ai_model_id
              ORDER BY c2.aas_composition_id DESC LIMIT 1) c ON true
JOIN aas_instance ai ON ai.aas_composition_id = c.aas_composition_id
JOIN ai_dataset d ON d.ai_dataset_id = c.ai_dataset_id
LEFT JOIN dataset_version dv ON dv.aid_version_id = d.current_dataset_version_id
"""


def _source_fields(registry: Any) -> dict[str, Any]:
    """처음 등록 때 details._registry 에 남긴 AASX 출처 셋(0161). 옛 행 · 모르는 꼴은 셋 모두 None(오류 아님).
    hub_attachments 는 셈(정수)과 까닭 낱말만 다시 만들어 낸다 — 행에 다른 것이 있어도 내보내지 않는다."""
    reg = registry if isinstance(registry, dict) else {}
    source, digest, hub = reg.get("aasx_source"), reg.get("aasx_sha256"), reg.get("hub_attachments")
    names = reg.get("hub_attachment_names")
    if isinstance(hub, dict) and all(type(hub.get(k)) is int for k in ("packed", "unmatched")):
        reasons = hub.get("unmatched_reasons")
        reasons = {k: v for k, v in reasons.items() if isinstance(k, str) and type(v) is int} if isinstance(reasons, dict) else {}
        hub = {"packed": hub["packed"], "unmatched": hub["unmatched"], "unmatched_reasons": reasons}
    else:
        hub = None
    return {
        "aasx_source": source if isinstance(source, str) else None,
        "aasx_sha256": digest if isinstance(digest, str) else None,
        "hub_attachments": hub,
        # 담은 첨부의 파일 이름(0258) — 글만, 옛 행은 None
        "hub_attachment_names": _names(names) if isinstance(names, list) else None,
    }


def _names(value: Any) -> list[str]:
    return [n for n in value if isinstance(n, str)] if isinstance(value, list) else []


def _training_dataset(registry: Any) -> dict[str, Any] | None:
    """등록 때 details._registry.training_dataset 에 남긴 학습 데이터셋 잇기 결과(0245)를 내보낼 꼴로 다시 만든다 — 번호 · 낱말 · 열 이름 목록만.
    옛 행 · 모르는 꼴 · 모르는 상태는 None(오류 아님)."""
    entry = registry.get("training_dataset") if isinstance(registry, dict) else None
    state = entry.get("state") if isinstance(entry, dict) else None
    if state == "linked" and type(entry.get("ai_ready_dataset_id")) is int:
        return {"state": state, "ai_ready_dataset_id": entry["ai_ready_dataset_id"]}
    if state == "column_mismatch":
        return {"state": state, "missing": _names(entry.get("missing")), "extra": _names(entry.get("extra"))}
    if state == "not_linked" and isinstance(entry.get("reason"), str):
        return {"state": state, "reason": entry["reason"]}
    return {"state": state} if state == "link_failed" else None


def _dataset_title(registry: Any) -> str | None:
    t = registry.get("dataset_title") if isinstance(registry, dict) else None
    return (t.strip() or None) if isinstance(t, str) else None


def _row(r: tuple) -> dict[str, Any]:
    return {
        "ai_model_version_id": r[0], "ai_model_id": r[1], "name": r[2], "task_type": r[3],
        "created_at": r[4].isoformat(), "aas_composition_id": r[5], "aas_identifier": r[6],
        "aas_version_label": r[7],
        "dataset": {
            "ai_dataset_id": r[8], "name": r[9], "product_aas_identifier": r[10],
            "undecided": r[10] == UNDECIDED_DATASET,
            "current_aid_version_id": r[11], "current_version": r[12],
            # 등록 2단계 제목(0296) — 등록한 판 details._registry.dataset_title. 주소로 다시 연 등록 결과가 이름 앞에 보인다. 옛 행 · 제목 없음은 None
            "title": _dataset_title(r[14]),
        },
        "has_train_contract": bool(r[13]),
        **_source_fields(r[14]),
        "training_dataset": _training_dataset(r[14]),
        "registered_version_id": r[0], "later_version": False, "later_versions": list(r[15]),
    }


def as_later_version(row: dict[str, Any], version_id: int) -> dict[str, Any]:
    """모델의 첫 판 행 → 그 모델의 뒤 판(version_id) 한 건 읽기 꼴. 판 번호만 뒤 판이고 이름 · 짝 · 데이터셋은 모델 것이다.
    registered_version_id 는 등록한 판(첫 판) 번호. 첫 판 번호를 받았으면 행 그대로."""
    if version_id == row["ai_model_version_id"]:
        return row
    return {**row, "ai_model_version_id": version_id, "registered_version_id": row["ai_model_version_id"],
            "later_version": True, "later_versions": []}


def _run(db_url: str, sql: str, params: tuple, shape: Callable[[tuple], Any]) -> list[Any]:
    try:
        with psycopg.connect(db_url, connect_timeout=5) as conn:
            return [shape(r) for r in conn.execute(sql, params).fetchall()]
    except psycopg.OperationalError as exc:
        log.error("읽기 DB 연결 실패: %s", type(exc).__name__)
        raise RegistrationError(503, "registration.db_unavailable", "DB 에 닿지 못했다", retryable=True) from None
    except psycopg.Error as exc:
        log.error("읽기 DB 오류: %s", type(exc).__name__)
        raise RegistrationError(500, "registration.db_error", "DB 읽기에 실패했다") from None


def _query(db_url: str, sql: str, params: tuple) -> list[dict[str, Any]]:
    return _run(db_url, sql, params, _row)


def list_registrations(db_url: str, limit: int) -> list[dict[str, Any]]:
    """올린 판을 번호가 큰 것부터 limit 개."""
    return _query(db_url, _SELECT + " ORDER BY mv.ai_model_version_id DESC LIMIT %s", (limit,))


def get_registration(db_url: str, version_id: int) -> dict[str, Any] | None:
    """판 하나. 없으면 None."""
    rows = _query(db_url, _SELECT + " WHERE mv.ai_model_version_id = %s", (version_id,))
    return rows[0] if rows else None


_FIRST_OF_MODEL_OF = """
SELECT min(f.ai_model_version_id) FROM model_version f
WHERE f.ai_model_id = (SELECT x.ai_model_id FROM model_version x WHERE x.ai_model_version_id = %s)
"""


def registered_version_of(db_url: str, version_id: int) -> int | None:
    """뒤 판(학습으로 생긴 판)이면 그 모델의 첫 판 번호. 첫 판이거나 없는 판이면 None.
    등록 행이 있는지(지운 모델 · 짝 없는 모델)는 따로 get_registration(첫 판 번호)로 본다."""
    rows = _run(db_url, _FIRST_OF_MODEL_OF, (version_id,), lambda r: r[0])
    first = rows[0] if rows else None
    return first if first is not None and first != version_id else None


_BY_AAS = """
SELECT mv.ai_model_version_id, m.ai_model_id, c.aas_composition_id, ai.aas_instance_id, c.ai_dataset_id,
       mv.content_hash
FROM aas_instance ai
JOIN aas_composition c ON c.aas_composition_id = ai.aas_composition_id
JOIN ai_model m ON m.ai_model_id = c.ai_model_id AND m.deleted_at IS NULL
JOIN model_version mv ON mv.ai_model_id = m.ai_model_id
WHERE ai.aas_identifier = %s AND ai.version_label = %s
ORDER BY ai.aas_instance_id, COALESCE(mv.content_hash = %s, false) DESC, mv.ai_model_version_id LIMIT 1
"""
# AAS 짝은 모델에 걸려 있고 판에는 걸려 있지 않다. 그래서 같은 모델에 판이 여럿이면 받은 묶음 해시가 같은 판을 먼저 고른다.
# 해시가 없거나(None) 같은 판이 없으면 가장 작은 번호의 판이다(전의 동작).


def find_by_aas(db_url: str, aas_identifier: str, version_label: str, content_hash: str | None = None) -> dict[str, Any] | None:
    """같은 AAS 의 같은 판(셸 id · version_label)으로 등록된 판. 없거나 지운 모델이면 None. 이어하기가 쓴다.
    content_hash 를 주면 모델의 판 중 그 묶음 해시인 판을 먼저 고른다."""
    rows = _run(db_url, _BY_AAS, (aas_identifier, version_label, content_hash), lambda r: {
        "ai_model_version_id": r[0], "ai_model_id": r[1], "aas_composition_id": r[2],
        "aas_instance_id": r[3], "ai_dataset_id": r[4], "content_hash": r[5],
    })
    return rows[0] if rows else None


_BUNDLE = """
SELECT so.bucket_name, so.object_key
FROM model_version mv
JOIN storage_object so ON so.storage_object_id = mv.storage_object_id AND so.purged_at IS NULL
WHERE mv.ai_model_version_id = %s
"""


def bundle_ref(db_url: str, version_id: int) -> tuple[str, str] | None:
    """판의 모델 묶음 객체 (버킷, 키). 묶음 행이 없거나 지워졌으면 None."""
    rows = _run(db_url, _BUNDLE, (version_id,), lambda r: (r[0], r[1]))
    return rows[0] if rows else None
