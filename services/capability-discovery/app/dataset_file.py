# 학습 데이터셋 파일 올리기(0221). FastAPI 를 모른다 — 어댑터는 Deps 로 받는다(시험은 가짜를 넣는다).
# 순서(main 이 먼저 한 것: 행위자 확인 · 본문을 디스크로 흘려 지문 · 크기 · 상한 검사): 꼴 가름 → 저장소에 없을 때만 올림 → storage_object 행.
# 꼴은 가리지 않고 받는다(화면 accept 제한을 없앴다). 파일 안의 요약(0234)은 올릴 때 한 번 읽어 남긴다(dataset_summary_store) —
# 요약을 못 읽거나 못 남겨도 올리기는 성공이다.
import logging
import os

from . import dataset_summary
from .db import ObjectRef
from .errors import RegistrationError
from .dataset_summary_store import keep_summary
from .register import Deps, dataset_store_of
from .store import StoreUnavailable

log = logging.getLogger("capability-discovery")
DEFAULT_CONTENT_TYPE = "application/octet-stream"
_ZIP_HEADS = (b"PK\x03\x04", b"PK\x05\x06")  # 일반 zip · 빈 zip
_BY_EXTENSION = {".csv": "csv", ".tsv": "tsv", ".json": "json", ".jsonl": "json"}


def dataset_key(digest: str) -> str:
    """저장소 열쇠 — 지문이 열쇠라 같은 파일은 한 벌만 남는다(모델 묶음 · AASX 와 같은 꼴)."""
    return f"sha256/{digest}"


def detect_format(head: bytes, file_name: str) -> str:
    """파일의 꼴 이름: parquet · xlsx · zip · csv · tsv · json · other. 첫 바이트가 먼저, 그다음 확장자.
    xlsx 는 zip 이라 확장자가 .xlsx 일 때만 xlsx, 아니면 zip. 순수 함수."""
    ext = os.path.splitext(file_name)[1].lower()
    if head.startswith(b"PAR1"):
        return "parquet"
    if head[:4] in _ZIP_HEADS:
        return "xlsx" if ext == ".xlsx" else "zip"
    return _BY_EXTENSION.get(ext, "other")


def inspect_dataset(path: str, digest: str, size: int, file_name: str) -> dict:
    """요약만 읽는다(2 단계에서 파일을 고를 때). 저장소 · 행은 건드리지 않는다."""
    fmt = detect_format(_head(path), file_name)
    summary = dataset_summary.summarize(path, fmt, size)
    summary.pop("value_counts", None)  # 2 단계 화면은 쓰지 않는다 — 타깃 열의 라벨 수는 등록 뒤에 보인다
    return {"sha256": digest, "size_bytes": size, "format": fmt, "summary": summary}


def _head(path: str) -> bytes:
    with open(path, "rb") as f:
        return f.read(4)


def upload_dataset(deps: Deps, path: str, digest: str, size: int, file_name: str, content_type: str, actor_id: int) -> dict:
    """올린 데이터셋 파일을 저장소에 없을 때만 올리고 storage_object 행을 쓴다. 같은 파일을 또 올려도 객체 · 행은 한 벌이다.
    이미 행이 있으면 그 행의 이름 · 꼴을 돌려준다(처음 올린 이름)."""
    store, key = dataset_store_of(deps), dataset_key(digest)
    fmt = detect_format(_head(path), file_name)
    try:
        if not store.exists(key):
            store.upload(path, key, content_type)
    except StoreUnavailable as e:  # 저장소 오류만. 그 밖의 예외(코드 버그)는 그대로 올라가 500 이 된다
        log.warning("저장소 오류: %s", e)
        raise RegistrationError(503, "registration.store_unavailable", "객체 저장소에 닿지 못했다", retryable=True) from None
    row = deps.write_dataset_object(ObjectRef(store.bucket, key, digest, size, file_name, content_type), fmt, actor_id)
    keep_summary(store, digest, path, row["object_type"] or fmt, size)
    log.info("데이터셋 파일 올림: 꼴 %s · %d 바이트", row["object_type"] or fmt, size)  # 이름은 로그에 싣지 않는다
    return {"sha256": digest, "size_bytes": size, "file_name": row["file_name"], "format": row["object_type"] or fmt,
            "storage_object_id": row["storage_object_id"]}
