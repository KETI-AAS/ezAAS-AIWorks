# 데이터셋 파일 요약(0234)을 남기고 읽는 자리: 데이터셋 버킷의 summary/<지문>.json — 새 표 · 새 칸 없음.
# 올리기가 남기고(keep_summary) 등록이 읽어 판 details 에 옮긴다(load_summary). 읽는 일 자체는 dataset_summary(순수).
import json
import logging

from . import dataset_summary
from .store import StoreUnavailable

log = logging.getLogger("capability-discovery")


def summary_key(digest: str) -> str:
    return f"summary/{digest}.json"


def load_summary(store, digest: str) -> dict | None:
    """남겨 둔 요약. 없거나 · 읽는 코드 판이 다르거나 · 꼴이 틀렸거나 · 저장소에 못 닿으면 None."""
    try:
        found = store.open_stream(summary_key(digest))
        data = None if found is None else b"".join(found[1])
    except StoreUnavailable as e:
        log.warning("데이터셋 요약을 읽지 못함: %s", e)
        return None
    if data is None:
        return None
    try:
        saved = json.loads(data)
    except ValueError:
        return None
    if not isinstance(saved, dict) or saved.pop("reader", None) != dataset_summary.READER:
        return None
    return saved


def keep_summary(store, digest: str, path: str, fmt: str, size: int) -> None:
    """같은 파일의 요약이 이미 있으면 다시 읽지 않는다. 남기지 못해도 올리기는 막지 않는다."""
    if load_summary(store, digest) is not None:
        return
    summary = dataset_summary.summarize(path, fmt, size)
    log.info("데이터셋 파일 읽음: 꼴 %s · %s", fmt, summary["status"])  # 열 이름 · 파일 이름은 싣지 않는다
    body = json.dumps({**summary, "reader": dataset_summary.READER}, ensure_ascii=False).encode("utf-8")
    try:
        store.put_bytes(summary_key(digest), body, "application/json")
    except StoreUnavailable as e:
        log.warning("데이터셋 요약을 남기지 못함: %s", e)
