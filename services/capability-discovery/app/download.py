# 파일 내려받기(0221): GET /model-registrations/{판}/files/{model|dataset|annotation}. annotation(0258)은 묶인 데이터셋 판의 주석 파일. FastAPI 를 모른다 — 어댑터는 Deps 로 받는다.
# 순서: 판 찾기(없으면 404) → 대상 객체(없으면 404) → 공개 범위 규칙(남의 비공개면 403) → 저장소에서 열기(없으면 404 · 멈추면 503) → 흘려 보내기 머리글.
# 객체는 통째로 메모리에 모으지 않고 1 MiB 덩어리로 흘려 보낸다. 열기는 응답 머리글을 보내기 전에 끝낸다(오류가 응답 코드로 나가게).
import logging
import os
import re
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote

from .annotation import MIME as ANNOTATION_MIME
from .catalog_view import dataset_card_visibility, registry_visibility
from .errors import RegistrationError
from .register import REGISTRY_KEY, Deps
from .store import StoreUnavailable

log = logging.getLogger("capability-discovery")
KINDS = ("model", "dataset", "annotation")
_DATASET_KINDS = ("dataset", "annotation")  # 데이터셋에 딸린 파일 — 데이터셋 카드의 공개 범위를 따른다
_SHA256 = re.compile(r"[0-9a-f]{64}")
DEFAULT_CONTENT_TYPE = "application/octet-stream"


@dataclass(frozen=True)
class Download:
    content_type: str
    chunks: Iterator[bytes]
    headers: dict[str, str]  # Content-Length · X-Content-Sha256 · Content-Disposition


def check_visibility(deps: Deps, kind: str, version_id: int, actor: int, first_details: Any) -> None:
    """검사 자리 — 공개 범위 규칙은 이 함수 한 곳에만 둔다.

    모델 파일은 그 모델 첫 판의 details._registry.visibility 를, 데이터셋 파일은 첫 판의 details._registry.dataset_card.visibility 를
    따르고 없으면 모델 값을 쓴다(주석 파일도 데이터셋 것과 같다). 「private」 이고 요청한 사람이 등록한 사람이 아니면 403, 공개이거나 값이 없는 옛 등록은 누구나 받는다.

    주의: 로그인이 생기기 전까지 이름뿐인 통제다 — 화면에 로그인이 없고 행위자(X-Actor-User-Id)는 서버 설정의 한 사람이며 헤더는 스스로 밝힌 값이다.
    공개 범위 · 내려받기 권한을 제대로 다루는 일은 뒤 카드가 한다. 그때까지 이 함수가 규칙이 들어갈 자리다.
    """
    value = registry_visibility(first_details)
    if kind in _DATASET_KINDS:
        registry = first_details.get(REGISTRY_KEY) if isinstance(first_details, dict) else None
        value = dataset_card_visibility(registry.get("dataset_card") if isinstance(registry, dict) else None) or value
    if value == "private" and deps.registration_owner(version_id) != actor:
        raise RegistrationError(403, "registration.not_owner", "비공개 파일은 이 모델을 등록한 사람만 받을 수 있다")


def content_disposition(file_name: str) -> str:
    """attachment; filename="<ASCII 대체>"; filename*=UTF-8''<퍼센트 인코딩>(RFC 5987). 한글 이름은 둘째 것이 정본이다."""
    ascii_name = re.sub(r"[^A-Za-z0-9._-]", "_", file_name)
    stem, ext = os.path.splitext(ascii_name)
    if not re.search(r"[A-Za-z0-9]", stem):  # 한글뿐인 이름 — 밑줄만 남으므로 이름 대신 download + 확장자
        ascii_name = "download" + ext
    return f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(file_name, safe='')}"


def _store_for(deps: Deps, bucket: str):
    if bucket == deps.bucket:
        return deps.store
    if deps.dataset_store is not None and bucket == deps.dataset_store.bucket:
        return deps.dataset_store
    return None


def annotation_object(deps: Deps, note: Any) -> dict | None:
    """알림 칸(labeled._registry.annotation) → 받을 객체 자리. 등록이 담은 파일(sha256 가 있는 것)만 — 경로만 있던 것 · 옛 등록은 None.
    형식은 등록이 내용으로 가린 꼴의 것(AAS 의 contentType 은 틀릴 수 있어 쓰지 않는다)."""
    if not isinstance(note, dict):
        return None
    digest, name = note.get("sha256"), note.get("name")
    if not isinstance(digest, str) or not _SHA256.fullmatch(digest) or not isinstance(name, str) or not name:
        return None
    return {"bucket_name": deps.bucket, "object_key": f"sha256/{digest}", "file_name": name,
            "content_type": ANNOTATION_MIME.get(note.get("format")), "content_hash": digest}


def open_download(deps: Deps, version_id: int, kind: str, actor: int) -> Download:
    if kind not in KINDS:
        raise RegistrationError(400, "registration.bad_request", "파일 종류는 model · dataset · annotation 중 하나여야 한다")
    target = deps.download_target(version_id, kind)
    if target is None:
        raise RegistrationError(404, "registration.not_found", "등록된 모델 판이 없다")
    if kind == "annotation":
        obj = annotation_object(deps, target.get("annotation"))
        if obj is None:
            raise RegistrationError(404, "registration.no_annotation_file", "이 등록에는 담긴 주석 파일이 없다")
    else:
        obj = target["object"]
    if obj is None:
        if kind == "dataset":
            raise RegistrationError(404, "registration.no_dataset_file", "이 등록에는 데이터셋 파일이 없다")
        raise RegistrationError(404, "registration.file_missing", "저장소에 파일이 없다")
    check_visibility(deps, kind, version_id, actor, target["first_details"])
    return stream_object(deps, obj, nosniff=kind == "annotation")


def stream_object(deps: Deps, obj: dict, *, nosniff: bool = False) -> Download:
    """객체 자리(bucket_name · object_key · file_name · content_type · content_hash) → 흘려 보내기. 공개 범위는 부르는 쪽이 먼저 본다.
    우리 버킷이 아니거나 저장소에 없으면 404, 저장소가 멈췄으면 503."""
    store = _store_for(deps, obj["bucket_name"])
    try:
        opened = store.open_stream(obj["object_key"]) if store is not None else None
    except StoreUnavailable as e:
        log.warning("내려받기 저장소 오류: %s", e)
        raise RegistrationError(503, "registration.store_unavailable", "객체 저장소에 닿지 못했다", retryable=True) from None
    if opened is None:
        raise RegistrationError(404, "registration.file_missing", "저장소에 파일이 없다")
    size, chunks = opened
    headers = {"Content-Length": str(size), "Content-Disposition": content_disposition(obj["file_name"])}
    if obj["content_hash"]:
        headers["X-Content-Sha256"] = obj["content_hash"].strip()
    if nosniff:
        headers["X-Content-Type-Options"] = "nosniff"  # 받은 쪽이 내용을 보고 꼴을 바꾸지 않게(AAS 형식 표시가 틀렸던 파일)
    return Download(obj["content_type"] or DEFAULT_CONTENT_TYPE, chunks, headers)
