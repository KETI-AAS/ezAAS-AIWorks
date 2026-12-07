// 엔진 학습 계약의 「학습할 수 없는 까닭」 낱말 → 뜻 한 줄. 순수 모듈.
// 낱말 목록의 정본은 엔진 계약 문서(오류 표의 training.model_not_trainable)이고, 시험이 이 표의 열쇠와 맞댄다.
// 순서는 엔진이 판단하는 순서다.
export const REASON_TEXT: Record<string, string> = {
  not_prepared: "등록 검사가 끝나지 않아 학습할 수 없습니다.",
  not_tabular: "표 형식 모델만 학습할 수 있습니다 — 파일(이미지 · 소리) 모델은 학습하지 않습니다.",
  no_features: "피처 열 정보가 없습니다.",
  feature_type_unsupported: "숫자가 아닌 피처 열이 있습니다.",
  target_missing: "타깃 열을 하나로 정하지 못했습니다.",
  problem_type_missing: "문제 유형이 정해져 있지 않고 라벨로도 가르지 못했습니다.",
  labels_missing: "분류인데 라벨 수가 문제 유형과 맞지 않습니다(이진 2개 · 다중 3개 이상).",
  algorithm_unknown: "지원하는 알고리즘이 아닙니다(CatBoost · XGBoost · LightGBM).",
  class_unsupported: "이 모델 종류는 지원하는 알고리즘에 없습니다.",
  problem_type_unsupported: "그 알고리즘은 이 문제 유형을 학습하지 못합니다.",
}

// 표에 없는 낱말도 낱말 자체는 화면이 그대로 보인다. 여기서는 뜻만 돌려준다.
export function reasonText(word: string): string {
  return Object.hasOwn(REASON_TEXT, word) ? REASON_TEXT[word] : "AI 엔진이 준 이유 낱말입니다 — 뜻 표에 없습니다."
}
