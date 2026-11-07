# 등록 순서. 어댑터는 밖에서 넣어 준다(시험은 가짜를 넣는다). FastAPI 를 모른다.
# 순서: 묶음 해시(main) → Hub AASX 받기 → 읽기 · 명판 옮기기(여기까지 실패하면 아무것도 올리지 않는다)
#       → 객체 저장소 → 행 → DE 준비(실패해도 행은 둔다).
import hashlib
import logging
import os
import tempfile
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from . import aasx, nameplate
from .db import ObjectRef
from .de import PrepareResult
from .errors import RegistrationError
from .hub import HubClient
from .store import StoreUnavailable

log = logging.getLogger("model-registry")
REGISTRY_KEY = "_registry"  # AAS idShort 는 `_` 로 시작할 수 없어 AAS 가 준 키와 겹치지 않는다
AASX_CONTENT_TYPE = "application/asset-administration-shell-package"


@dataclass(frozen=True)
class Deps:
    store: Any  # exists(key) · upload(path, key, content_type)
    hub: HubClient
    register_rows: Callable[..., Any]  # db.register_rows
    prepare: Callable[[int, int], PrepareResult]  # (version_id, actor_id)
    db_url: str
    bucket: str


@dataclass(frozen=True)
class BundleInfo:
    path: str
    sha256: str
    size: int
    file_name: str


def hash_file(path: str) -> tuple[str, int]:
    """파일의 (SHA-256 hex, 바이트 수)."""
    h, n = hashlib.sha256(), 0
    with open(path, "rb") as f:
        while chunk := f.read(1 << 20):
            h.update(chunk)
            n += len(chunk)
    return h.hexdigest(), n


def with_screen_values(columns: dict, python_version: str | None) -> dict:
    """화면이 준 값을 details._registry 에 따로 둔다. AAS 에서 옮긴 칸은 고치지 않는다(복사)."""
    if python_version is None:
        return columns
    details = columns["details"]
    if REGISTRY_KEY in details:
        raise RegistrationError(500, "registration.reserved_key", "details 에 예약된 키가 이미 있다")
    new_details = {**details, REGISTRY_KEY: {"python_version": {"value": python_version, "source": "screen"}}}
    return {**columns, "details": new_details}


def _put_if_missing(deps: Deps, path: str, digest: str, content_type: str) -> None:
    key = f"sha256/{digest}"
    try:
        if not deps.store.exists(key):
            deps.store.upload(path, key, content_type)
    except StoreUnavailable as e:  # 저장소 오류만. 그 밖의 예외(코드 버그)는 그대로 올라가 500 이 된다
        log.warning("저장소 오류: %s", e)
        raise RegistrationError(
            503, "registration.store_unavailable", "객체 저장소에 닿지 못했다", retryable=True
        ) from None


def _prepare_summary(res: PrepareResult) -> tuple[dict | None, dict | None]:
    if res.ok and res.body is not None:
        return {"job_id": res.body.get("job_id"), "status": res.body.get("status")}, None
    return None, {"code": res.error_code, "status": res.status}


def register_model(
    deps: Deps, bundle: BundleInfo, *, actor_id: int, hub_key: str, name: str, task_type: str,
    python_version: str | None,
) -> dict:
    """등록 한 번. AAS 문제는 올리기 전에 실패한다. 행을 쓴 뒤 DE 준비가 실패해도 행은 둔다."""
    with tempfile.TemporaryDirectory(prefix="registry-aasx-") as tmpdir:
        aasx_path = deps.hub.fetch_aasx(hub_key, tmpdir)
        aasx_digest, aasx_size = hash_file(aasx_path)
        read = aasx.read_environment(aasx_path)
        environment = read["environment"]
        extracted = nameplate.extract(environment)
        product = nameplate.product_uri(environment)
        columns = with_screen_values(extracted["columns"], python_version)

        _put_if_missing(deps, bundle.path, bundle.sha256, "application/zip")
        _put_if_missing(deps, aasx_path, aasx_digest, AASX_CONTENT_TYPE)
        ids = deps.register_rows(
            deps.db_url,
            actor_id=actor_id,
            bundle=ObjectRef(deps.bucket, f"sha256/{bundle.sha256}", bundle.sha256, bundle.size,
                             bundle.file_name, "application/zip"),
            aasx=ObjectRef(deps.bucket, f"sha256/{aasx_digest}", aasx_digest, aasx_size,
                           os.path.basename(aasx_path), AASX_CONTENT_TYPE),
            name=name,
            task_type=task_type,
            product_aas_identifier=product,
            columns=columns,
            aas_identifier=read["shell_id"],
            aas_version_label=read["version_label"],
            aas_json=environment,
        )
    prepare, prepare_error = _prepare_summary(deps.prepare(ids.ai_model_version_id, actor_id))
    return {
        "ai_model_id": ids.ai_model_id,
        "ai_model_version_id": ids.ai_model_version_id,
        "aas_composition_id": ids.aas_composition_id,
        "aas_instance_id": ids.aas_instance_id,
        "prepare": prepare,
        "prepare_error": prepare_error,
        "skipped": extracted["skipped"],
    }
