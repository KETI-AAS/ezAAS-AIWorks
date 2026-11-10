// 문제 종류 → 검증 지표(엔진 계약 6장 표). 순수 모듈.
export const PROBLEM_LABELS: Record<string, string> = {
  binary_classification: "이진 분류",
  multiclass_classification: "다중 분류",
  regression: "회귀",
  clustering: "군집",
}

const METRICS: Record<string, string[]> = {
  binary_classification: ["accuracy", "f1", "roc_auc"],
  multiclass_classification: ["accuracy", "f1_macro"],
  regression: ["rmse", "mae", "r2"],
  clustering: [],
}

export function metricsFor(problemType: string): string[] {
  return METRICS[problemType] ?? []
}

export function problemLabel(problemType: string): string {
  const k = PROBLEM_LABELS[problemType]
  return k ? `${k} (${problemType})` : problemType
}

// 엔진 알고리즘들이 받는 문제 종류의 합집합. 아는 이름을 먼저, 모르는 것은 뒤에 이름순.
export function problemTypesOf(algorithms: { problem_types: string[] }[]): string[] {
  const all = new Set(algorithms.flatMap((a) => a.problem_types))
  const known = Object.keys(PROBLEM_LABELS).filter((p) => all.has(p))
  return [...known, ...[...all].filter((p) => !(p in PROBLEM_LABELS)).sort()]
}
