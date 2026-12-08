// 등록 화면이 사람에게 보이는 코드값(입력 종류 · 문제 종류 · 읽기 알림 · 학습 계약 알림)의 한국어 낱말. React 없음.
// 낱말은 이 파일 한 곳에서만 만든다. 모르는 코드는 숨기지 않고 코드 그대로 돌려준다.
// 입력 종류 · 문제 종류는 2 단계 추론 칸의 고르기 목록(inference-fields)과 같은 말이다.
import { MODALITY_OPTIONS, PROBLEM_OPTIONS } from "@/lib/register/inference-fields"

const labelIn = (options: { value: string; label: string }[], code: string): string | undefined => options.find((o) => o.value === code)?.label

function problemWordOf(code: string): string {
  return labelIn(PROBLEM_OPTIONS, code) ?? code
}

// 읽기 알림(등록 응답 dataset.notes) — 서비스 dataset.py · annotation.py 가 내는 낱말
const NOTE_WORDS: Record<string, string> = {
  dataset_problem_ambiguous: "문제 유형(분류 · 회귀)을 하나로 정하지 못했습니다",
  annotation_external: "첨부 표가 바깥 주소를 가리켜 읽지 않았습니다",
  annotation_path_invalid: "첨부 표의 경로가 올바르지 않습니다",
  annotation_file_missing: "AAS 에 적힌 첨부 표 파일을 찾지 못했습니다",
  annotation_too_large: "첨부 표가 너무 커서 읽지 않았습니다",
  annotation_unreadable: "첨부 표를 읽지 못했습니다",
  annotation_format_unsupported: "첨부 표의 형식(CSV · 엑셀이 아님)을 읽을 수 없습니다",
  annotation_columns_missing: "첨부 표에 필요한 열이 없습니다",
  annotation_duplicate_column: "첨부 표에 같은 이름의 열이 여럿 있습니다",
  annotation_target_count: "첨부 표에서 타깃 열을 하나로 정하지 못했습니다",
  annotation_category_duplicate: "분류 값이 겹쳐 분류 이름을 쓰지 않았습니다",
  annotation_category_names_mismatch: "분류 이름이 분류 값과 맞지 않습니다",
  annotation_category_name_too_long: "분류 이름이 너무 깁니다",
  annotation_probability_invalid: "확률 열의 값이 올바르지 않습니다",
}

// 학습 계약 맞추기 알림(TrainContractSynced.notice) — 서비스 train_contract.py 가 내는 낱말
const CONTRACT_WORDS: Record<string, string> = {
  "train_contract.engine_unreachable": "AI 엔진에 닿지 못했습니다",
  "train_contract.engine_rejected": "AI 엔진이 받지 않았습니다",
  "train_contract.version_not_found": "AI 엔진에 이 판이 없습니다",
  "train_contract.not_real": "실제 모델이 아니라 적지 않았습니다",
  "train_contract.engine_no_form": "AI 엔진이 입력 · 출력 정보 칸을 주지 않았습니다",
  "train_contract.form_invalid": "AI 엔진이 준 입력 · 출력 정보 칸이 맞지 않습니다",
  "train_contract.no_dataset": "이 판에 정해진 데이터셋이 없습니다",
  "train_contract.deferred": "이번에는 건너뛰었고 나중에 다시 맞춥니다",
  "train_contract.db_error": "등록 서버 DB 에 쓰지 못했습니다",
  "train_contract.sync_failed": "맞추는 중 알 수 없는 오류가 났습니다",
}

// 올리기 검사(엔진 준비 잡) 실패 코드 — 엔진 prep/gates.py · failures.py 의 판정 코드(0171 다시 걸음 ④-2)
const PREP_WORDS: Record<string, string> = {
  "prep.scan_malicious": "검사에서 악성으로 판정했습니다",
  "prep.scan_unreadable": "모델 파일을 끝까지 검사하지 못했습니다",
  "prep.cannot_launch": "이 묶음은 띄울 수 없습니다",
  "prep.build_failed": "모델이 쓰는 패키지를 설치하지 못했습니다",
  "prep.trial_failed": "시험으로 띄워 보지 못했습니다",
  "prep.opened_files_mismatch": "시험에서 연 파일이 올린 파일과 다릅니다",
  "prep.output_mismatch": "예측 값이 묶음의 기준 출력과 다릅니다",
  "prep.reference_missing": "맞대 볼 기준 출력이 묶음에 없습니다",
  "prep.output_unverified": "예측 값을 기준 출력과 맞대어 확인하지 못했습니다",
  "prep.gates_pending": "끝나지 않은 검사 단계가 있습니다",
  "prep.agent_lost": "검사를 맡은 실행기가 답하지 않았습니다",
}

// 기준 답 없이 올려 값은 맞대지 않은 판(엔진 readiness.answer_check · serving_spec.output_contract 의 answer_check · 0237)
export const ANSWERS_NOT_COMPARED = "answers_not_compared"
export const READY_UNCOMPARED_WORD = "추론 가능(답 대조 안 함)"

// 엔진의 올리기 판정 상태(등록 줄 · 결과 · 상세가 같이 쓴다) — 엔진 낱말은 화면에 쓰지 않는다
const READINESS_WORDS: Record<string, string> = {
  ready: "확인됨",
  risk: "엇갈림이 있음",
  degraded: "빠진 것이 있음",
  blocked: "쓸 수 없음",
}

// 엔진 판정의 빠진 것(readiness.missing 의 what) · 엇갈림(readiness.conflicts 의 키) 칸 — 엔진 prep/match.py · synthesize.py · output_dataset.py · output_match.py 가 내는 키.
// 고칠 수 있는 칸의 이름은 고침 판(conflict-fix.ts FIELD_LABEL)과 같은 말이다.
const CHECK_FIELD_WORDS: Record<string, string> = {
  file_extension: "모델 파일 확장자",
  ai_framework: "도구",
  framework_version: "도구 판",
  python_version: "파이썬 판",
  modality: "모달리티",
  input_names: "입력 칸 이름",
  input_order: "입력 순서",
  input_unit: "입력 단위",
  aidataset: "데이터셋",
  problem_type: "문제 유형",
  output_target: "타깃 열",
  output_names: "출력 이름",
  output_dimensions: "출력 이름",
  output_result_names: "출력 설명",
  output_labels: "클래스 값",
  class_labels: "클래스 값",
}

// 작업(과제) 종류 — 값은 그대로 두고 보이는 글만 한국어. 분류 · 회귀는 문제 종류 낱말(PROBLEM_OPTIONS)과 같은 것을 쓴다.
const TASK_WORDS: Record<string, string> = {
  Classification: problemWordOf("classification"),
  Regression: problemWordOf("regression"),
  "Object Detection": "객체 탐지",
  Segmentation: "세그멘테이션",
  "Anomaly Detection": "이상 탐지",
  Forecasting: "예측",
  OCR: "문자 인식(OCR)",
}

/**
 * 작업 종류의 한국어 낱말. 회귀 · 분류는 catalog-adapter taskOf 와 같은 정규화를 먼저 거친다 —
 * 등록 DB · 엔진의 값 꼴(classification · multiclass_classification · binary_classification …)도 같은 말이다. 모르는 값은 그대로.
 */
export function taskWord(task: string): string {
  const t = task.toLowerCase()
  if (/regress/.test(t)) return problemWordOf("regression")
  if (/classif/.test(t)) return problemWordOf("classification")
  return TASK_WORDS[task] ?? labelIn(PROBLEM_OPTIONS, task) ?? task
}

export const modalityWord = (code: string): string => labelIn(MODALITY_OPTIONS, code) ?? code
export const problemWord = (code: string): string => labelIn(PROBLEM_OPTIONS, code) ?? code
export const readinessWord = (state: string): string => READINESS_WORDS[state] ?? state
/** 판정이 말한 칸의 한국어 이름. `<도구>_version`(gates.py)은 「<도구> 판」, 모르는 키는 그대로. */
export function checkFieldWord(key: string): string {
  const known = CHECK_FIELD_WORDS[key]
  if (known) return known
  return key.endsWith("_version") ? `${key.slice(0, -"_version".length)} 판` : key
}
export const noteWord = (code: string): string => NOTE_WORDS[code] ?? code
export const contractNoticeWord = (code: string): string => CONTRACT_WORDS[code] ?? code
/** 아는 올리기 검사 실패 코드면 쉬운 말, 모르면 null(부르는 쪽이 엔진 글을 그대로 쓴다). */
export const prepFailureWord = (code: string | null | undefined): string | null => (code ? PREP_WORDS[code] ?? null : null)

// 학습 「자세한 기록」 표 · 이벤트 표 · 진행 기록 줄의 엔진 값 — 엔진 migrations/schema.sql 의 CHECK 목록과 ops/jobs/repository.py 의 까닭 낱말.
// 학습 방법 · 문제 유형 · 지표 이름은 lib/training/korean-names 가 정본이라 여기 다시 적지 않는다.
export const JOB_STATUS_WORDS: Record<string, string> = {
  queued: "대기 중",
  starting: "시작하는 중",
  running: "실행 중",
  succeeded: "완료",
  failed: "실패",
  canceled: "취소됨",
}
export const JOB_REASON_WORDS: Record<string, string> = {
  submitted: "접수",
  claimed: "실행기가 맡음",
  started: "실행 시작",
  succeeded: "완료",
  failed: "실패",
  cancel_requested: "취소 요청",
  retry: "다시 시도",
  drained: "서비스 갱신으로 다시 대기",
  lease_expired: "실행기 응답 끊김",
  timed_out: "시간 초과",
  queue_expired: "대기 시간 초과",
}
// 컨테이너 상태(train_container.status)
const CONTAINER_STATUS_WORDS: Record<string, string> = {
  created: "만들어짐",
  running: "실행 중",
  paused: "일시 정지",
  restarting: "다시 시작 중",
  removing: "지우는 중",
  exited: "끝남",
  dead: "멈춤",
}
// 기록 표의 칸 이름(엔진 열쇠) → 그 칸에 오는 값의 낱말
const TRAIN_RECORD_WORDS: Record<string, Record<string, string>> = {
  status: { ...CONTAINER_STATUS_WORDS, ...JOB_STATUS_WORDS },
  from_status: JOB_STATUS_WORDS,
  to_status: JOB_STATUS_WORDS,
  reason: JOB_REASON_WORDS,
  provenance: { real: "실제 실행", simulated: "예시(실제 값 아님)", unknown: "모름" },
  found_by: { key_rule: "학습 저장 규칙", model_version: "모델 버전 기록", conflict: "기록이 서로 어긋남" },
  file_state: { present: "있음", purged: "삭제됨", absent: "파일 없음", unknown: "알 수 없음" },
  validation_verdict: { passed: "합격", below_threshold: "합격 임계값 미달", not_set: "합격 임계값 없음" },
  split_method: { random: "무작위 (Random)", time_based: "시간 순 (Time-based)", group: "그룹 (Group)", manual: "직접 지정 (Manual)" },
  hyperparameters_source: { user: "사용자 입력", preset: "미리 정한 값", default: "기본값", aas: "AAS 값" },
}
/** 학습 기록 칸(key)의 엔진 값 → 한글 낱말. 모르는 칸 · 값은 받은 그대로. */
export function trainRecordWord(key: string, value: string): string {
  const table = Object.hasOwn(TRAIN_RECORD_WORDS, key) ? TRAIN_RECORD_WORDS[key] : undefined
  return table && Object.hasOwn(table, value) ? table[value] : value
}
