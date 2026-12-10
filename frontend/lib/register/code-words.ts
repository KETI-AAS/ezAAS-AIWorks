// 등록 화면이 사람에게 보이는 코드값(입력 종류 · 문제 종류 · 읽기 알림 · 학습 계약 알림)의 한국어 낱말. React 없음.
// 낱말은 이 파일 한 곳에서만 만든다. 모르는 코드는 숨기지 않고 코드 그대로 돌려준다.
// 입력 종류 · 문제 종류는 2 단계 추론 칸의 고르기 목록(inference-fields)과 같은 말이다.
import { MODALITY_OPTIONS, PROBLEM_OPTIONS } from "@/lib/register/inference-fields"

const labelIn = (options: { value: string; label: string }[], code: string): string | undefined => options.find((o) => o.value === code)?.label

// 프레임워크 낱말 — 엔진 env_profile 의 여덟(prep/overrides.py ENV_FRAMEWORKS · model_file_spec.framework_detected)과 그 화면 이름(0284).
// 등록 묶음 고르기(bundle/tools.ts)와 목록 · 상세(catalog-parse)가 이 표 하나를 쓴다.
const FRAMEWORK_WORDS: Record<string, string> = {
  sklearn: "scikit-learn", xgboost: "XGBoost", lightgbm: "LightGBM", catboost: "CatBoost",
  pytorch: "PyTorch", onnx: "ONNX", tensorflow: "TensorFlow", keras: "Keras",
}
/** 엔진 프레임워크 낱말이면 화면 이름, 아니면(AAS 글 「scikit-learn 1.7」 등) 글 그대로. */
export const frameworkWord = (code: string): string => (Object.hasOwn(FRAMEWORK_WORDS, code) ? FRAMEWORK_WORDS[code] : code)

// 읽기 알림(등록 응답 dataset.notes) — 서비스 dataset.py · annotation.py 가 내는 낱말
const NOTE_WORDS: Record<string, string> = {
  dataset_problem_ambiguous: "문제 종류(분류 · 회귀)를 하나로 정하지 못했습니다",
  annotation_external: "첨부 표가 바깥 주소를 가리켜 읽지 않았습니다",
  annotation_path_invalid: "첨부 표의 경로가 올바르지 않습니다",
  annotation_file_missing: "AAS 에 적힌 첨부 표 파일을 찾지 못했습니다",
  annotation_too_large: "첨부 표가 너무 커서 읽지 않았습니다",
  annotation_unreadable: "첨부 표를 읽지 못했습니다",
  annotation_format_unsupported: "첨부 표의 형식(.csv 가 아님)을 읽을 수 없습니다",
  annotation_columns_missing: "첨부 표에 필요한 열이 없습니다",
  annotation_duplicate_column: "첨부 표에 같은 이름의 열이 여럿 있습니다",
  annotation_target_count: "첨부 표에서 맞히는 열을 하나로 정하지 못했습니다",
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

export const modalityWord = (code: string): string => labelIn(MODALITY_OPTIONS, code) ?? code
export const problemWord = (code: string): string => labelIn(PROBLEM_OPTIONS, code) ?? code
export const noteWord = (code: string): string => NOTE_WORDS[code] ?? code
/** 등록 응답 dataset.notes 여럿을 한 줄로(등록 결과 화면 「알림」 · 0305). 등록 검사 칸(validation-view)과 같이 「 · 」 로 잇는다. */
export const notesLine = (codes: readonly string[]): string => codes.map(noteWord).join(" · ")
export const contractNoticeWord = (code: string): string => CONTRACT_WORDS[code] ?? code
/** 아는 올리기 검사 실패 코드면 쉬운 말, 모르면 null(부르는 쪽이 엔진 글을 그대로 쓴다). */
// 답 대조(엔진 서빙 명세 output_contract.answer_check) — 엔진 prep/output_check.py 의 낱말(0299).
// 기준 답 없이 준비한 판에만 온다. 맞댄 판에는 열쇠가 없어 아무것도 보이지 않는다.
const ANSWER_CHECK_WORDS: Record<string, { label: string; note: string }> = {
  answers_not_compared: {
    label: "답 대조 안 함",
    note: "등록 때 기준 답이 없어, 준비할 때 모델의 답을 정답과 맞대 보지 않고 답의 개수만 확인했습니다.",
  },
}
/** 아는 코드면 배지 낱말 · 설명 한 줄, 모르면 null(화면에 코드를 그대로 내지 않는다). */
export const answerCheckWord = (code: string): { label: string; note: string } | null => ANSWER_CHECK_WORDS[code] ?? null

export const prepFailureWord = (code: string | null | undefined): string | null => (code ? PREP_WORDS[code] ?? null : null)
