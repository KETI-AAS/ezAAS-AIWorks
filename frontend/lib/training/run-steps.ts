// 6단계 안의 설정 차례(한 번에 하나) · 설정마다 「왜」 한 줄 · 칸 오류가 어느 차례에 있는지. 순수 모듈.

export const SUB_STEPS = [
  { key: "data", name: "데이터셋 (Dataset)", why: "왜: 이 데이터의 행으로 모델이 다시 배웁니다." },
  { key: "params", name: "하이퍼파라미터 (Hyperparameter)", why: "왜: 모델이 얼마나 오래 · 자세히 배울지 정합니다. 처음에는 기본값이면 됩니다." },
  { key: "split", name: "데이터 분할 (Split)", why: "왜: 배운 행으로 성능을 재면 부풀어 보여, 따로 떼어 둔 행으로 잽니다." },
  { key: "criterion", name: "평가 지표 · 임계값 (Metric · Threshold)", why: "왜: 새 모델을 만들지 말지 가르는 선입니다. 비우면 숫자만 냅니다." },
  { key: "summary", name: "요약 (Summary)", why: "왜: 시작한 뒤에는 설정을 바꿀 수 없어 마지막으로 확인합니다." },
] as const

export type SubStep = (typeof SUB_STEPS)[number]["key"]

export const subIndex = (key: SubStep): number => SUB_STEPS.findIndex((s) => s.key === key)

// 넣기 본문 검사의 칸 이름(request-body) → 그 칸이 있는 차례.
function subOfError(field: string): SubStep {
  if (field === "dataset") return "data"
  if (field.startsWith("param:")) return "params"
  if (field === "split_method" || field === "time_column" || field === "seed" || field.startsWith("ratio_")) return "split"
  if (field === "metric" || field === "threshold") return "criterion"
  return "summary"
}

// 오류가 여럿이면 차례가 가장 앞인 곳. 오류가 없으면 null.
export function firstErrorSub(errors: Record<string, string>): SubStep | null {
  const hit = Object.keys(errors).map(subOfError)
  if (hit.length === 0) return null
  return hit.reduce((a, b) => (subIndex(a) <= subIndex(b) ? a : b))
}
