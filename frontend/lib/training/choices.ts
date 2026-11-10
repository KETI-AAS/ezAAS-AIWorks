// 엔진 GET /train-algorithms 가 준 선택지(문제 종류 · 지표 · 나눔 방식)를 화면 쪽 꼴로 꺼낸다. 순수 모듈.
// 엔진이 칸을 안 주면 null — 「모름」과 「없음(빈 목록)」을 가른다. 화면이 지어내지 않는다.
import type { TrainAlgorithmList, TrainMetric } from "@/lib/de/client"

export const PROBLEM_LABELS: Record<string, string> = {
  binary_classification: "이진 분류",
  multiclass_classification: "다중 분류",
  regression: "회귀",
  clustering: "군집",
}

const SPLIT_LABELS: Record<string, string> = { random: "무작위", time_based: "시간 순" }

export function problemLabel(problemType: string): string {
  const k = PROBLEM_LABELS[problemType]
  return k ? `${k} (${problemType})` : problemType
}

export function splitLabel(method: string): string {
  const k = SPLIT_LABELS[method]
  return k ? `${k} (${method})` : method
}

export function metricLabel(m: TrainMetric): string {
  return `${m.name} (${m.higher_is_better ? "높을수록 좋음" : "낮을수록 좋음"})`
}

// 엔진 알고리즘들이 받는 문제 종류의 합집합. 아는 이름을 먼저, 모르는 것은 뒤에 이름순.
export function problemTypesOf(algorithms: { problem_types: string[] }[]): string[] {
  const all = new Set(algorithms.flatMap((a) => a.problem_types))
  const known = Object.keys(PROBLEM_LABELS).filter((p) => all.has(p))
  return [...known, ...[...all].filter((p) => !(p in PROBLEM_LABELS)).sort()]
}

type Choices = Pick<TrainAlgorithmList, "metrics" | "split_methods">

// 엔진이 metrics 를 안 주면 null. 줬는데 그 종류가 없으면 빈 목록(예: 군집).
export function metricsFor(list: Choices, problemType: string): TrainMetric[] | null {
  return list.metrics ? (list.metrics[problemType] ?? []) : null
}

export function splitMethodsOf(list: Choices): string[] | null {
  return list.split_methods ?? null
}
