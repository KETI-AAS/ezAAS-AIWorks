// 엔진 학습 계약의 「학습할 수 없는 까닭」 낱말 → 뜻 한 줄. 순수 모듈.
// 낱말 목록의 정본은 엔진 계약 문서(오류 표의 training.model_not_trainable)이고, 시험이 이 표의 열쇠와 맞댄다.
// 순서는 엔진이 판단하는 순서다.
export const REASON_TEXT: Record<string, string> = {
  not_prepared: "올리기 판정이 ready 가 아니라 엔진이 이 판의 명세를 학습 계약으로 쓰지 않는다.",
  not_tabular: "표 입력 모델이 아니다 — 파일(이미지 · 소리) 모델은 학습하지 않는다.",
  no_features: "엔진 명세에 특징 열이 없다.",
  feature_type_unsupported: "숫자(float · int · bool)가 아닌 특징 열이 있다.",
  target_missing: "출력 계약에서 정답 열을 하나로 정하지 못했다.",
  problem_type_missing: "문제 종류가 명세에 없고 라벨로도 가르지 못했다.",
  labels_missing: "분류인데 라벨 수가 문제 종류와 맞지 않는다(이진 2개 · 다중 3개 이상).",
  algorithm_unknown: "모델 파일 틀이 우리 학습 알고리즘(catboost · xgboost · lightgbm)에 없다.",
  class_unsupported: "잰 모델 클래스가 우리 학습 알고리즘에 없다.",
  problem_type_unsupported: "그 알고리즘이 이 문제 종류를 학습하지 않는다.",
}

// 표에 없는 낱말도 낱말 자체는 화면이 그대로 보인다. 여기서는 뜻만 돌려준다.
export function reasonText(word: string): string {
  return Object.hasOwn(REASON_TEXT, word) ? REASON_TEXT[word] : "엔진이 준 까닭 낱말이다 — 뜻 표에 없다."
}
