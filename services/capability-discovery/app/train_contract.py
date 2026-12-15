# 엔진 학습 계약을 데이터셋 판 메타에 맞추는 순서. FastAPI · psycopg · httpx 를 모른다 - 부를 것은 인자로 받는다.
# 순서: 엔진 판 상태 → (판정이 끝났을 때만) 계약 읽기 → real 만 → 칸 검사 → 쓰기. 로그에는 판 번호와 낱말만.
import logging
import re
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from .errors import RegistrationError

log = logging.getLogger("capability-discovery")

ENGINE_UNREACHABLE = "train_contract.engine_unreachable"
ENGINE_REJECTED = "train_contract.engine_rejected"
VERSION_NOT_FOUND = "train_contract.version_not_found"
NOT_REAL = "train_contract.not_real"
ENGINE_NO_FORM = "train_contract.engine_no_form"
FORM_INVALID = "train_contract.form_invalid"
NO_DATASET = "train_contract.no_dataset"
DEFERRED = "train_contract.deferred"
DB_ERROR = "train_contract.db_error"
SYNC_FAILED = "train_contract.sync_failed"  # 위 낱말로 못 가른 예외(형 이름은 로그에만)

_JUDGED = ("succeeded", "failed")
_TARGET_KEY = "targetvariable"  # 엔진 prep/output_match.py 가 메타를 깊이 훑어 이 열쇠를 정답 열로 쓴다


@dataclass(frozen=True)
class SyncOutcome:
    status: str  # written | unchanged | not_judged | skipped
    notice: str | None


def _has_target_key(value: Any) -> bool:
    if isinstance(value, dict):
        for k, v in value.items():
            if re.sub(r"[^a-z0-9]", "", str(k).lower()) == _TARGET_KEY or _has_target_key(v):
                return True
    elif isinstance(value, list):
        return any(_has_target_key(v) for v in value)
    return False


def check_form(form: Any, version_id: int) -> str | None:
    """메타에 옮겨 쓸 칸이 맞는지 본다. 틀리면 알림 낱말, 맞으면 None."""
    if not isinstance(form, dict) or form.get("ai_model_version_id") != version_id:
        return FORM_INVALID
    if "params" in form or _has_target_key(form):
        return FORM_INVALID
    return None


def _skip(version_id: int, notice: str) -> SyncOutcome:
    log.info("학습 계약 맞추기 건너뜀: version=%s notice=%s", version_id, notice)
    return SyncOutcome("skipped", notice)


def _engine_notice(res: Any) -> str:
    if res.status is None:
        return ENGINE_UNREACHABLE
    return VERSION_NOT_FOUND if res.status == 404 else ENGINE_REJECTED


def sync_one(
    version_id: int,
    *,
    model_status: Callable[[int], Any],
    read_contract: Callable[[int], Any],
    write: Callable[[int, dict], str],
) -> SyncOutcome:
    """판 하나의 계약을 맞춘다. 엔진 · DB 오류는 알림 낱말로 바꾼다."""
    st = model_status(version_id)
    if not st.ok:
        return _skip(version_id, _engine_notice(st))
    prepare = (st.body or {}).get("prepare")
    if not isinstance(prepare, dict) or prepare.get("status") not in _JUDGED:
        return SyncOutcome("not_judged", None)
    res = read_contract(version_id)
    if not res.ok:
        return _skip(version_id, _engine_notice(res))
    body = res.body or {}
    if body.get("provenance") != "real":
        return _skip(version_id, NOT_REAL)
    form = body.get("metadata_form")
    if form is None:
        return _skip(version_id, ENGINE_NO_FORM)
    if check_form(form, version_id) is not None:
        return _skip(version_id, FORM_INVALID)
    try:
        result = write(version_id, form)
    except RegistrationError:
        return _skip(version_id, DB_ERROR)
    if result == "no_dataset":
        return _skip(version_id, NO_DATASET)
    return SyncOutcome(result, None)


def _guarded(sync: Callable[[int], SyncOutcome], version_id: int) -> SyncOutcome:
    try:
        return sync(version_id)
    except Exception as e:  # 읽기 응답을 막지 않는다
        log.warning("학습 계약 맞추기 실패: version=%s %s", version_id, type(e).__name__)
        return SyncOutcome("skipped", SYNC_FAILED)


def fill_missing(
    rows: list[dict], sync: Callable[[int], SyncOutcome], budget_s: float = 2.0,
    clock: Callable[[], float] = time.monotonic,
) -> list[dict]:
    """행마다 has_train_contract 를 빼고 train_contract 를 단다. 계약이 없는 행만 시간 상한 안에서 맞춘다."""
    start, out = clock(), []
    for row in rows:
        new = {k: v for k, v in row.items() if k != "has_train_contract"}
        if row.get("has_train_contract"):
            tc = {"present": True, "notice": None}
        elif (row.get("dataset") or {}).get("undecided"):
            tc = {"present": False, "notice": NO_DATASET}
        elif clock() - start > budget_s:
            tc = {"present": False, "notice": DEFERRED}
        else:
            o = _guarded(sync, row["ai_model_version_id"])
            tc = {"present": o.status in ("written", "unchanged"), "notice": o.notice}
        out.append({**new, "train_contract": tc})
    return out
