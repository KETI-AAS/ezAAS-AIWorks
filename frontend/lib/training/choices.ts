// 엔진 GET /train-algorithms 가 준 선택지(문제 종류 · 지표 · 나눔 방식)와 GET /ai-ready-datasets 의 데이터셋 줄을
// 화면 쪽 꼴로 꺼낸다. 순수 모듈.
// 엔진이 칸을 안 주면 null — 「모름」과 「없음(빈 목록)」을 가른다. 화면이 지어내지 않는다.
import { datasetNameText } from "@/lib/registry/dataset-name"
import type { ReadyDatasetItem, TrainAlgorithmList, TrainMetric } from "@/lib/de/client"

export const PROBLEM_LABELS: Record<string, string> = {
  binary_classification: "이진 분류",
  multiclass_classification: "다중 분류",
  regression: "회귀",
  clustering: "군집",
}

const SPLIT_LABELS: Record<string, string> = { random: "무작위 (Random)", time_based: "시간 순 (Time-based)" }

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

const given = (v: string | null | undefined) => (v == null || v.trim() === "" ? null : v)

// 빈 자리 글(「Null」 · 「None」 …)인 이름은 그대로 찍지 않고 「이름 없음(AAS 값 …)」. 아예 빈 이름은 아래 「이름 기록 없음」 그대로.
const nameGiven = (v: string | null | undefined) => { const g = given(v); return g === null ? null : datasetNameText(g) }

// 데이터셋 고르기 줄. 엔진이 비운 칸은 빼고(지어내지 않음), 이름이 비면 「이름 기록 없음」. 번호는 늘 있다.
export function datasetLabel(d: ReadyDatasetItem): string {
  const rows = d.record_count == null ? null : `${d.record_count}행`
  return [nameGiven(d.name) ?? "이름 기록 없음", given(d.version), given(d.format), rows, `번호 ${d.ai_ready_dataset_id}`]
    .filter((p): p is string => p !== null)
    .join(" · ")
}
