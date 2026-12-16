// 등록 2 단계: 모델 「태스크」 는 묻지 않고 문제 유형(분류 · 회귀)과 라벨 수에서 쓰는 자리에서 계산한다. React 없음.
// 엔진은 이 글을 정확히 같은 낱말로만 받는다(prep/synthesize.py _PROBLEM_TYPES · 모르면 null) — 요청 · 묶음 meta.json · 데이터셋 적용 과제가 한 낱말을 쓰게 여기 한 곳에서 만든다.
// 목록 · 배지 쪽은 catalog-adapter taskOf · code-words taskWord 가 분류 · 회귀로 되돌려 읽는다.

/** 문제 유형(classification · regression)과 라벨 → 엔진이 읽는 과제 낱말. 문제 유형이 비었거나 모르는 값이면 빈 글. */
export function taskOfProblem(problem: string, classValues: readonly unknown[]): string {
  if (problem === "regression") return "regression"
  if (problem === "classification") return classValues.length === 2 ? "binary_classification" : "multiclass_classification"
  return ""
}
