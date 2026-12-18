// 출처: develop 535096b frontend/lib/deploy-engine/messages.ts
// DeployEngine 오류 코드 → 사용자에게 보일 문구. 정본은 DeployEngine 계약이고 messages.test.ts 가 맞댄다.
const BY_CODE: Record<string, string> = {
  "request.invalid": "입력이 올바르지 않습니다. 값을 고쳐 다시 시도해 주세요.",
  "request.bad_reference": "고른 항목이 더는 없습니다. 다시 골라 주세요.",
  "request.conflict": "지금 상태와 충돌했습니다. 새로 고친 뒤 다시 시도해 주세요.",

  "model_version.not_found": "모델 버전을 찾을 수 없습니다. 번호를 확인해 주세요.",
  "model_version.deleted": "그 모델은 지워졌습니다. 지운 모델은 새로 쓸 수 없습니다. 기록과 결과는 그대로 볼 수 있습니다.",
  "serving.cannot_wake": "모델이 꺼지는 중이라 켤 수 없습니다. 꺼진 뒤 다시 켜 주세요.",
  "serving.cannot_sleep": "지금 상태에서는 모델을 끌 수 없습니다.",
  "serving.model_unverified": "어떤 모델이 답할지 서빙 명세에 적혀 있지 않아 켜지 않았습니다. 관리자에게 알려 주세요.",
  "serving.wake_timeout": "모델을 켜는 제한 시간을 넘겨 실패했습니다. 잠시 뒤 다시 시도하면 다시 켭니다.",
  "serving.cooling_down": "모델이 방금 실패해 잠시 쉬는 중입니다. 잠시 뒤 다시 시도해 주세요.",

  // 모델이 failed 가 된 까닭. 앞의 둘은 학습 잡의 error.code 로도 온다
  "agent.image_not_allowed": "이미지가 허용 목록에 없어 컨테이너를 띄우지 않았습니다. 관리자에게 알려 주세요.",
  "agent.start_failed": "컨테이너를 띄우지 못했습니다. 관리자에게 알려 주세요.",
  "agent.container_exited": "모델 컨테이너가 끝났습니다. 잠시 뒤 다시 시도하면 다시 띄웁니다.",
  "agent.container_unhealthy": "모델 컨테이너가 상태 검사에 실패했습니다. 잠시 뒤 다시 시도하면 다시 띄웁니다.",
  "agent.container_gone": "켜져 있던 모델 컨테이너가 사라졌습니다. 잠시 뒤 다시 시도하면 다시 띄웁니다.",
  "agent.model_fingerprint_mismatch":
    "모델 폴더의 파일이 준비할 때와 다르거나 확인할 수 없어 컨테이너를 띄우지 않았습니다. 관리자에게 알려 주세요.",

  // 모델 올리기 · 시험 실행을 에이전트가 맡다가 끝난 까닭
  "agent.build_crashed": "모델 실행 환경을 만들다가 AI 엔진 안에서 예기치 못한 오류가 났습니다. 관리자에게 알려 주세요.",
  "agent.build_unconfigured": "AI 엔진에 실행 환경을 만들 설정이 없어 만들지 않았습니다. 관리자에게 알려 주세요.",
  "agent.task_payload_invalid": "맡길 일의 내용을 읽을 수 없어 AI 엔진에 넘기지 않고 닫았습니다. 관리자에게 알려 주세요.",
  "agent.task_kind_unsupported": "AI 엔진이 맡을 수 없는 종류의 일이라 하지 않고 끝냈습니다. 관리자에게 알려 주세요.",
  "agent.shutdown_aborted": "AI 엔진이 멈추는 중이라 실행 환경 만들기를 끝내지 못했습니다. 모델을 다시 올려 주세요.",
  "agent.trial_crashed": "모델 시험 실행 중에 AI 엔진 안에서 예기치 못한 오류가 났습니다. 관리자에게 알려 주세요.",

  "inference.composition_mismatch": "이 모델과 맞지 않는 선택입니다. 다시 골라 주세요.",
  "inference.model_waking": "모델을 켜는 중입니다. 잠시 뒤 자동으로 다시 시도합니다.",
  "inference.model_sleeping": "모델이 꺼지는 중입니다. 잠시 뒤 다시 시도해 주세요.",
  "inference.model_unreachable": "모델에 연결하지 못했습니다. 다시 띄우는 중일 수 있어 잠시 뒤 다시 시도해 주세요.",
  "inference.model_cooling_down": "모델이 방금 실패해 잠시 쉬는 중입니다. 잠시 뒤 자동으로 다시 시도합니다.",
  "inference.model_not_ready": "모델이 아직 준비되지 않았습니다. 잠시 뒤 다시 시도해 주세요.",
  "inference.input_rejected": "모델이 입력을 받지 않았습니다. 입력을 고쳐 주세요.",
  "inference.model_call_failed": "모델이 답을 내지 못했습니다.",
  "inference.model_not_prepared": "모델 준비가 아직 끝나지 않았습니다. 준비 상태를 확인해 주세요.",
  "inference.input_kind_mismatch": "이 모델이 받는 파일 종류와 다릅니다. 파일을 바꿔 다시 보내 주세요.",
  "inference.input_too_large": "입력이 너무 큽니다. 줄을 줄이거나 더 작은 파일로 보내 주세요.",
  "inference.input_not_found": "입력 파일을 찾을 수 없습니다.",
  "inference.input_hash_missing": "입력 파일 올리기가 끝나지 않았습니다.",
  "inference.user_job_active": "이미 진행 중인 작업이 있습니다. 끝난 뒤 다시 시도해 주세요.",
  "job.idempotency_key_reused": "같은 요청 키를 다른 모델에 썼습니다. 새로 시도해 주세요.",
  "inference.result_not_found": "그 결과 번호는 AI 엔진에 없습니다.",
  "inference.result_file_missing": "이 결과는 파일이 아니라 본문으로 저장되어 있습니다.",
  "inference.result_file_gone": "결과 파일이 정리됐거나 저장소에 없어 받을 수 없습니다.",
  "request.too_large": "입력이 너무 큽니다(25 MB 초과). 나눠서 보내 주세요.",
  "inference.result_missing": "추론은 끝났지만 결과가 없습니다.",
  "inference.input_mismatch": "입력 파일이 저장소에 없거나 내용이 달라졌습니다. 다시 올려 주세요.",
  "inference.input_unreadable": "입력 파일을 표로 읽지 못했거나 줄이 하나도 없습니다. 파일을 확인해 주세요.",
  "inference.model_failed": "모델을 켜는 중에 모델이 실패했습니다.",
  "inference.spec_changed": "넣은 뒤에 모델이 다시 준비되어 입력 정보가 바뀌었습니다. 추론하지 않았으니 다시 시도해 주세요.",

  "training.unknown_algorithm": "모르는 알고리즘입니다. 목록에서 골라 주세요.",
  "training.unsupported_problem_type": "그 알고리즘이 지원하지 않는 문제 종류입니다.",
  "training.unknown_hyperparameter": "없는 학습 설정 이름입니다.",
  "training.bad_hyperparameter": "학습 설정 값이 틀렸거나 범위 밖입니다.",
  "training.env_profile_missing": "그 알고리즘의 실행 환경이 없습니다. 관리자에게 알려 주세요.",
  "training.result_missing": "학습은 끝났지만 결과가 없습니다.",
  "training.bad_input": "학습 입력이 거절되었습니다. 입력과 설정을 확인해 주세요.",
  "training.container_failed": "학습 컨테이너가 비정상으로 끝났거나 사라졌습니다.",
  "training.container_not_started": "학습 컨테이너가 제한 시간 안에 시작하지 않았습니다.",
  "training.input_missing": "학습 입력 파일이 없습니다.",
  "training.out_of_memory": "학습이 메모리 한도를 넘어 멈췄습니다.",
  "training.output_missing": "학습 컨테이너는 끝났지만 결과 파일이 없습니다.",
  "training.dataset_missing": "고른 데이터셋이 없거나 지워졌거나 파일이 정리되었습니다. 데이터셋을 다시 골라 주세요.",
  "training.dataset_format_unsupported": "데이터셋 형식이 CSV 가 아니라 학습할 수 없습니다.",
  "training.dataset_schema_mismatch":
    "데이터셋의 열이 맞지 않습니다. 머리줄을 읽지 못했거나 열 이름이 겹치거나 정답 · 시간 · 입력 열이 없습니다.",
  "training.dataset_hash_mismatch": "받은 데이터셋이 등록된 내용(해시 · 크기)과 맞지 않아 학습 결과를 쓰지 않았습니다.",
  "training.dataset_changed": "학습을 다시 띄울 때 데이터셋 내용이 처음과 달라 멈췄습니다. 데이터셋을 확인해 주세요.",
  "training.storage_unavailable": "저장소에서 학습 데이터를 받지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
  "training.unsupported_split_method": "학습 이미지가 모르는 나눔 방식입니다. 무작위나 시간 순을 골라 주세요.",
  "training.metric_not_allowed": "그 문제 종류에서 쓸 수 없는 검증 지표입니다. 군집은 통과 기준을 정할 수 없습니다.",
  "training.bad_threshold": "통과 기준 값이 그 지표가 가질 수 있는 범위 밖입니다. 값을 고쳐 주세요.",
  "training.valid_split_required": "통과 기준을 정하려면 검증 조각 비율이 0 보다 커야 합니다.",
  "training.model_file_missing": "이 학습의 모델 파일 기록이 AI 엔진에 없습니다.",
  "training.model_file_conflict": "이 학습의 모델 파일을 가리키는 AI 엔진 기록 둘이 서로 다릅니다. 관리자에게 알려 주세요.",
  "training.model_file_gone": "모델 파일 기록은 있지만 파일이 정리됐거나 저장소에 없습니다.",
  // 학습 후보(묶음 · 생성 AASX) 받기 · 등록(엔진 계약 6장 · 0071)
  "training.artifact_missing": "이 학습에는 다시 올릴 묶음이 없습니다. 결과가 아직 없거나 묶음을 만들기 전의 학습입니다.",
  "training.artifact_gone": "묶음 기록은 있지만 파일이 정리됐거나 저장소에 없습니다.",
  "training.not_registrable": "이 학습을 모델 버전으로 등록할 수 없습니다. 자세한 까닭은 관리자에게 물어 주세요.",
  "training.below_threshold": "검증 지표가 통과 기준에 못 미쳐 모델 버전을 만들지 않았습니다. 학습 결과는 남아 있습니다.",
  // 꼴을 빌린 학습(엔진 계약 6장 「학습 계약 · 꼴을 빌린 학습」). 뜻은 계약 오류 표 그대로.
  "training.model_not_in_pair": "고른 모델 버전이 고른 학습 조합의 모델 것이 아닙니다. 학습 조합과 버전을 다시 골라 주세요.",
  "training.dataset_not_for_model": "고른 데이터셋은 이 모델 버전으로 만든 것이 아닙니다. 이 버전에 맞는 데이터셋을 골라 주세요.",
  "training.model_not_trainable": "이 모델 버전은 우리 학습 알고리즘으로 학습할 수 없습니다.",
  "training.contract_mismatch": "학습 설정(알고리즘 · 정답 열 · 문제 종류 · 열 수)이 모델 버전의 학습에 필요한 입력 · 출력 정보와 다릅니다.",
  "training.time_column_is_feature": "시간 열이 모델 버전의 입력 열입니다. 입력이 아닌 열을 시간 열로 골라 주세요.",
  "training.contract_drift": "데이터셋에 적힌 학습 정보가 모델 버전의 지금 정보와 다릅니다. 데이터셋을 다시 만들어 주세요.",
  "training.contract_changed": "접수 뒤 모델 버전의 학습에 필요한 입력 · 출력 정보가 바뀌어 학습을 시작하지 않았습니다.",
  "training.output_contract_mismatch": "학습 결과의 입력 칸이 모델 버전의 입력 열과 달라 결과를 쓰지 않았습니다.",

  "job.worker_lost": "작업을 처리하던 서버가 사라졌고 다시 시도할 횟수가 남지 않았습니다.",
  "job.unexpected_error": "작업 중 분류되지 않은 오류가 났습니다. 관리자에게 알려 주세요.",
  "job.db_unavailable": "데이터베이스에 연결하지 못해 작업이 실패했습니다. 다시 시도할 수 있습니다.",
  "job.transient": "작업이 일시적 오류로 실패했습니다. 다시 시도할 수 있습니다.",
  "job.deterministic": "작업이 실패했습니다. 다시 시도해도 같은 결과가 나옵니다.",
  "job.timed_out": "작업이 제한 시간을 넘겼습니다.",
  "job.queue_expired": "서버가 바빠 대기 시간이 지나 취소되었습니다.",
  "job.drained_out": "서버가 멈추며 작업을 돌려놓으려 했지만 시도가 남지 않았습니다.",
  "job.invalid_cursor": "다음 쪽 위치를 읽지 못했습니다. 처음부터 다시 불러옵니다.",
  "job.not_found": "작업을 찾을 수 없습니다.",
  "job.not_succeeded": "작업이 아직 완료되지 않았습니다.",
  "job.already_finished": "이미 끝난 작업입니다.",
  "job.cancel_not_allowed_while_starting": "모델을 켜는 중에는 취소할 수 없습니다. 추론 중이 된 뒤 다시 취소해 주세요.",

  "engine.db_unavailable": "데이터베이스에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
  "engine.storage_unavailable": "파일 저장소에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
  "engine.sse_hub_stopped": "상태 알림 서비스가 멈췄습니다.",
  "engine.internal_error": "AI 엔진 안에서 오류가 났습니다. 관리자에게 알려 주세요.",
  "engine.not_found": "대상을 찾을 수 없습니다.",
  "engine.rejected": "요청이 거부되었습니다.",
  "engine.forbidden": "허용되지 않은 요청입니다.",
  "engine.conflict": "지금 상태와 충돌했습니다.",
  "engine.not_ready": "AI 엔진이 아직 준비되지 않았습니다. 잠시 뒤 다시 시도해 주세요.",

  "relay.not_allowed": "허용되지 않은 호출입니다.",
  "relay.deploy_engine_unreachable": "AI 엔진에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
}

function byStatus(status: number): string {
  if (status === 400) return "입력이 올바르지 않습니다."
  if (status === 403) return "허용되지 않은 요청입니다."
  if (status === 404) return "대상을 찾을 수 없습니다."
  if (status === 405) return "허용되지 않은 방법입니다."
  if (status === 409) return "지금 상태에서는 할 수 없습니다. 화면을 새로 고쳐 주세요."
  if (status === 502) return "모델이 답을 내지 못했습니다."
  if (status === 503) return "서버가 바빠 잠시 뒤 다시 시도해 주세요."
  if (status >= 500) return "서버 안에서 오류가 났습니다."
  return "요청을 처리하지 못했습니다."
}

export function messageForError(code: string | undefined, status: number): string {
  return (code && BY_CODE[code]) || byStatus(status)
}

// 모델이 failed 가 된 까닭. HTTP 오류가 아니라 상태 코드로 짐작하지 않는다. 모르는 코드는 코드를 내지 않고 일반 문장으로 둔다(사람 12-17 「영어 문구 절대 나오면 안 되고」).
export function servingFailureMessage(code: string | null | undefined): string {
  if (!code) return "실패 까닭을 받지 못했습니다."
  return Object.hasOwn(BY_CODE, code) ? BY_CODE[code] : "알 수 없는 까닭으로 실패했습니다. 잠시 뒤 다시 시도하고, 계속되면 관리자에게 알려 주세요."
}

// 잡(학습 등)이 failed 가 된 까닭. 모델 실패 까닭과 같은 규칙이다.
export const jobFailureMessage = servingFailureMessage

export const KNOWN_CODES: ReadonlySet<string> = new Set(Object.keys(BY_CODE))
