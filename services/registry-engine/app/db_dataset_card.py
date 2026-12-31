# 데이터셋 개요 · 키워드 · 공개 범위 쓰기(0201) — model_version.details._registry.dataset_card(등록마다) + ai_dataset.description · tags · license · data_category(비었을 때만).
# psycopg 는 db.py · db_read.py · db_contract.py · db_hub.py · db_catalog.py · db_overrides.py · db_dataset_file.py · db_training_dataset.py 와 이 파일에만. 메시지 · 로그에 접속 문자열도 값도 싣지 않는다.
# ai_dataset.task_type 과 dataset_version 은 건드리지 않는다(판 다시 쓰기 판정 metadata_matches 가 그대로).
import logging
from typing import Any

import psycopg
from psycopg.types.json import Jsonb

from .audit import write_audit
from .db import UNDECIDED_DATASET
from .db_overrides import _REG, _db_error
from .errors import RegistrationError

log = logging.getLogger("registry-engine")

_DETAILS = "SELECT details FROM model_version WHERE ai_model_version_id = %s FOR UPDATE"
_DATASET_OF = """
SELECT d.ai_dataset_id, d.product_aas_identifier
FROM dataset_version dv JOIN ai_dataset d ON d.ai_dataset_id = dv.aid_id
WHERE dv.aid_version_id = %s
"""
# 받은 글로 이 등록의 항목을 통째로 덮는다(다른 _registry 값 · 다른 details 칸은 그대로). 두 번 불러도 같은 결과.
_WRITE_CARD = f"""
UPDATE model_version
SET details = jsonb_set(CASE WHEN jsonb_typeof(details) = 'object' THEN details ELSE '{{}}'::jsonb END, '{{_registry}}',
                        {_REG} || jsonb_build_object('dataset_card', %s::jsonb))
WHERE ai_model_version_id = %s
"""
# 데이터셋 행은 비어 있을 때만 채운다(처음 적은 사람 것을 덮지 않는다). NULL 을 받으면 채우지 않는다.
# 공개 범위(public · private)는 license 칸에, 데이터 카테고리는 data_category 칸에 둔다
# (data_category 는 database/migrations/registry-engine/20261217-sohyun-asset-description-data-category.sql 이 만든다).
_FILL_ROW = (
    "UPDATE ai_dataset SET description = COALESCE(description, %s), tags = COALESCE(tags, %s),"
    " license = COALESCE(license, %s), data_category = COALESCE(data_category, %s) WHERE ai_dataset_id = %s"
)


def _pinned_version(details: Any) -> int | None:
    """details._registry.dataset_version_id(등록 때 묶은 데이터셋 판). 없거나 숫자가 아니면 None."""
    reg = details.get("_registry") if isinstance(details, dict) else None
    found = reg.get("dataset_version_id") if isinstance(reg, dict) else None
    return found if isinstance(found, int) and not isinstance(found, bool) else None


def _no_dataset() -> RegistrationError:
    return RegistrationError(409, "registration.no_dataset", "이 등록에는 데이터셋이 없다")


def _dataset_id(conn: psycopg.Connection, version_id: int) -> int:
    """그 판이 묶인 데이터셋 번호. 판이 없으면 404, 묶인 데이터셋이 없거나 「미정」 이면 409."""
    row = conn.execute(_DETAILS, (version_id,)).fetchone()
    if row is None:
        raise RegistrationError(404, "registration.not_found", "등록된 모델 판이 없다")
    pinned = _pinned_version(row[0])
    dataset = conn.execute(_DATASET_OF, (pinned,)).fetchone() if pinned is not None else None
    if dataset is None or dataset[1] == UNDECIDED_DATASET:
        raise _no_dataset()
    return dataset[0]


def write_dataset_card(db_url: str, version_id: int, entry: dict, actor: int) -> int:
    """등록의 dataset_card 를 쓰고 데이터셋 행의 빈 개요 · 키워드 · license(공개 범위) · data_category 를 채운다. 데이터셋 번호를 돌려준다. 감사 한 행을 같은 트랜잭션에."""
    summary, keywords, visibility = entry.get("summary"), entry.get("keywords"), entry.get("visibility")
    category = entry.get("data_category")
    try:
        with psycopg.connect(db_url, connect_timeout=5) as conn:
            dataset_id = _dataset_id(conn, version_id)
            conn.execute(_WRITE_CARD, (Jsonb(entry), version_id))
            conn.execute(_FILL_ROW, (summary or None, keywords or None, visibility or None, category or None, dataset_id))
            write_audit(conn, actor_id=actor, action="dataset.card", target_table="model_version",
                        target_id=version_id, detail={"ai_dataset_id": dataset_id, "status": "written"})
            return dataset_id
    except psycopg.Error as exc:
        raise _db_error(exc, "데이터셋 글 쓰기") from None
