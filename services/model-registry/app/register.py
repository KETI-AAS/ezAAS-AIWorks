# 등록 순서. 어댑터는 밖에서 넣어 준다(시험은 가짜를 넣는다). FastAPI 를 모른다.
# 순서: 묶음 해시(main) → AASX 얻기(서버2 거울 자료로 포장 + 첨부만 Hub 에서 받아 보탬 · 올려 둔 파일) → 읽기 · 명판 옮기기 · 데이터셋 읽기
#       (read_aas: 여기까지 실패하면 아무것도 올리지 않는다. 데이터셋이 없으면 거절) → 객체 저장소 → 행 → DE 준비(실패해도 행은 둔다).
# AASX 올리기(upload_aasx)는 같은 read_aas 로 검사하고 AASX 만 저장소에 올린다(행 없음).
# 학습 번호로 등록하는 순서는 train_register.py 에 있다(이 파일의 읽기 · 저장소 · 준비 도우미를 쓴다).
import dataclasses
import hashlib
import json
import logging
import os
import posixpath
import tempfile
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Literal
from zipfile import BadZipFile, ZipFile

from . import aasx, annotation, base_model as base_model_answer, dataset, nameplate, training_dataset
from .aasx_pack import bind_environment, check_readable, pack
from .db import DatasetFileRef, ObjectRef
from .dataset_summary import keep_target_labels
from .dataset_summary_store import load_summary
from .de import PrepareResult
from .errors import RegistrationError
from .hub import HubClient
from .inference_fields import InferenceFields, registry_entries, sources_summary, with_dataset_screen_values
from .model_card import ModelCard
from .store import StoreUnavailable

log = logging.getLogger("model-registry")
REGISTRY_KEY = "_registry"  # AAS idShort 는 `_` 로 시작할 수 없어 AAS 가 준 키와 겹치지 않는다
AASX_CONTENT_TYPE = "application/asset-administration-shell-package"
# 모델 묶음 zip 의 항목 수 상한. 기준 입력 읽기(GET …/reference-input)가 부를 때마다 목차 전체를 푼다.
# 근거: poc 묶음 넷을 잼(2026-12-04) — 항목 4개. AASX 항목 상한과 같은 수
BUNDLE_MAX_ENTRIES = 10_000


@dataclass(frozen=True)
class Deps:
    store: Any  # exists(key) · upload(path, key, content_type)
    hub: HubClient
    register_rows: Callable[..., Any]  # db.register_rows
    prepare: Callable[[int, int], PrepareResult]  # (version_id, actor_id)
    db_url: str
    bucket: str
    actor_exists: Callable[[int], bool]  # db.actor_exists(db_url, ·)
    nameplate_semantic_ids: tuple[str, ...] = ()
    dataset_semantic_ids: tuple[str, ...] = ()
    list_registrations: Callable[[int], list[dict]] | None = None  # db_read.list_registrations(db_url, ·)
    get_registration: Callable[[int], dict | None] | None = None  # db_read.get_registration(db_url, ·)
    registered_version_of: Callable[[int], int | None] | None = None  # db_read.registered_version_of(db_url, ·) — 뒤 판이면 모델의 첫 판 번호
    model_status: Callable[[int], Any] | None = None  # de.model_version_status(·, 판 번호, 시간 상한)
    read_train_contract: Callable[[int], Any] | None = None  # de.train_contract(·, 판 번호, 시간 상한)
    write_train_contract: Callable[[int, dict], str] | None = None  # db_contract.write_train_contract(db_url, ·, ·)
    write_train_contract_audited: Callable[[int, dict, int], str] | None = None  # db_contract.write_train_contract(db_url, ·, ·, audit_actor=·) — 사람이 맞추기를 누른 길. 없으면 write_train_contract
    clear_train_contract: Callable[[int], bool] | None = None  # db_contract.clear_train_contract(db_url, ·)
    bundle_ref: Callable[[int], tuple[str, str] | None] | None = None  # db_read.bundle_ref(db_url, ·)
    fetch_artifact: Callable[[int, str, int, str], Any] | None = None  # de.fetch_artifact(·, 학습 번호, kind, 행위자, 저장 경로, 상한, 시간)
    link_produced: Callable[[int, int, int], Any] | None = None  # de.link_produced_version(·, 학습 번호, 판 번호, 행위자)
    find_registration_by_aas: Callable[..., dict | None] | None = None  # db_read.find_by_aas(db_url, 셸 id, 판, 묶음 해시)
    # 학습 결과 판이 그 학습의 데이터셋을 이어받는다(0278): db_training_dataset.inherit_from_train_run(db_url, 학습 번호, 판 번호)
    inherit_training_dataset: Callable[[int, int], dict] | None = None
    list_hub_instances: Callable[..., dict] | None = None  # db_hub.list_instances(db_url, q=·, include_deleted=·, limit=·, offset=·) — 읽기만
    hub_environment_columns: Callable[..., tuple | None] | None = None  # db_hub.get_environment_columns(db_url, ·, include_deleted=·) — 읽기만
    # 목록 · 상세 읽기 길(db_catalog) — 모두 읽기만. 모델 · 데이터셋 목록은 (limit, 찾는 글 | None), 짝 목록은 (limit),
    # 상세는 (번호) → 날 값 · 없으면 None, 줄 수는 () → {models, datasets, pairs}
    catalog_models: Callable[[int, str | None], list[dict]] | None = None
    catalog_counts: Callable[[], dict] | None = None
    catalog_model: Callable[[int], dict | None] | None = None
    catalog_superseded: Callable[[int], int | None] | None = None  # db_catalog.get_superseded_by(db_url, ·) — 대신된 판 → 살아 있는 새 판 번호(0289)
    catalog_datasets: Callable[[int, str | None], list[dict]] | None = None
    catalog_dataset: Callable[[int], dict | None] | None = None
    catalog_pairs: Callable[[int], list[dict]] | None = None
    catalog_pair: Callable[[int], dict | None] | None = None
    # 어긋남 칸 고치기(overrides) — 주인 읽기 · 고침 쓰기(db_overrides)
    registration_owner: Callable[[int], int | None] | None = None
    write_overrides: Callable[[int, dict, int], str] | None = None
    # 등록 뒤 데이터셋 개요 · 키워드 · 공개 범위 저장(0201) — db_dataset_card.write_dataset_card(db_url, 판 번호, 항목, 행위자) → 데이터셋 번호
    write_dataset_card: Callable[[int, dict, int], int] | None = None
    # 학습 데이터셋 파일(0221): 데이터셋 버킷 저장소(exists · upload · stat · open_stream) — 없으면 올리기 · 내려받기 길이 닫힌다
    dataset_store: Any = None
    download_target: Callable[[int, str], dict | None] | None = None  # db_dataset_file.read_download_target(db_url, 판 번호, 종류) → {first_details, object} | None
    find_dataset_object: Callable[[str, str], int | None] | None = None  # db_dataset_file.find_dataset_object(db_url, 버킷, 열쇠) → storage_object_id | None
    write_dataset_object: Callable[[Any, str, int], dict] | None = None  # db_dataset_file.upsert_dataset_object(db_url, ObjectRef, 꼴, 행위자) → {storage_object_id, file_name, object_type, size_bytes}
    # 학습 데이터셋 잇기(0245): db_training_dataset.link_ready_dataset(db_url, ·키워드 인자) → details 에 적은 칸. 없으면 잇지 않고 not_wired 로 남긴다
    link_training_dataset: Callable[..., dict] | None = None
    # 잇기 실패를 판 details 에 남긴다(0247): db_training_dataset.mark_link_failed(db_url, version_id)
    mark_link_failed: Callable[[int], None] | None = None
    # 관리자 페어 삭제(0254): db_admin_delete.delete_plan(db_url, 버전, 행위자) · delete_pair(db_url, 버전, 지문, 행위자, 되살림 자리)
    delete_plan: Callable[[int, int], dict] | None = None
    delete_pair: Callable[[int, str, int], dict] | None = None
    # 저장소 둘러보기(0270 · db_storage) — 읽기만. 버킷 묶음은 storage_browse.buckets_of 가 준다
    storage_objects: Callable[..., dict] | None = None  # db_storage.list_objects(db_url, 버킷들, bucket=·, ref=·, limit=·)
    storage_object: Callable[..., dict | None] | None = None  # db_storage.get_object(db_url, 버킷들, object_id=· | location=·)
    storage_buckets: Callable[[tuple], list[dict]] | None = None  # db_storage.bucket_summary(db_url, 버킷들)
    storage_bucket_objects: Callable[[str, str, int], dict] | None = None  # db_storage.bucket_objects(db_url, 버킷, 앞머리, limit)


@dataclass(frozen=True)
class AasxRef:
    """AASX 출처. mirror: 허브 인스턴스 키(서버2 거울 자료로 우리가 AASX 를 만듦), hub: 허브 인스턴스 키(서버2 포장은 같고
    File 값이 가리키는 첨부만 Hub 에서 받아 보탬 — Hub 의 AASX 는 저장하지 않음), upload: 올리기 경로가 준 sha256(소문자 hex)."""

    kind: Literal["mirror", "hub", "upload"]
    value: str


@dataclass(frozen=True)
class AasRead:
    environment: dict
    shell_id: str
    aas_version: str
    version_label: str
    columns: dict
    skipped: list
    product: str
    dataset: dataset.DatasetRows
    dataset_notes: list[str]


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


def with_screen_values(columns: dict, python_version: str | None, inference: InferenceFields | None = None) -> dict:
    """화면이 준 값을 details._registry 에 따로 둔다. AAS 에서 옮긴 칸은 고치지 않는다(복사)."""
    if python_version is None and inference is None:
        return columns
    if REGISTRY_KEY in (details := columns["details"]):
        raise RegistrationError(500, "registration.reserved_key", "details 에 예약된 키가 이미 있다")
    entries = {} if python_version is None else {"python_version": {"value": python_version, "source": "screen"}}
    if inference is not None:  # 로그는 출처 낱말만
        log.info("추론 화면값 출처: %s", sources_summary(inference))
        entries |= registry_entries(inference)
    return {**columns, "details": {**details, REGISTRY_KEY: entries}}


def aasx_source_of(aasx_ref: AasxRef, hub_counts: dict | None) -> str:
    """AASX 를 어디서 얻었나: mirror | mirror+hub | upload."""
    return "mirror+hub" if hub_counts is not None else aasx_ref.kind if aasx_ref.kind == "upload" else "mirror"


def with_source_values(columns: dict, source: str, digest: str, hub_counts: dict | None, hub_names: list[str] | None = None) -> dict:
    """AASX 출처 셋(aasx_source · aasx_sha256 · hub_attachments)을 details._registry 에 더한다 — 결과를 주소로 다시 열 때 읽는다(0161).
    hub_attachments 는 셈과 까닭 낱말만(이름 · 셸 id 없음) · Hub 에 닿지 않았으면 None. 이미 있는 _registry 값은 그대로 둔다."""
    details = columns["details"]
    registry = details.get(REGISTRY_KEY)
    registry = registry if isinstance(registry, dict) else {}
    added = {"aasx_source": source, "aasx_sha256": digest, "hub_attachments": hub_counts}
    if hub_names is not None:  # 담은 첨부의 파일 이름(0258 — 등록 결과 화면이 보인다). 로그에는 싣지 않는다
        added["hub_attachment_names"] = hub_names
    return {**columns, "details": {**details, REGISTRY_KEY: {**registry, **added}}}


def with_visibility(columns: dict, visibility: str | None, actor_id: int, at: str) -> dict:
    """사람이 고른 공개 범위를 details._registry.visibility 에 더한다(파일 받기 · 저장소 둘러보기가 남의 비공개를 막는다 — download.check_visibility · 로그인 전까지 이름뿐인 통제). 고르지 않았으면 그대로.
    이미 있는 _registry 값은 그대로 둔다."""
    if visibility is None:
        return columns
    details = columns["details"]
    registry = details.get(REGISTRY_KEY)
    registry = registry if isinstance(registry, dict) else {}
    entry = {"value": visibility, "source": "user", "actor": actor_id, "at": at}
    return {**columns, "details": {**details, REGISTRY_KEY: {**registry, "visibility": entry}}}


def with_dataset_screen(columns: dict, detail_type: str | None) -> dict:
    """화면 2단계의 세부 유형을 details._registry.dataset_screen = {detail_type} 에 남긴다(0221). 적용 과제는 받지 않는다 — 화면 A4 답(inference_fields.problem)이 정본이다.
    없으면 그대로. 판 metadata 에는 넣지 않는다 — 넣으면 판 다시 쓰기 판정이 바뀐다. 이미 있는 _registry 값은 그대로 둔다."""
    if detail_type is None:
        return columns
    details = columns["details"]
    registry = details.get(REGISTRY_KEY)
    registry = registry if isinstance(registry, dict) else {}
    entry = {"detail_type": detail_type}
    return {**columns, "details": {**details, REGISTRY_KEY: {**registry, "dataset_screen": entry}}}


def with_dataset_title(columns: dict, title: str | None) -> dict:
    """등록 2단계 데이터셋 제목을 details._registry.dataset_title 에 남긴다(0296 · 사람 12-10 「2단계 제목 우선 · urn 은 작은 글자로 곁에」).
    trim 뒤 비면 그대로. AAS 이름이 있어도 남긴다 — 저장된 데이터셋 이름은 바꾸지 않고, 목록 · 상세가 이 값을 제목으로 따로 보인다.
    판 metadata 에는 넣지 않는다 — 넣으면 판 다시 쓰기 판정이 바뀐다. 이미 있는 _registry 값은 그대로 둔다."""
    t = (title or "").strip()
    if not t:
        return columns
    details = columns["details"]
    registry = details.get(REGISTRY_KEY)
    registry = registry if isinstance(registry, dict) else {}
    return {**columns, "details": {**details, REGISTRY_KEY: {**registry, "dataset_title": t}}}


def with_dataset_file(columns: dict, summary: dict | None) -> dict:
    """올린 데이터셋 파일에서 읽은 요약(0234)을 details._registry.dataset_file 에 남긴다. 없으면 그대로.
    AAS 가 준 칸은 고치지 않는다 — 두 값은 따로 보인다. 이미 있는 _registry 값은 그대로 둔다."""
    if summary is None:
        return columns
    details = columns["details"]
    registry = details.get(REGISTRY_KEY)
    registry = registry if isinstance(registry, dict) else {}
    return {**columns, "details": {**details, REGISTRY_KEY: {**registry, "dataset_file": summary}}}


def _target_of(rows: dataset.DatasetRows | None) -> tuple[str | None, str | None]:
    """(타깃 열 이름, 문제 종류). 타깃은 화면 · 첨부가 정한 열(labeled._registry.annotation.target), 없으면 AAS 의 TargetVariable."""
    if rows is None:
        return None, None
    registry = (rows.labeled or {}).get(REGISTRY_KEY) or {}
    note = (registry.get("annotation") or {}).get("target") or {}
    column = note.get("column_name") or rows.metadata.get("TargetVariable")
    return column if isinstance(column, str) else None, registry.get("problem") or rows.problem


def with_training_dataset(columns: dict, entry: dict | None) -> dict:
    """데이터셋 파일의 열이 입력 칸 + 타깃과 다르거나 잇지 못한 까닭(0245)을 details._registry.training_dataset 에 남긴다. 없으면 그대로.
    이미 있는 _registry 값은 그대로 둔다."""
    if entry is None:
        return columns
    details = columns["details"]
    registry = details.get(REGISTRY_KEY)
    registry = registry if isinstance(registry, dict) else {}
    return {**columns, "details": {**details, REGISTRY_KEY: {**registry, "training_dataset": entry}}}


def dataset_store_of(deps: Deps):
    if deps.dataset_store is None:
        raise RegistrationError(500, "registration.dataset_store_not_wired", "데이터셋 저장소가 연결돼 있지 않다")
    return deps.dataset_store


def check_dataset_file(deps: Deps, sha256: str) -> DatasetFileRef:
    """등록이 가리킨 데이터셋 파일이 올라와 있는지: 저장소에 객체가 있고 storage_object 행도 있어야 한다. 하나라도 없으면 400.
    저장소에 닿지 못하면 503. 행을 쓰기 전에 부른다."""
    store, key = dataset_store_of(deps), f"sha256/{sha256}"
    try:
        size = store.stat(key)
    except StoreUnavailable as e:
        log.warning("저장소 오류: %s", e)
        raise RegistrationError(503, "registration.store_unavailable", "객체 저장소에 닿지 못했다", retryable=True) from None
    object_id = deps.find_dataset_object(store.bucket, key) if size is not None else None
    if size is None or object_id is None:
        raise RegistrationError(400, "registration.dataset_file_not_uploaded",
                                "올린 데이터셋 파일이 없다 — 먼저 데이터셋 파일을 올린다")
    return DatasetFileRef(object_id, store.bucket, key)


def _read_dataset(
    deps: Deps, aasx_path: str, environment: dict
) -> tuple[dataset.DatasetRows | None, list[str]]:
    """데이터셋 행 값과 알림 낱말. 데이터셋 · annotation 문제로는 등록을 거절하지 않는다."""
    rows, notes = dataset.extract(environment, semantic_ids=deps.dataset_semantic_ids)
    notes_out = list(notes)
    if rows is None or rows.labeled is None:
        return rows, notes_out
    if REGISTRY_KEY in rows.labeled:
        raise RegistrationError(500, "registration.reserved_key", "Labeled 에 예약된 키가 이미 있다")
    registry: dict = {"problem": rows.problem}  # 엔진이 문제 종류를 다시 가르지 않게 고른 결과를 적는다
    note = _annotation_note(aasx_path, rows.annotation_file, notes_out) if rows.annotation_file is not None else None
    note, registry["label_names_source"] = annotation.with_label_names(note, rows.labeled)
    if note is not None:
        registry["annotation"] = note
    log.info("라벨 이름 출처: %s", registry["label_names_source"])  # 낱말만
    return dataclasses.replace(rows, labeled={**rows.labeled, REGISTRY_KEY: registry}), notes_out


def _annotation_note(aasx_path: str, file_name: str, notes_out: list[str]) -> dict:
    """첨부 annotation 표를 읽은 알림 칸(타깃 · 확률 또는 까닭 낱말). 알림 낱말은 notes_out 에 더한다."""
    data, issue = aasx.read_supplementary(aasx_path, file_name)
    read = annotation.read_annotation(data, file_name) if data is not None else None
    # 담긴 파일이면 내려받기 자리(0258): 이름 · 내용으로 가린 꼴 · 크기 · sha256 — 파일은 등록이 저장소 sha256/<해시> 에 따로 둔다
    stored = ({"name": posixpath.basename(file_name.replace("\\", "/")) or None, "format": read.format if read else None,
               "size_bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()} if data is not None else {})
    if read is not None and read.target is not None:
        notes_out.extend(read.notes)
        return {"file": file_name, **stored, "target": read.target,
                **({"probabilities": read.probabilities} if read.probabilities else {}),
                **({"inputs": list(read.inputs)} if read.inputs else {})}
    issue = read.issue if read is not None else issue
    notes_out.append(str(issue))
    return {"file": file_name, **stored, "issue": issue}


def annotation_of(labeled: dict | None) -> dict | None:
    """labeled._registry.annotation(등록이 읽은 주석 파일 알림 칸). 없으면 None."""
    note = ((labeled or {}).get(REGISTRY_KEY) or {}).get("annotation")
    return note if isinstance(note, dict) else None


def _store_annotation(deps: Deps, aasx_path: str, labeled: dict | None) -> None:
    """AASX 에 담긴 주석 파일을 모델 저장소 sha256/<해시> 에 따로 둔다(없을 때만) — 상세의 「주석 파일」 내려받기가 읽는다(0258).
    AASX 에서 다시 꺼낸 바이트의 해시가 알림 칸 것과 다르면 두지 않는다(받기는 그때 404)."""
    note = annotation_of(labeled)
    if not note or not isinstance(note.get("sha256"), str) or not isinstance(note.get("file"), str):
        return
    data, _ = aasx.read_supplementary(aasx_path, note["file"])
    if data is None or hashlib.sha256(data).hexdigest() != note["sha256"]:
        log.warning("주석 파일을 다시 꺼내지 못해 따로 두지 않음")
        return
    key = f"sha256/{note['sha256']}"
    try:
        if not deps.store.exists(key):
            deps.store.put_bytes(key, data, annotation.MIME.get(note.get("format"), "application/octet-stream"))
    except StoreUnavailable as e:
        log.warning("저장소 오류: %s", e)
        raise RegistrationError(503, "registration.store_unavailable", "객체 저장소에 닿지 못했다", retryable=True) from None


def read_aas(deps: Deps, aasx_path: str) -> AasRead:
    """AASX 검사 한 곳. 등록과 올리기가 같이 부른다. 데이터셋이 없으면 거절한다(짝에는 정해진 데이터셋이 필요)."""
    read = aasx.read_environment(aasx_path)
    environment = read["environment"]
    extracted = nameplate.extract(environment, semantic_ids=deps.nameplate_semantic_ids)
    product = nameplate.product_uri(environment, semantic_ids=deps.nameplate_semantic_ids)
    rows, notes = _read_dataset(deps, aasx_path, environment)
    if rows is None:
        raise RegistrationError(
            422, "registration.dataset_missing",
            f"AAS 에 쓸 수 있는 AIDataset 서브모델이 없다({','.join(notes)}) — 짝에는 정해진 데이터셋이 있어야 한다",
        )
    return AasRead(environment, read["shell_id"], read["aas_version"], read["version_label"], extracted["columns"],
                   extracted["skipped"], product, rows, notes)


def _mirror_columns(deps: Deps, key: str) -> tuple:
    """서버2 거울의 인스턴스 자료 칸(셸 · 서브모델 · 개념 · …). 목록 조건 밖이면 db_hub 가 404 를 던진다.
    Hub 에 닿기 전의 목록 조건 확인도 이 읽기 하나다 — 읽기 길이 없으면 확인 못 한 채 Hub 에 닿지 않는다(0156 이 찾은 구멍)."""
    if deps.hub_environment_columns is None:
        raise RegistrationError(500, "registration.mirror_not_wired", "허브 거울 읽기 길이 연결돼 있지 않다")
    cols = deps.hub_environment_columns(int(key))
    if cols is None:
        raise RegistrationError(404, "registration.hub_instance_not_found", "허브 인스턴스가 동기화 표에 없다")
    return cols


def _hub_attachments(deps: Deps, key: str, tmpdir: str, wanted: list[str]) -> tuple[dict[str, bytes], dict[str, int]]:
    """Hub 에서 AASX 를 한 번 받아 wanted 경로의 첨부만 꺼낸다. Hub 의 AASX 는 꺼낸 뒤 버린다.
    Hub 쪽 실패(로그인 · 크기 상한 · 응답 없음 · 응답 꼴)는 등록을 막는다 — 밑 까닭은 reason 칸에 원래 코드 낱말로 남는다."""
    try:
        path = deps.hub.fetch_aasx(key, tmpdir)
        try:
            return aasx.read_hub_attachments(path, wanted)
        finally:
            try:
                os.unlink(path)
            except OSError:
                pass
    except RegistrationError as e:
        log.warning("Hub 첨부를 받지 못해 등록을 막음: %s", e.code)
        raise RegistrationError(
            503 if e.status == 503 else 502, "registration.hub_attachments_failed",
            "Hub 에서 첨부 파일을 받지 못했습니다 · 잠시 뒤 다시 해 주세요",
            retryable=e.retryable, reason=e.code.removeprefix("registration."),
        ) from None


def _pack_mirror(deps: Deps, key: str, tmpdir: str, *, use_hub: bool = False) -> tuple[str, dict | None, list[str] | None]:
    """서버2 거울의 인스턴스 자료로 AASX 를 만들어 tmpdir/hub-<키>.aasx 에 쓴다. 목록 조건 밖이면 db_hub 가 404 를 던진다.
    use_hub 이고 File 값 가운데 실제 파일을 가리키는 것이 있을 때만 Hub 에서 첨부를 받아 포장에 보탠다(environment 는 고치지 않는다).
    돌려주는 것: (경로, Hub 첨부 셈 — Hub 에 닿지 않았으면 None, 담은 첨부의 파일 이름 — Hub 에 닿지 않았으면 None)."""
    cols = _mirror_columns(deps, key)
    environment = bind_environment(cols[0], cols[1], cols[2])
    wanted = aasx.attachment_paths(environment) if use_hub else []
    files: dict[str, bytes] = {}
    counts: dict | None = None
    names: list[str] | None = None
    if wanted:
        check_readable(environment)  # 읽히지 않는 자료로 Hub 에 닿지 않는다
        files, reasons = _hub_attachments(deps, key, tmpdir, wanted)
        counts = {"packed": len(files), "unmatched": len(wanted) - len(files), "unmatched_reasons": reasons}
        names = sorted(posixpath.basename(p) for p in files)  # 사람에게 보일 이름(0258) — 로그에는 셈만
        log.info("Hub 첨부: 담음 %d · 못 담음 %d · 까닭 %s", counts["packed"], counts["unmatched"], json.dumps(reasons, sort_keys=True))  # 셈만
    data = pack(environment, files)
    path = os.path.join(tmpdir, f"hub-{key}.aasx")
    with open(path, "wb") as f:
        f.write(data)
    log.info("거울 자료로 AASX 포장: 키 %s · %d 바이트 · sha256 %s", key, len(data), hashlib.sha256(data).hexdigest())
    return path, counts, names


def _fetch_aasx(deps: Deps, ref: AasxRef, tmpdir: str) -> tuple[str, dict | None, list[str] | None]:
    """AASX 를 tmpdir 에 만들어 (경로, Hub 첨부 셈, 담은 첨부 이름)을 돌려준다. 어댑터끼리 부르지 않으므로 엮는 일은 여기서 한다."""
    if ref.kind in ("mirror", "hub"):
        return _pack_mirror(deps, ref.value, tmpdir, use_hub=ref.kind == "hub")
    dest = os.path.join(tmpdir, f"{ref.value[:12]}.aasx")
    try:
        found = deps.store.download(f"sha256/{ref.value}", dest)
    except StoreUnavailable as e:
        log.warning("저장소 오류: %s", e)
        raise RegistrationError(
            503, "registration.store_unavailable", "객체 저장소에 닿지 못했다", retryable=True
        ) from None
    if not found:
        raise RegistrationError(404, "registration.aasx_not_uploaded", "올린 AASX 가 없다 — 먼저 AASX 를 올린다")
    if hash_file(dest)[0] != ref.value:
        raise RegistrationError(422, "registration.aasx_invalid", "저장소의 AASX 가 해시와 맞지 않는다")
    return dest, None, None


def require_actor(deps: Deps, actor_id: int) -> None:
    if not deps.actor_exists(actor_id):
        raise RegistrationError(403, "registration.unknown_actor", "등록할 수 없는 사용자다")


def environment_fields(environment: dict, limit: int) -> dict:
    """화면이 옛 트리 뷰어로 그릴 AAS 구조. 응답에 실리는 크기(JSON 바이트)가 limit(= AASX 올리기 상한)를 넘으면 싣지 않고 까닭만 준다."""
    size = len(json.dumps(environment, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    if size > limit:
        log.info("AAS 구조가 응답 상한을 넘어 싣지 않음: %d > %d 바이트", size, limit)
        return {"environment": None, "environment_omitted": "too_large"}
    return {"environment": environment}


def upload_aasx(deps: Deps, aasx_path: str, digest: str, size: int, file_name: str, *, environment_limit: int) -> dict:
    """올린 AASX 를 등록과 같은 검사로 읽고, 통과하면 저장소에 없을 때만 올린다. 행은 쓰지 않는다.
    같은 검사에서 읽은 AAS 구조(environment)를 함께 내준다 — 파일 안의 내용 그대로이고 서버 경로 · 설정 값은 없다."""
    read = read_aas(deps, aasx_path)
    _put_if_missing(deps, aasx_path, digest, AASX_CONTENT_TYPE)
    rows = read.dataset
    return {
        **environment_fields(read.environment, environment_limit),
        "aasx_sha256": digest,
        "size_bytes": size,
        "file_name": file_name,
        "shell_id": read.shell_id,
        "version_label": read.version_label,
        "aas_version": read.aas_version,
        "product_uri": read.product,
        "skipped": read.skipped,
        "dataset": {"name": rows.name, "version": rows.version, "problem": rows.problem,
                    "product_aas_identifier": rows.product_aas_identifier, "notes": read.dataset_notes},
    }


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


def _check_bundle_entries(path: str) -> None:
    """묶음 zip 의 항목 수만 본다. zip 이 아니면 지금처럼 DE 준비가 거른다(여기서 막지 않는다)."""
    try:
        with ZipFile(path) as zf:
            count = len(zf.infolist())
    except (BadZipFile, OSError):
        return
    if count > BUNDLE_MAX_ENTRIES:
        raise RegistrationError(
            422, "registration.bundle_too_many_entries", f"모델 묶음의 파일이 너무 많습니다(최대 {BUNDLE_MAX_ENTRIES}개)"
        )


def _link_training_dataset(
    deps: Deps, ids, dataset_file: DatasetFileRef, summary: dict, dataset_sha256: str, actor_id: int, name: str,
) -> dict:
    """열이 맞는 판에 엔진 학습 데이터셋 사슬을 만든다(한 트랜잭션). 어떤 실패도 등록을 막지 않는다(_link_or_mark_failed)."""
    if deps.link_training_dataset is None:
        return {"state": "not_linked", "reason": "not_wired"}
    rows = summary.get("rows")
    return _link_or_mark_failed(deps, ids.ai_model_version_id, lambda: deps.link_training_dataset(
        version_id=ids.ai_model_version_id, storage_object_id=dataset_file.storage_object_id,
        actor_id=actor_id, name=name, version_label=ids.aid_version_label,
        record_count=rows if type(rows) is int else None, column_count=len(summary["column_names"]),
        source_uri=f"registry:dataset-upload/{dataset_sha256}"))


def _link_or_mark_failed(deps: Deps, version_id: int, link: Callable[[], dict]) -> dict:
    """잇기를 한 번 한다. 어떤 실패도 등록을 막지 않는다 — 예외 종류만 로그에 남기고 link_failed.
    link_failed 는 판 details 에도 남긴다(0247) — 그 쓰기마저 실패하면 종류만 로그에 남긴다."""
    try:
        return link()
    except Exception as e:  # 잇기가 깨져도 등록은 이미 끝났다
        log.warning("학습 데이터셋 잇기 실패: %s", type(e).__name__)  # 종류만 — 값 · 열 이름은 싣지 않는다
        if deps.mark_link_failed is not None:
            try:
                deps.mark_link_failed(version_id)
            except Exception as mark_error:
                log.warning("학습 데이터셋 잇기 실패 표시를 남기지 못함: %s", type(mark_error).__name__)
        return {"state": "link_failed"}


def register_model(
    deps: Deps, bundle: BundleInfo, *, actor_id: int, aasx_ref: AasxRef, name: str, task_type: str,
    python_version: str | None, inference_fields: InferenceFields | None = None, dataset_title: str | None = None,
    card: ModelCard = ModelCard(), dataset_sha256: str | None = None, dataset_detail_type: str | None = None,
    base_model: str | None = None,
) -> dict:
    """등록 한 번. AAS 문제는 올리기 전에 실패한다. 행을 쓴 뒤 DE 준비가 실패해도 행은 둔다.
    dataset_sha256(학습 데이터셋 파일 · 선택)이 있으면 저장소와 storage_object 에 올라와 있는지 먼저 보고(없으면 400 dataset_file_not_uploaded),
    데이터셋 판에 그 파일 자리를 적는다. dataset_detail_type 은 details._registry.dataset_screen 에 남는다.
    base_model(바탕 모델 이름 · __none__ · 선택)은 AAS 에 이름이 없을 때만 details._registry.base_model 에 남는다(0259).
    dataset_title(2단계 제목 · 선택)은 AAS 에 데이터셋 이름이 없을 때만 새 데이터셋의 이름이 된다(이미 있는 데이터셋 행은 그대로).
    제목은 늘 모델 판 details._registry.dataset_title 에도 남아 목록 · 상세가 이름 앞에 보인다(0296).
    행위자 · 묶음 검사는 저장소에 올리기 전에 한다 — 없는 사용자로 올려 저장소를 채우지 못하게(0117 ⑤)."""
    require_actor(deps, actor_id)
    _check_bundle_entries(bundle.path)
    dataset_file = check_dataset_file(deps, dataset_sha256) if dataset_sha256 else None  # 비싼 AASX 읽기 전에
    with tempfile.TemporaryDirectory(prefix="registry-aasx-") as tmpdir:
        aasx_path, hub_counts, hub_names = _fetch_aasx(deps, aasx_ref, tmpdir)
        aasx_digest, aasx_size = hash_file(aasx_path)
        aas = read_aas(deps, aasx_path)
        source = aasx_source_of(aasx_ref, hub_counts)
        columns = with_source_values(with_screen_values(aas.columns, python_version, inference_fields), source, aasx_digest, hub_counts,
                                     hub_names)
        columns = with_visibility(columns, card.visibility, actor_id, datetime.now(timezone.utc).isoformat(timespec="seconds"))
        columns = with_dataset_screen(columns, dataset_detail_type)
        columns = with_dataset_title(columns, dataset_title)
        columns = base_model_answer.with_answer(columns, base_model)
        summary = load_summary(dataset_store_of(deps), dataset_sha256) if dataset_sha256 else None

        # 화면값 → labeled(첨부가 준 타깃 · 클래스는 첨부가 이긴다) · AAS 에 데이터셋 이름이 없으면 2단계 제목
        ds_rows = dataset.with_screen_title(with_dataset_screen_values(aas.dataset, inference_fields), dataset_title)
        if dataset_sha256:
            columns = with_dataset_file(columns, keep_target_labels(summary, *_target_of(ds_rows)))
        decision = None  # 학습 데이터셋 잇기 판정(0245) — 데이터셋 파일이 있을 때만. 못 이으면 까닭을 행에 같이 쓴다
        if dataset_sha256:
            try:
                decision = training_dataset.decide(summary, training_dataset.reference_features(bundle.path),
                                                   training_dataset.target_of(ds_rows.labeled, ds_rows.metadata))
            except Exception as e:  # 판정이 깨져도 등록은 계속한다
                log.warning("학습 데이터셋 판정 실패: %s", type(e).__name__)
                decision = training_dataset.Decision(training_dataset.NOT_LINKED, "decide_failed")
            columns = with_training_dataset(columns, training_dataset.details_entry(decision))

        _put_if_missing(deps, bundle.path, bundle.sha256, "application/zip")
        _put_if_missing(deps, aasx_path, aasx_digest, AASX_CONTENT_TYPE)
        _store_annotation(deps, aasx_path, aas.dataset.labeled)
        ids = deps.register_rows(
            deps.db_url,
            actor_id=actor_id,
            bundle=ObjectRef(deps.bucket, f"sha256/{bundle.sha256}", bundle.sha256, bundle.size,
                             bundle.file_name, "application/zip"),
            aasx=ObjectRef(deps.bucket, f"sha256/{aasx_digest}", aasx_digest, aasx_size,
                           os.path.basename(aasx_path), AASX_CONTENT_TYPE),
            name=name,
            task_type=task_type,
            product_aas_identifier=aas.product,
            columns=columns,
            aas_identifier=aas.shell_id,
            aas_version_label=aas.version_label,
            aas_json=aas.environment,
            dataset=ds_rows,
            description=card.summary,
            tags=None if card.keywords is None else list(card.keywords),
            dataset_file=dataset_file,
            supersede_failed=True,  # 같은 AAS 의 업로드 검사 실패 판이면 대신한다(0262). 학습 등록 길은 이어하기라 쓰지 않는다
        )
    if aas.dataset_notes:
        log.info("데이터셋 알림: %s", ",".join(aas.dataset_notes))  # 낱말만
    linked = None
    if decision is not None:
        linked = (_link_training_dataset(deps, ids, dataset_file, summary, dataset_sha256, actor_id,
                                         aas.dataset.name if ids.dataset_reused else ds_rows.name)
                  if decision.state == training_dataset.LINKABLE else training_dataset.details_entry(decision))
    prepare, prepare_error = _prepare_summary(deps.prepare(ids.ai_model_version_id, actor_id))
    return {
        "ai_model_id": ids.ai_model_id,
        "ai_model_version_id": ids.ai_model_version_id,
        "aas_composition_id": ids.aas_composition_id,
        "aas_instance_id": ids.aas_instance_id,
        # 이 등록이 대신한 업로드 검사 실패 판 번호(0262) — 옛 판은 목록에서 숨는다. 대신하지 않았으면 None
        "superseded": ids.superseded_version_id,
        "prepare": prepare,
        "prepare_error": prepare_error,
        "skipped": aas.skipped,
        # 응답에 싣고 details._registry 에도 남긴다(0161 — 주소로 다시 연 결과가 읽는다): AASX 를 어디서 얻었나(mirror | mirror+hub | upload) · 저장한(우리 포장) AASX 의 sha256 · 바이트 수
        # hub_attachments: Hub 에 닿았을 때만 {packed, unmatched, unmatched_reasons: {낱말: 수}} — 이름 · 셸 id 는 싣지 않는다
        "aasx_source": source,
        "hub_attachments": hub_counts,
        # hub_attachment_names(0258): 담은 첨부의 파일 이름(경로 없이) — 등록 결과 화면이 보인다. Hub 에 닿지 않았으면 None
        "hub_attachment_names": hub_names,
        "aasx_sha256": aasx_digest,
        "aasx_size_bytes": aasx_size,
        "dataset": {
            "ai_dataset_id": ids.ai_dataset_id,
            "aid_version_id": ids.aid_version_id,
            # 새로 만든 데이터셋은 저장한 이름(2단계 제목일 수 있음) · 이미 있던 데이터셋은 그 행 이름을 바꾸지 않으므로 AAS 글 그대로(전과 같음)
            "name": aas.dataset.name if ids.dataset_reused else ds_rows.name,
            "version": ids.aid_version_label,  # DB 에 적힌 판 이름(AAS 글 그대로, 같은 이름이 이미 있을 때만 ` (2)` 가 붙는다)
            "reused": ids.dataset_reused,
            # 이번 등록의 2단계 제목(0296 · trim · 없으면 None) — 화면이 name 앞에 보이고 name 은 작은 글자로 곁에
            "title": (dataset_title or "").strip() or None,
            "notes": aas.dataset_notes,
        },
        # 학습 데이터셋 잇기(0245) — 데이터셋 파일이 없으면 None. linked{사슬 번호} | column_mismatch{missing, extra} | not_linked{reason} | link_failed
        "training_dataset": linked,
    }
