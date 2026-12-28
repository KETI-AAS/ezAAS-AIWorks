# GET /health · GET /model-registrations(/{id}) · POST /aasx-uploads · POST /dataset-uploads · POST /model-registrations · POST /model-registrations/{id}/prepare
# · POST /model-registrations/{id}/train-contract · POST /model-registrations/{id}/overrides · POST /model-registrations/{id}/dataset-card
# · GET /model-registrations/{id}/reference-input · GET /model-registrations/{id}/files/{model|dataset}(파일 내려받기)
# · POST /train-runs/{id}/registration · GET /hub-instances(/{key}/environment — Hub 동기화 표 읽기만)
# · GET /catalog/{models,datasets,pairs}(/{번호} — 목록 · 상세 화면용 읽기만) · GET /admin/pairs/{번호}/delete-plan · DELETE /admin/pairs/{번호}(관리자)
# · POST /inference-inputs — 추론 입력 파일(inputs/routes.py, 이 서비스가 직접 받아 저장) · GET /storage-objects · /storage/buckets(저장소 읽기 길)
# · POST /api/v1/aasx/convert — AASX → JSON 변환(routes/aasx.py). HTTP 만 안다.
# 본문(모델 묶음 zip)은 디스크로 흘려 해시를 센다. 오류는 RegistrationError 를 응답으로 바꾼다.
import hashlib
import json
import logging
import os
import re
import tempfile
from contextlib import asynccontextmanager
from urllib.parse import unquote

from fastapi import BackgroundTasks, FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, StreamingResponse

from . import catalog_view, db, db_admin_delete, db_catalog, db_contract, db_dataset_card, db_dataset_file, db_hub, db_overrides, db_read, db_storage, db_training_dataset, deploy_engine, hub_view, storage_browse
from .asset_description_store import generate_missing_descriptions
from .dataset_card import apply_dataset_card
from .dataset_file import DEFAULT_CONTENT_TYPE, inspect_dataset, upload_dataset
from .download import open_download
from .errors import RegistrationError
from .hub import make_hub
from .base_model import parse_header as parse_base_model
from .inference_fields import parse_header
from .logsetup import setup_logging
from .model_card import parse_card
from .overrides import apply_overrides
from .reference_input import BUNDLE_NOT_STORED, INPUT_FILE, MISSING, READY, UNREADABLE, read_for_version
from .register import AasxRef, BundleInfo, Deps, register_model, require_actor, upload_aasx
from .relay_token import RelayTokenMiddleware, log_state
from .request_id import RequestIdApp
from .inputs.routes import router as inputs_router
from .routes.hub_dataset import make_router as make_hub_dataset_router
from .routes.aasx import router as aasx_router
from .settings import Settings, check_hub_source, load_settings
from .store import ObjectStore, StoreUnavailable
from .train_contract import fill_missing, sync_one
from .train_register import register_from_train

log = logging.getLogger("registry-engine")
_state: dict = {}
_CTRL = r"[\x00-\x1f\x7f]"
_CTRL_PATH = r"[\x00-\x1f\x7f/\\]"
# 읽기 경로에서 엔진을 부르는 한 번의 시간 상한(판 상태 · 학습 계약). 게으른 맞추기의 한 번 읽기 상한 2초(fill_missing)를
# 한 부름이 넘지 않게 같은 값. 맞추기 명령(sync_train_contracts)은 화면을 기다리게 하지 않아 5초를 따로 쓴다.
_ENGINE_READ_TIMEOUT = 2.0


def get_settings() -> Settings:
    if "settings" not in _state:
        _state["settings"] = load_settings()
    return _state["settings"]


def get_deps() -> Deps:
    if "deps" not in _state:
        s = get_settings()
        _state["deps"] = Deps(
            store=ObjectStore(s),
            dataset_store=ObjectStore(s, bucket=s.dataset_bucket),
            hub=make_hub(s),
            register_rows=db.register_rows,
            prepare=lambda version_id, actor: deploy_engine.prepare(s.deploy_engine_url, version_id, actor),
            db_url=s.db_url,
            bucket=s.bucket,
            actor_exists=lambda actor: db.actor_exists(s.db_url, actor),
            nameplate_semantic_ids=s.nameplate_semantic_ids,
            dataset_semantic_ids=s.dataset_semantic_ids,
            list_registrations=lambda limit: db_read.list_registrations(s.db_url, limit),
            get_registration=lambda version_id: db_read.get_registration(s.db_url, version_id),
            registered_version_of=lambda version_id: db_read.registered_version_of(s.db_url, version_id),
            model_status=lambda version_id: deploy_engine.model_version_status(s.deploy_engine_url, version_id, _ENGINE_READ_TIMEOUT),
            read_train_contract=lambda version_id: deploy_engine.train_contract(s.deploy_engine_url, version_id, _ENGINE_READ_TIMEOUT),
            write_train_contract=lambda version_id, form: db_contract.write_train_contract(s.db_url, version_id, form),
            write_train_contract_audited=lambda version_id, form, actor: db_contract.write_train_contract(
                s.db_url, version_id, form, audit_actor=actor),
            clear_train_contract=lambda version_id: db_contract.clear_train_contract(s.db_url, version_id),
            bundle_ref=lambda version_id: db_read.bundle_ref(s.db_url, version_id),
            fetch_artifact=lambda job_id, kind, actor, dest: deploy_engine.fetch_artifact(
                s.deploy_engine_url, job_id, kind, actor, dest, s.max_bytes, s.deploy_engine_artifact_timeout_seconds),
            link_produced=lambda job_id, version_id, actor: deploy_engine.link_produced_version(s.deploy_engine_url, job_id, version_id, actor),
            inherit_training_dataset=lambda job_id, version_id: db_training_dataset.inherit_from_train_run(
                s.db_url, job_id, version_id),
            find_registration_by_aas=lambda shell_id, label, content_hash=None: db_read.find_by_aas(
                s.db_url, shell_id, label, content_hash),
            # 허브 읽기 둘만 거울 DSN(있으면). 다른 읽기 · 쓰기는 늘 s.db_url. 거울에 못 닿아도 db_url 로 돌아가지 않는다.
            list_hub_instances=lambda **kw: db_hub.list_instances(s.hub_mirror_dsn or s.db_url, **kw),
            hub_environment_columns=lambda key, include_deleted=False: db_hub.get_environment_columns(
                s.hub_mirror_dsn or s.db_url, key, include_deleted=include_deleted),
            catalog_models=lambda limit, q=None: db_catalog.list_models(s.db_url, limit, q),
            catalog_counts=lambda: db_catalog.count_rows(s.db_url),
            catalog_model=lambda version_id: db_catalog.get_model(s.db_url, version_id),
            catalog_superseded=lambda version_id: db_catalog.get_superseded_by(s.db_url, version_id),
            catalog_datasets=lambda limit, q=None: db_catalog.list_datasets(s.db_url, limit, q),
            catalog_dataset=lambda dataset_id: db_catalog.get_dataset(s.db_url, dataset_id),
            catalog_pairs=lambda limit: db_catalog.list_pairs(s.db_url, limit),
            catalog_pair=lambda pair_id: db_catalog.get_pair(s.db_url, pair_id),
            registration_owner=lambda version_id: db_overrides.registration_owner(s.db_url, version_id),
            write_overrides=lambda version_id, entries, actor: db_overrides.write_overrides(
                s.db_url, version_id, entries, actor),
            write_dataset_card=lambda version_id, entry, actor: db_dataset_card.write_dataset_card(
                s.db_url, version_id, entry, actor),
            download_target=lambda version_id, kind: db_dataset_file.read_download_target(s.db_url, version_id, kind),
            find_dataset_object=lambda bucket, key: db_dataset_file.find_dataset_object(s.db_url, bucket, key),
            write_dataset_object=lambda ref, object_type, actor: db_dataset_file.upsert_dataset_object(
                s.db_url, ref, object_type, actor),
            link_training_dataset=lambda **kw: db_training_dataset.link_ready_dataset(s.db_url, **kw),
            mark_link_failed=lambda version_id: db_training_dataset.mark_link_failed(s.db_url, version_id),
            delete_plan=lambda version_id, actor: db_admin_delete.delete_plan(s.db_url, version_id, actor),
            delete_pair=lambda version_id, fingerprint, actor: db_admin_delete.delete_pair(
                s.db_url, version_id, fingerprint, actor, s.restore_dir),
            storage_objects=lambda buckets, **kw: db_storage.list_objects(s.db_url, buckets, **kw),
            storage_object=lambda buckets, **kw: db_storage.get_object(s.db_url, buckets, **kw),
            storage_buckets=lambda buckets: db_storage.bucket_summary(s.db_url, buckets),
            storage_bucket_objects=lambda bucket, prefix, limit: db_storage.bucket_objects(s.db_url, bucket, prefix, limit),
        )
    return _state["deps"]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    s = get_settings()  # 필수 값이 없으면 변수 이름과 함께 여기서 멈춘다.
    log_state(log)  # 화면 서버 확인(0279) 켜짐 · 꺼짐 한 줄
    source = check_hub_source(s)  # hub 인데 Hub 접속 설정이 비면 이름만 대고 멈춘다(거울로 조용히 돌아가지 않는다)
    log.info("허브 인스턴스 AASX 출처: %s", "hub(서버2 포장 + 첨부만 Hub)" if source == "hub" else "mirror(서버2 사본으로 만듦)")
    yield


setup_logging("registry-engine")  # uvicorn 은 앱을 import 하기 전에 자기 설정을 걸므로 이 설정이 나중이다
app = RequestIdApp(title="registry-engine", lifespan=lifespan)
app.add_middleware(RelayTokenMiddleware)  # 0279: 화면 서버 말고 닿은 요청은 몸통을 읽기 전에 401(열린 길은 /health 뿐)
# 추론 입력 파일 받기 — 따로 있던 input-files 서비스를 넘겨받지 않고 이 서비스가 직접 저장한다(RegistryEngine 하나가 AI Works 테이블과 이어짐).
app.include_router(inputs_router)
# AASX → JSON 변환(파일 올리기) — 모델 등록 경로와 따로 /api/v1 아래에 둔다.
app.include_router(aasx_router, prefix="/api/v1")


@app.exception_handler(RegistrationError)
async def registration_error_handler(_request: Request, e: RegistrationError) -> JSONResponse:
    headers = {"Retry-After": "5"} if e.retryable else {}
    error = {"code": e.code, "message": e.message, "retryable": e.retryable}
    if e.reason:
        error["reason"] = e.reason
    return JSONResponse({"error": error}, status_code=e.status, headers=headers)


@app.get("/health")
def health():
    return {"status": "ok", "service": "registry-engine"}


def _bad_request(message: str) -> RegistrationError:
    return RegistrationError(400, "registration.bad_request", message)


def _actor(request: Request) -> int:
    raw = request.headers.get("x-actor-user-id", "")
    if not raw.isdigit() or int(raw) <= 0:
        raise RegistrationError(400, "registration.bad_actor", "사용자 정보가 올바르지 않다")
    return int(raw)


def _text(request: Request, header: str, *, required: bool, default: str = "", pattern: str = _CTRL) -> str:
    value = re.sub(pattern, "", unquote(request.headers.get(header) or "")).strip()[:255]
    if not value and required:
        raise _bad_request(f"{header} 머리글이 필요하다")
    return value or default


_CONTENT_TYPE_OK = re.compile(r"[A-Za-z0-9][\w.+-]*/[A-Za-z0-9][\w.+-]*(\s*;[ -~]*)?", re.ASCII)


def _content_type(request: Request) -> str:
    """Content-Type 머리글이 정상 꼴(type/subtype · 제어 글자 없음 · 255자 안)이면 그대로, 아니면 application/octet-stream."""
    value = (request.headers.get("content-type") or "").strip()
    return value if len(value) <= 255 and _CONTENT_TYPE_OK.fullmatch(value) else DEFAULT_CONTENT_TYPE


def _aasx_ref(request: Request) -> AasxRef:
    """AASX 출처는 정확히 하나: 허브 인스턴스 키(설정 AAS_HUB_AASX_SOURCE 에 따라 서버2 거울 포장 또는 Hub 받기) 또는 올리기 경로가 준 sha256."""
    hub_key = (request.headers.get("x-hub-instance-key") or "").strip()
    sha = (request.headers.get("x-aasx-sha256") or "").strip()
    if bool(hub_key) == bool(sha):
        raise _bad_request("X-Hub-Instance-Key 와 X-Aasx-Sha256 중 정확히 하나가 필요하다")
    if not sha:
        if not re.fullmatch(r"[1-9][0-9]{0,17}", hub_key):
            raise _bad_request("X-Hub-Instance-Key 는 양의 정수여야 한다")
        return AasxRef(get_settings().hub_aasx_source, hub_key)
    if not re.fullmatch(r"[0-9a-f]{64}", sha):
        raise _bad_request("X-Aasx-Sha256 은 소문자 hex 64자여야 한다")
    return AasxRef("upload", sha)


def _dataset_sha(request: Request) -> str | None:
    sha = (request.headers.get("x-dataset-sha256") or "").strip()
    if sha and not re.fullmatch(r"[0-9a-f]{64}", sha):
        raise _bad_request("X-Dataset-Sha256 은 소문자 hex 64자여야 한다")
    return sha or None


def _read_headers(request: Request) -> dict:
    actor = _actor(request)
    aasx_ref = _aasx_ref(request)
    python_version = (request.headers.get("x-python-version") or "").strip() or None
    if python_version is not None and not re.fullmatch(r"3\.[0-9]+", python_version):
        raise _bad_request("X-Python-Version 은 3.<숫자> 꼴이어야 한다")
    return {
        "actor_id": actor,
        "aasx_ref": aasx_ref,
        "name": _text(request, "x-model-name", required=True),
        "task_type": _text(request, "x-task-type", required=True),
        "python_version": python_version,
        "inference_fields": parse_header(request.headers.get("x-inference-fields")),  # 없으면 None(옛 호출)
        # 등록 2단계 데이터셋 제목(선택 · X-Model-Name 과 같이 UTF-8 퍼센트 인코딩) — AAS 에 이름이 없을 때만 쓴다. 없으면 None(옛 호출)
        "dataset_title": _text(request, "x-dataset-title", required=False) or None,
        "card": parse_card(request.headers),  # 모델 개요 · 키워드 · 공개 범위 — 머리글이 없으면 저장하지 않는다
        "file_name": _text(request, "x-file-name", required=False, default="model.zip", pattern=_CTRL_PATH),
        # 학습 데이터셋 파일(0221): 올리기(/dataset-uploads)가 돌려준 지문 · 세부 유형(UTF-8 퍼센트 인코딩 · X-Dataset-Task 는 더 읽지 않는다 — 적용 과제는 화면 A4 답). 없으면 None(옛 호출)
        "dataset_sha256": _dataset_sha(request),
        "dataset_detail_type": _text(request, "x-dataset-detail-type", required=False) or None,
        # 바탕 모델 이름 또는 __none__(0259 · UTF-8 퍼센트 인코딩). AAS 에 이름이 있으면 등록이 버린다. 없으면 None
        "base_model": parse_base_model(request.headers.get("x-base-model")),
    }


async def _stream_to_file(
    request: Request, fd: int, max_bytes: int, what: str = "모델 묶음"
) -> tuple[str, int]:
    h, total = hashlib.sha256(), 0
    with os.fdopen(fd, "wb") as f:
        async for chunk in request.stream():
            total += len(chunk)
            if total > max_bytes:
                raise RegistrationError(413, "registration.too_large", f"{what}이 너무 크다")
            h.update(chunk)
            f.write(chunk)
    if total == 0:
        raise RegistrationError(400, "registration.empty", "빈 파일이다")
    return h.hexdigest(), total




# 화면에서는 지웠다. 사람 스택 시드(deployengine 0021 poc_seed.py · extra_pin_run.py)와 DeployEngine 통합 시험(test_deploy_engine_prepare · test_deploy_engine_train_contract)이 쓰므로 남긴다.
@app.post("/aasx-uploads")
async def post_aasx_uploads(request: Request):
    """본문 = AASX 그대로. 등록과 같은 검사를 통과하면 저장소에만 올린다(행 없음)."""
    actor = _actor(request)
    file_name = _text(request, "x-file-name", required=False, default="aas.aasx", pattern=_CTRL_PATH)
    max_bytes = get_settings().aasx_max_bytes
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > max_bytes:
        raise RegistrationError(413, "registration.too_large", "AASX 파일이 너무 크다")
    deps = get_deps()
    await run_in_threadpool(require_actor, deps, actor)  # 행위자 → 본문 → 검사 → 저장소
    fd, tmp = tempfile.mkstemp(prefix="aasx-upload-")
    try:
        digest, size = await _stream_to_file(request, fd, max_bytes, "AASX 파일")
        body = await run_in_threadpool(upload_aasx, deps, tmp, digest, size, file_name, environment_limit=max_bytes)
        return JSONResponse(body, status_code=201)
    finally:
        try:
            os.unlink(tmp)
        except OSError:
            pass


@app.post("/dataset-uploads")
async def post_dataset_uploads(request: Request):
    """본문 = 학습 데이터셋 파일 그대로(꼴은 가리지 않는다). 저장소에 없을 때만 올리고 storage_object 한 행을 남긴다. 등록은 따로(X-Dataset-Sha256).
    X-Dataset-Inspect-Only: 1 이면 파일 안의 요약만 돌려준다(200) — 저장소 · 행 0, 받은 임시 파일은 지운다."""
    actor = _actor(request)
    inspect = request.headers.get("x-dataset-inspect-only") == "1"
    file_name = _text(request, "x-file-name", required=False, default="dataset.bin", pattern=_CTRL_PATH)
    max_bytes = get_settings().dataset_max_bytes
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > max_bytes:
        raise RegistrationError(413, "registration.too_large", "데이터셋 파일이 너무 크다")
    deps = get_deps()
    await run_in_threadpool(require_actor, deps, actor)  # 행위자 → 본문 → 저장소 → 행(없는 사용자로 저장소를 채우지 못하게)
    fd, tmp = tempfile.mkstemp(prefix="dataset-upload-")
    try:
        digest, size = await _stream_to_file(request, fd, max_bytes, "데이터셋 파일")
        if inspect:
            return JSONResponse(await run_in_threadpool(inspect_dataset, tmp, digest, size, file_name))
        body = await run_in_threadpool(upload_dataset, deps, tmp, digest, size, file_name, _content_type(request), actor)
        return JSONResponse(body, status_code=201)
    finally:
        try:
            os.unlink(tmp)
        except OSError:
            pass


@app.post("/model-registrations")
async def post_model_registrations(request: Request, background_tasks: BackgroundTasks):
    settings = get_settings()
    max_bytes = settings.max_bytes
    fields = _read_headers(request)
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > max_bytes:
        raise RegistrationError(413, "registration.too_large", "모델 묶음이 너무 크다")
    deps = get_deps()
    fd, tmp = tempfile.mkstemp(prefix="model-registry-")
    try:
        digest, size = await _stream_to_file(request, fd, max_bytes)
        bundle = BundleInfo(tmp, digest, size, fields.pop("file_name"))
        # boto3 · psycopg · httpx 는 막는 호출이다. 이벤트 루프 밖에서 돌린다.
        body = await run_in_threadpool(register_model, deps, bundle, **fields)
        background_tasks.add_task(
            generate_missing_descriptions, settings.db_url, body["aas_composition_id"],
            body["ai_model_version_id"], settings.aasx_max_bytes,
        )
        return JSONResponse(body, status_code=201, background=background_tasks)
    finally:
        try:
            os.unlink(tmp)
        except OSError:
            pass


@app.post("/train-runs/{job_id}/registration")
async def post_train_registration(job_id: str, request: Request, background_tasks: BackgroundTasks):
    """학습 번호로 등록 한 번(본문 없음). 엔진에서 묶음 · AASX 를 받아 판 · 짝을 쓰고 엔진에 잇고 준비를 부른다."""
    fields = {"actor_id": _actor(request), "name": _text(request, "x-model-name", required=True),
              "task_type": _text(request, "x-task-type", required=True)}
    if not job_id.isdigit() or int(job_id) <= 0:
        raise _bad_request("학습 번호는 양의 정수여야 한다")
    body = await run_in_threadpool(register_from_train, get_deps(), int(job_id), **fields)
    if body["state"] == "created":
        settings = get_settings()
        background_tasks.add_task(
            generate_missing_descriptions, settings.db_url, body["aas_composition_id"],
            body["ai_model_version_id"], settings.aasx_max_bytes,
        )
    return JSONResponse(body, status_code=201 if body["state"] == "created" else 200, background=background_tasks)


def _syncer(deps: Deps, actor: int | None = None):
    """actor 가 있으면 사람이 맞추기를 누른 길 — 쓸 때 감사 한 행을 같은 트랜잭션에 남기는 쓰기를 쓴다."""
    write = deps.write_train_contract
    if actor is not None and deps.write_train_contract_audited is not None:
        write = lambda vid, form: deps.write_train_contract_audited(vid, form, actor)  # noqa: E731
    return lambda vid: sync_one(vid, model_status=deps.model_status, read_contract=deps.read_train_contract, write=write)


async def _with_contracts(deps: Deps, rows: list[dict]) -> list[dict]:
    """읽은 행에 train_contract 를 단다. 맞추기가 어긋나도 행은 그대로 준다."""
    if deps.model_status is None:  # 엮지 않은 Deps(시험) — 맞추지 않되 안쪽 칸은 내보내지 않는다
        return [{k: v for k, v in row.items() if k != "has_train_contract"} for row in rows]
    return await run_in_threadpool(fill_missing, rows, _syncer(deps))


def _clear_contract(deps: Deps, version_id: int) -> None:
    """다시 준비가 받아들여지면 옛 계약을 지운다. 지우기가 실패해도 준비 응답은 그대로 간다."""
    if deps.clear_train_contract is None:
        return
    try:
        deps.clear_train_contract(version_id)
    except Exception as e:
        log.warning("학습 계약 지우기 실패: version=%s %s", version_id, type(e).__name__)


@app.post("/model-registrations/{version_id}/prepare")
async def post_prepare(version_id: str, request: Request):
    actor = _actor(request)
    if not version_id.isdigit() or int(version_id) <= 0:  # FastAPI 기본 422 대신 우리 오류 꼴로
        raise _bad_request("모델 판 번호는 양의 정수여야 한다")
    deps = get_deps()
    res = await run_in_threadpool(deps.prepare, int(version_id), actor)
    if res.ok:
        await run_in_threadpool(_clear_contract, deps, int(version_id))
        return JSONResponse(res.body, status_code=202)
    if res.status is None:
        raise RegistrationError(503, "registration.deploy_engine_unreachable", "DeployEngine 에 연결하지 못했습니다", retryable=True)
    fallback = {"error": {"code": "registration.deploy_engine_rejected", "message": "DeployEngine 이 받지 않았다", "retryable": False}}
    return JSONResponse(res.body or fallback, status_code=res.status)


@app.get("/model-registrations")
async def get_model_registrations(request: Request, limit: str = "50"):
    _actor(request)
    if not limit.isdigit() or not 1 <= int(limit) <= 200:
        raise _bad_request("limit 은 1 이상 200 이하 정수여야 한다")
    deps = get_deps()
    items = await run_in_threadpool(deps.list_registrations, int(limit))
    return {"items": await _with_contracts(deps, items)}


@app.get("/model-registrations/{version_id}")
async def get_model_registration(version_id: str, request: Request):
    _actor(request)
    if not version_id.isdigit() or int(version_id) <= 0:
        raise _bad_request("모델 판 번호는 양의 정수여야 한다")
    deps = get_deps()
    vid = int(version_id)
    row, first = await _registration_or_later(deps, vid)
    out = (await _with_contracts(deps, [row]))[0]
    return db_read.as_later_version(out, vid) if first is not None else out


async def _registration_or_later(deps: Deps, vid: int) -> tuple[dict, int | None]:
    """판의 등록 행과, 학습으로 생긴 뒤 판이면 그 모델의 첫 판 번호. 등록 행이 없으면 404.
    뒤 판은 그 모델의 첫 판 등록 행을 읽는다(읽기만 — 맞추기 · 고치기는 등록한 판 몫)."""
    row = await run_in_threadpool(deps.get_registration, vid)
    first = None
    if row is None and deps.registered_version_of is not None:
        first = await run_in_threadpool(deps.registered_version_of, vid)
        row = await run_in_threadpool(deps.get_registration, first) if first is not None else None
    if row is None:
        raise RegistrationError(404, "registration.not_found", "등록된 모델 판이 없다")
    return row, first


@app.get("/model-registrations/{version_id}/files/{kind}")
async def get_registration_file(version_id: str, kind: str, request: Request):
    """그 판의 모델 zip(model) 또는 묶인 데이터셋 파일(dataset)을 저장소에서 흘려 보낸다. 공개 범위 규칙은 download.py 한 곳."""
    actor = _actor(request)
    if not version_id.isdigit() or int(version_id) <= 0:
        raise _bad_request("모델 판 번호는 양의 정수여야 한다")
    out = await run_in_threadpool(open_download, get_deps(), int(version_id), kind, actor)
    return StreamingResponse(out.chunks, media_type=out.content_type, headers=out.headers)


@app.post("/model-registrations/{version_id}/train-contract")
async def post_train_contract(version_id: str, request: Request):
    """엔진의 학습 계약을 그 판의 데이터셋 판 메타에 맞춘다. 결과는 status · notice 로 준다."""
    actor = _actor(request)
    if not version_id.isdigit() or int(version_id) <= 0:
        raise _bad_request("모델 판 번호는 양의 정수여야 한다")
    deps = get_deps()
    vid = int(version_id)
    if await run_in_threadpool(deps.get_registration, vid) is None:
        raise RegistrationError(404, "registration.not_found", "등록된 모델 판이 없다")
    out = await run_in_threadpool(_syncer(deps, actor), vid)
    return {"ai_model_version_id": vid, "status": out.status, "notice": out.notice}


_OVERRIDES_MAX_BYTES = 65536


@app.post("/model-registrations/{version_id}/overrides")
async def post_overrides(version_id: str, request: Request):
    """엔진이 어긋남을 찾은 칸만 사람이 고쳐 적는다. 본문 {"fields": {칸: 값}}. 쓴 칸 이름을 돌려준다. 다시 준비는 따로(…/prepare)."""
    actor = _actor(request)
    if not version_id.isdigit() or int(version_id) <= 0:
        raise _bad_request("모델 판 번호는 양의 정수여야 한다")
    raw = await request.body()
    if len(raw) > _OVERRIDES_MAX_BYTES:
        raise RegistrationError(413, "registration.too_large", "고칠 값이 너무 크다")
    try:
        body = json.loads(raw)
    except ValueError:
        raise _bad_request("본문은 JSON 이어야 한다") from None
    deps = get_deps()
    return await run_in_threadpool(
        apply_overrides, int(version_id), actor, body, get_registration=deps.get_registration,
        registration_owner=deps.registration_owner, model_status=deps.model_status, write=deps.write_overrides)


_DATASET_CARD_MAX_BYTES = 16384


@app.post("/model-registrations/{version_id}/dataset-card")
async def post_dataset_card(version_id: str, request: Request):
    """등록 뒤 데이터셋에 적은 개요 · 키워드 · 공개 범위 · 데이터 카테고리를 남긴다. 본문 {summary?, keywords?, visibility?, data_category?}. 등록한 사람만."""
    actor = _actor(request)
    if not version_id.isdigit() or int(version_id) <= 0:
        raise _bad_request("모델 판 번호는 양의 정수여야 한다")
    raw = await request.body()
    if len(raw) > _DATASET_CARD_MAX_BYTES:
        raise RegistrationError(413, "registration.too_large", "데이터셋 글이 너무 크다")
    try:
        body = json.loads(raw)
    except ValueError:
        raise _bad_request("본문은 JSON 이어야 한다") from None
    deps = get_deps()
    return await run_in_threadpool(apply_dataset_card, int(version_id), actor, body,
                                   registration_owner=deps.registration_owner, write=deps.write_dataset_card)


@app.get("/model-registrations/{version_id}/reference-input")
async def get_reference_input(version_id: str, request: Request):
    """올린 묶음 안의 reference/input.json 을 범위 읽기로 읽어 엔진과 같은 규칙으로 거른다(줄 값은 로그에 남기지 않는다)."""
    _actor(request)
    if not version_id.isdigit() or int(version_id) <= 0:
        raise _bad_request("모델 판 번호는 양의 정수여야 한다")
    deps = get_deps()
    vid = int(version_id)
    _, first = await _registration_or_later(deps, vid)
    # 학습으로 생긴 뒤 판은 제 묶음의 기준 입력을 먼저 읽고, 묶음에 없을 때만(없음 · 묶음 행 없음) 그 모델 첫 판의 것을 준다(0269 R10).
    read_from = vid
    try:
        out = await run_in_threadpool(
            read_for_version, vid, bundle_ref=deps.bundle_ref, open_object=deps.store.open_ranged, bucket=deps.bucket
        )
        if first is not None and (out.state == MISSING or out.reason == BUNDLE_NOT_STORED):
            read_from = first
            out = await run_in_threadpool(
                read_for_version, first, bundle_ref=deps.bundle_ref, open_object=deps.store.open_ranged, bucket=deps.bucket
            )
    except StoreUnavailable as e:
        log.error("기준 입력 읽기 중 저장소 오류: %s", str(e))
        raise RegistrationError(503, "registration.store_unavailable", "객체 저장소에 연결하지 못했습니다", retryable=True) from None
    body: dict = {"ai_model_version_id": vid, "state": out.state, "file": INPUT_FILE}
    if read_from != vid:
        body["read_from_version_id"] = read_from  # 뒤 판 묶음에 기준 입력이 없어 첫 판의 것을 줬다
    if out.state == READY:
        body["rows"] = out.rows
        if out.expected is not None:  # 기준 답(선택) — 화면의 「등록 때 기준 답과 같음」(0255)
            body["expected"] = out.expected
    elif out.state == UNREADABLE:
        body["reason"] = out.reason
    return body


_HUB_LIMIT_MAX = 100


def _hub_page(limit: str, offset: str) -> tuple[int, int]:
    if not limit.isdigit() or not 1 <= int(limit) <= _HUB_LIMIT_MAX:
        raise _bad_request(f"limit 은 1 이상 {_HUB_LIMIT_MAX} 이하 정수여야 한다")
    if not offset.isdigit() or int(offset) > 10_000_000:
        raise _bad_request("offset 은 0 이상 정수여야 한다")
    return int(limit), int(offset)


@app.get("/hub-instances")
async def get_hub_instances(request: Request, q: str = "", include_deleted: str = "false", limit: str = "20", offset: str = "0"):
    """Hub 동기화 표의 인스턴스 목록(읽기만). 기본은 목록 조건(지워지지 않음 · 검증 success · AID 와 AIMN 서브모델 있음)만 보이고, include_deleted=true 면 조건 없이 다 보인다."""
    _actor(request)
    n, skip = _hub_page(limit, offset)
    if include_deleted not in ("true", "false"):
        raise _bad_request("include_deleted 는 true 또는 false 여야 한다")
    text = re.sub(_CTRL, "", q).strip()[:100]
    deps = get_deps()
    raw = await run_in_threadpool(deps.list_hub_instances, q=text, include_deleted=include_deleted == "true", limit=n, offset=skip)
    return hub_view.list_body(raw, n, skip, deps.nameplate_semantic_ids)


@app.get("/hub-instances/{instance_key}/environment")
async def get_hub_instance_environment(instance_key: str, request: Request, include_deleted: str = "false"):
    """인스턴스 하나의 세 JSON 을 environment 로 묶어 준다. 크기가 AASX 올리기 상한을 넘으면 싣지 않는다(까닭을 줌).
    목록 조건 밖이면 404 hub_instance_not_in_list(include_deleted=true 면 조건 없이 연다), 표에 없으면 404 hub_instance_not_found."""
    _actor(request)
    if not instance_key.isdigit() or not 0 < int(instance_key) < 2**63:
        raise _bad_request("인스턴스 키는 양의 정수여야 한다")
    if include_deleted not in ("true", "false"):
        raise _bad_request("include_deleted 는 true 또는 false 여야 한다")
    deps = get_deps()
    cols = await run_in_threadpool(deps.hub_environment_columns, int(instance_key), include_deleted=include_deleted == "true")
    if cols is None:
        raise RegistrationError(404, "registration.hub_instance_not_found", "허브 인스턴스가 없다")
    s = get_settings()
    # aasx_source(0258): 등록이 Hub 에서 첨부를 받아 담는 설정(hub)인지 · 서버2 사본만 쓰는지(mirror) — 1단계 안내 글이 고른다
    return {**hub_view.environment_body(int(instance_key), cols, s.aasx_max_bytes), "aasx_source": s.hub_aasx_source}


# 고른 Instance 의 AASX 에 든 데이터 표(0360)
app.include_router(make_hub_dataset_router(lambda: get_deps(), _actor, lambda: get_settings().hub_aasx_source))


_CATALOG_LIMIT_MAX = 200
_CATALOG_QUERY_MAX = 100


def _catalog_id(value: str, what: str) -> int:
    if not value.isdigit() or not 0 < int(value) < 2**63:
        raise _bad_request(f"{what} 번호는 양의 정수여야 한다")
    return int(value)


def _catalog_limit(limit: str) -> int:
    if not limit.isdigit() or not 1 <= int(limit) <= _CATALOG_LIMIT_MAX:
        raise _bad_request(f"limit 은 1 이상 {_CATALOG_LIMIT_MAX} 이하 정수여야 한다")
    return int(limit)


def _catalog_query(q: str) -> str | None:
    """찾는 글. 앞뒤 빈칸을 떼고 비면 거르지 않는다. 너무 길거나 제어 글자가 있으면 400."""
    text = q.strip()
    if len(text) > _CATALOG_QUERY_MAX or any(ord(ch) < 32 for ch in text):
        raise _bad_request(f"q 는 제어 글자 없이 {_CATALOG_QUERY_MAX}자까지다")
    return text or None


@app.get("/catalog/counts")
async def get_catalog_counts(request: Request):
    """모델 · 데이터셋 · 짝의 실제 줄 수. 읽기만."""
    _actor(request)
    row = await run_in_threadpool(get_deps().catalog_counts)
    return {key: row[key] for key in ("models", "datasets", "pairs")}


@app.get("/catalog/models")
async def get_catalog_models(request: Request, limit: str = "100", q: str = ""):
    """모델 목록(모델마다 마지막 판 · 성능 · 가장 새 짝). q 는 이름 · 태그 찾기. 읽기만."""
    _actor(request)
    rows = await run_in_threadpool(get_deps().catalog_models, _catalog_limit(limit), _catalog_query(q))
    return catalog_view.models_body(rows)


@app.get("/catalog/models/{version_id}")
async def get_catalog_model(version_id: str, request: Request):
    """판 번호 하나가 속한 모델의 상세(판 목록 · 짝 · AAS environment). 읽기만."""
    _actor(request)
    raw = await run_in_threadpool(get_deps().catalog_model, _catalog_id(version_id, "모델 판"))
    if raw is None:
        raise RegistrationError(404, "registration.not_found", "모델이 없다")
    return catalog_view.model_body(raw, get_settings().aasx_max_bytes)


@app.get("/catalog/models/{version_id}/superseded")
async def get_catalog_model_superseded(version_id: str, request: Request):
    """대신된 판 번호 → 지금 살아 있는 새 판 번호(0289). 안내할 것이 없으면(살아 있는 판 · 관리자가 지운 판 · 없는 번호) 404. 읽기만."""
    _actor(request)
    new_id = await run_in_threadpool(get_deps().catalog_superseded, _catalog_id(version_id, "모델 판"))
    if new_id is None:
        raise RegistrationError(404, "registration.not_found", "대신된 판이 아니다")
    return {"superseded_by": new_id}


@app.get("/catalog/datasets")
async def get_catalog_datasets(request: Request, limit: str = "100", q: str = ""):
    _actor(request)
    rows = await run_in_threadpool(get_deps().catalog_datasets, _catalog_limit(limit), _catalog_query(q))
    return catalog_view.datasets_body(rows)


@app.get("/catalog/datasets/{dataset_id}")
async def get_catalog_dataset(dataset_id: str, request: Request):
    _actor(request)
    raw = await run_in_threadpool(get_deps().catalog_dataset, _catalog_id(dataset_id, "데이터셋"))
    if raw is None:
        raise RegistrationError(404, "registration.not_found", "데이터셋이 없다")
    return catalog_view.dataset_body(raw, get_settings().aasx_max_bytes)


@app.get("/catalog/pairs")
async def get_catalog_pairs(request: Request, limit: str = "100"):
    _actor(request)
    return catalog_view.pairs_body(await run_in_threadpool(get_deps().catalog_pairs, _catalog_limit(limit)))


@app.get("/catalog/pairs/{pair_id}")
async def get_catalog_pair(pair_id: str, request: Request):
    _actor(request)
    raw = await run_in_threadpool(get_deps().catalog_pair, _catalog_id(pair_id, "짝"))
    if raw is None:
        raise RegistrationError(404, "registration.not_found", "짝이 없다")
    return catalog_view.pair_body(raw, get_settings().aasx_max_bytes)


@app.get("/admin/pairs/{version_id}/delete-plan")
async def get_delete_plan(version_id: str, request: Request):
    """관리자만. 그 모델 버전을 지우면 없어지는 표별 행 수 · 막는 까닭 · 계획 지문. 읽기만."""
    actor = _actor(request)
    return await run_in_threadpool(get_deps().delete_plan, _catalog_id(version_id, "모델 버전"), actor)


@app.delete("/admin/pairs/{version_id}")
async def delete_admin_pair(version_id: str, request: Request, fingerprint: str = ""):
    """관리자만. 미리보기의 지문을 받아야 지운다 — 그 사이 바뀌었으면 409. 되살림 파일을 먼저 쓴다."""
    actor = _actor(request)
    vid = _catalog_id(version_id, "모델 버전")
    if not re.fullmatch(r"[0-9a-f]{64}", fingerprint):
        raise _bad_request("fingerprint 는 미리보기가 준 지문이어야 한다")
    return await run_in_threadpool(get_deps().delete_pair, vid, fingerprint, actor)
# 저장소 둘러보기(0270 · v1 화면 R13 · R14) — 읽기만. 모양 · 공개 범위는 storage_browse.py, SQL 은 db_storage.py.
@app.get("/storage-objects")
async def get_storage_objects(request: Request, bucket: str = "", ref_table: str = "", ref_id: str = "", limit: str = ""):
    """우리 버킷의 저장 객체 행(새 것 먼저 · 쓰는 판 줄). ref_table · ref_id 로 한 판의 파일만. 볼 수 없는 줄은 뺀다."""
    actor = _actor(request)
    deps = get_deps()
    found = await run_in_threadpool(deps.storage_objects, storage_browse.buckets_of(deps), bucket=storage_browse.bucket_of(deps, bucket),
                                    ref=storage_browse.ref_of(ref_table, ref_id), limit=storage_browse.limit_of(limit))
    return await run_in_threadpool(storage_browse.list_body, deps, found, actor)


def _object_id(raw: str) -> int:
    if not re.fullmatch(r"[1-9][0-9]{0,17}", raw):
        raise _bad_request("저장 객체 번호는 양의 정수여야 한다")
    return int(raw)


@app.get("/storage-objects/{object_id}")
async def get_storage_object(object_id: str, request: Request):
    actor = _actor(request)
    deps = get_deps()
    found = await run_in_threadpool(deps.storage_object, storage_browse.buckets_of(deps), object_id=_object_id(object_id))
    found = await run_in_threadpool(storage_browse.visible_one, deps, found, actor)
    return storage_browse.object_item(found["object"], found["refs"])


@app.get("/storage-objects/{object_id}/content")
async def get_storage_object_content(object_id: str, request: Request):
    """객체 내용. 공개 범위는 download.check_visibility 한 곳(storage_browse.Visibility 가 부른다 — 목록 · 한 객체와 같은 규칙)."""
    actor = _actor(request)
    deps = get_deps()
    found = await run_in_threadpool(deps.storage_object, storage_browse.buckets_of(deps), object_id=_object_id(object_id))
    out = await run_in_threadpool(storage_browse.open_object, deps, found, actor)
    return StreamingResponse(out.chunks, media_type=out.content_type, headers=out.headers)


@app.get("/storage/buckets")
async def get_storage_buckets(request: Request):
    _actor(request)
    deps = get_deps()
    return storage_browse.buckets_body(await run_in_threadpool(deps.storage_buckets, storage_browse.buckets_of(deps)))


@app.get("/storage/buckets/{bucket}/objects")
async def get_storage_bucket_objects(bucket: str, request: Request, prefix: str = "", limit: str = ""):
    actor = _actor(request)
    deps = get_deps()
    name = storage_browse.bucket_of(deps, bucket)
    if len(prefix) > 1024 or any(ord(ch) < 32 for ch in prefix):
        raise _bad_request("prefix 는 제어 글자 없이 1024자까지다")
    n = storage_browse.limit_of(limit, storage_browse.MAX_LIMIT)
    found = await run_in_threadpool(deps.storage_bucket_objects, name, prefix, n)
    return await run_in_threadpool(storage_browse.bucket_listing, deps, name, prefix, found, n, actor)


@app.get("/storage/buckets/{bucket}/object")
async def get_storage_bucket_object(bucket: str, request: Request, key: str = ""):
    """버킷 · 열쇠로 받기. 열쇠는 DB 행이 있을 때만(행이 없는 객체는 받지 않는다) — 공개 범위는 번호로 받을 때와 같다."""
    actor = _actor(request)
    deps = get_deps()
    name = storage_browse.bucket_of(deps, bucket)
    if not key or len(key) > 1024 or any(ord(ch) < 32 for ch in key):
        raise _bad_request("key 는 제어 글자 없이 1~1024자여야 한다")
    found = await run_in_threadpool(deps.storage_object, storage_browse.buckets_of(deps), location=(name, key))
    out = await run_in_threadpool(storage_browse.open_object, deps, found, actor)
    return StreamingResponse(out.chunks, media_type=out.content_type, headers=out.headers)
