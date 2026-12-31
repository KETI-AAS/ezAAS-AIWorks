# 「학습 번호로 등록」 순서. 어댑터는 Deps 로 받는다(시험은 가짜를 넣는다). FastAPI 를 모른다.
# 순서: 행위자 확인 → 엔진에서 AASX 받기 → 판정이 passed · not_set 이 아니면 거절(쓰기 전, 허용 목록) → 이미 이어졌으면 그 판 번호로 끝(쓰기 0)
#       → 묶음 받기 → 받은 해시 = 엔진 해시 → AASX 읽기 → 저장소 → 행(같은 AAS 의 같은 판이 있고 묶음 해시가 같으면 그 판으로 이어하기)
#       → 그 학습의 데이터셋 이어받기(0278 · 실패해도 계속) → 엔진 잇기 → 준비(잇기가 거절되면 준비를 부르지 않는다). 파일은 모두 임시 폴더에 두고 끝나면 지운다.
import os
import tempfile

from .db import ObjectRef
from .deploy_engine import ArtifactResult, EngineFailure
from .errors import RegistrationError
from .register import (AASX_CONTENT_TYPE, AasRead, Deps, _link_or_mark_failed, _prepare_summary, _put_if_missing,
                       read_aas, require_actor)

BELOW_THRESHOLD = "below_threshold"
VERDICT_UNKNOWN = "verdict_unknown"
REGISTRABLE_VERDICTS = frozenset({"passed", "not_set"})  # 엔진 aas_engine/training/validation.py 의 값
_NOT_REGISTRABLE = "registration.train_not_registrable"
# 엔진 404 낱말 → (서비스 낱말, 글). 글에는 입력 값 · 내용을 넣지 않는다.
_NOT_FOUND = {
    "training.artifact_missing": ("registration.train_artifact_missing", "이 학습에는 다시 올릴 묶음이 없다"),
    "training.artifact_gone": ("registration.train_artifact_gone", "이 학습의 묶음이 정리됐거나 저장소에 없다"),
    "job.not_found": ("registration.train_not_found", "그 학습을 찾을 수 없다"),
}


def engine_error(f: EngineFailure | None) -> RegistrationError:
    """엔진 실패를 서비스 오류로 옮긴다. 닿지 못함 · 503(저장소 · DB 대기 신호)은 재시도 가능, 모르는 것은 502."""
    if f is None or f.status is None or f.status == 503:
        return RegistrationError(503, "registration.deploy_engine_unreachable", "DeployEngine 에 연결하지 못했습니다", retryable=True)
    if f.status == 409 and f.code == "training.not_registrable":
        return RegistrationError(409, _NOT_REGISTRABLE, "이 학습은 등록할 수 없다", reason=f.reason)
    if f.status == 404 and f.code in _NOT_FOUND:
        code, message = _NOT_FOUND[f.code]
        return RegistrationError(404, code, message)
    return RegistrationError(502, "registration.deploy_engine_rejected", "DeployEngine 이 받지 않았다")


def _require_registrable(verdict: str | None) -> None:
    """허용 목록: 엔진 판정이 passed · not_set 일 때만 지나간다. 미달 · 머리글 없음(None) · 모르는 값은 쓰기 전에 409."""
    if verdict in REGISTRABLE_VERDICTS:
        return
    if verdict == BELOW_THRESHOLD:
        raise RegistrationError(409, _NOT_REGISTRABLE, "문턱 미달 학습은 등록하지 않는다", reason=BELOW_THRESHOLD)
    raise RegistrationError(409, _NOT_REGISTRABLE, "판정을 알 수 없는 학습은 등록하지 않는다", reason=VERDICT_UNKNOWN)


def _fetch(deps: Deps, job_id: int, kind: str, actor_id: int, dest: str) -> ArtifactResult:
    res = deps.fetch_artifact(job_id, kind, actor_id, dest)
    if res.too_large:
        raise RegistrationError(413, "registration.too_large", "학습 산출이 너무 크다")
    if not res.ok:
        raise engine_error(res.failure)
    return res


def _check_hash(res: ArtifactResult) -> None:
    """받은 바이트의 해시가 엔진이 말한 해시와 같아야 한다. 엔진이 해시를 말하지 않았으면 확인할 수 없어 거절한다."""
    if not res.claimed_sha256 or res.claimed_sha256 != res.sha256:
        raise RegistrationError(502, "registration.artifact_hash_mismatch", "받은 파일의 해시가 엔진이 말한 해시와 다르다")


def _body(state: str, version_id: int, *, ids: dict | None = None, prepare=None, prepare_error=None,
          skipped=None, dataset=None, training_dataset=None) -> dict:
    ids = ids or {}
    return {
        "state": state,
        "ai_model_id": ids.get("ai_model_id"),
        "ai_model_version_id": version_id,
        "aas_composition_id": ids.get("aas_composition_id"),
        "aas_instance_id": ids.get("aas_instance_id"),
        "prepare": prepare,
        "prepare_error": prepare_error,
        "skipped": skipped,
        "dataset": dataset,
        # 화면 등록 응답과 같은 칸 — linked{사슬 번호} | link_failed | not_linked{not_wired} · 쓰기 0(already)이면 None
        "training_dataset": training_dataset,
    }


def _write_or_resume(deps: Deps, *, actor_id: int, name: str, task_type: str, aas: AasRead, aasx: ArtifactResult,
                     bundle: ArtifactResult, aasx_path: str, bundle_path: str, job_id: int) -> tuple[str, int, dict, dict]:
    """저장소 → 행. (state, 판 번호, 번호 칸, dataset 칸). 같은 AAS 의 같은 판이 같은 묶음이면 쓰지 않고 그 판으로 잇는다."""
    _put_if_missing(deps, bundle_path, bundle.sha256, "application/zip")
    _put_if_missing(deps, aasx_path, aasx.sha256, AASX_CONTENT_TYPE)
    try:
        ids = deps.register_rows(
            deps.db_url,
            actor_id=actor_id,
            bundle=ObjectRef(deps.bucket, f"sha256/{bundle.sha256}", bundle.sha256, bundle.size,
                             f"train-{job_id}.zip", "application/zip"),
            aasx=ObjectRef(deps.bucket, f"sha256/{aasx.sha256}", aasx.sha256, aasx.size,
                           f"train-{job_id}.aasx", AASX_CONTENT_TYPE),
            name=name,
            task_type=task_type,
            product_aas_identifier=aas.product,
            columns=aas.columns,
            aas_identifier=aas.shell_id,
            aas_version_label=aas.version_label,
            aas_json=aas.environment,
            dataset=aas.dataset,
            audit_action="model.register_from_train",
            audit_extra={"train_job_id": job_id},
        )
    except RegistrationError as e:
        if e.code != "registration.aas_already_registered":
            raise
        found = deps.find_registration_by_aas(aas.shell_id, aas.version_label, bundle.sha256)
        if found is None or found["content_hash"] != bundle.sha256:
            raise  # 묶음이 다른 같은 AAS 판: 지금의 409 그대로
        dataset = {"ai_dataset_id": found["ai_dataset_id"], "aid_version_id": None, "name": aas.dataset.name,
                   "version": None, "reused": None, "notes": aas.dataset_notes}
        return "resumed", found["ai_model_version_id"], found, dataset
    dataset = {"ai_dataset_id": ids.ai_dataset_id, "aid_version_id": ids.aid_version_id,
               "name": aas.dataset.name if ids.dataset_name is None else ids.dataset_name,  # DB 에 저장된 이름
               "version": ids.aid_version_label, "reused": ids.dataset_reused, "notes": aas.dataset_notes}
    numbers = {"ai_model_id": ids.ai_model_id, "aas_composition_id": ids.aas_composition_id,
               "aas_instance_id": ids.aas_instance_id}
    return "created", ids.ai_model_version_id, numbers, dataset


def _inherit_training_dataset(deps: Deps, job_id: int, version_id: int) -> dict:
    """학습 결과 판이 그 학습이 쓴 데이터셋을 이어받는다(0278) — 안 이으면 그 판으로는 다시 학습할 수 없다. 실패해도 등록은 계속."""
    if deps.inherit_training_dataset is None:
        return {"state": "not_linked", "reason": "not_wired"}
    return _link_or_mark_failed(deps, version_id, lambda: deps.inherit_training_dataset(job_id, version_id))


def register_from_train(deps: Deps, job_id: int, *, actor_id: int, name: str, task_type: str) -> dict:
    """학습 번호로 등록 한 번. 응답 몸통의 state 는 created · resumed · already."""
    require_actor(deps, actor_id)
    with tempfile.TemporaryDirectory(prefix="registry-train-") as tmpdir:
        aasx_path = os.path.join(tmpdir, f"train-{job_id}.aasx")
        bundle_path = os.path.join(tmpdir, f"train-{job_id}.zip")
        aasx = _fetch(deps, job_id, "aasx", actor_id, aasx_path)
        _require_registrable(aasx.verdict)  # 쓰기 · 잇기 · 준비 전에 막는다
        if aasx.produced_version_id is not None:  # 이미 이어졌다 — 쓰기 0
            return _body("already", aasx.produced_version_id)
        bundle = _fetch(deps, job_id, "bundle", actor_id, bundle_path)
        _check_hash(bundle)
        _check_hash(aasx)
        aas = read_aas(deps, aasx_path)
        state, version_id, ids, dataset = _write_or_resume(
            deps, actor_id=actor_id, name=name, task_type=task_type, aas=aas, aasx=aasx, bundle=bundle,
            aasx_path=aasx_path, bundle_path=bundle_path, job_id=job_id,
        )
    # 엔진 잇기보다 먼저: 잇기의 답만 끊기면 다시 누를 때 already(쓰기 0)라, 뒤에 두면 영영 이어받지 못한다
    training_dataset = _inherit_training_dataset(deps, job_id, version_id)
    linked = deps.link_produced(job_id, version_id, actor_id)
    if not linked.ok:  # 거절이면 준비를 부르지 않는다. 행은 두고, 다시 누르면 이어서 잇는다
        raise engine_error(linked.failure)
    prepare, prepare_error = _prepare_summary(deps.prepare(version_id, actor_id))
    return _body(state, version_id, ids=ids, prepare=prepare, prepare_error=prepare_error,
                 skipped=aas.skipped, dataset=dataset, training_dataset=training_dataset)
