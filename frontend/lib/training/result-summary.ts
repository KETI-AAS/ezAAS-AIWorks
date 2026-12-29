// 학습이 끝난 뒤 사용자에게 보일 몇 줄(사람 12-29 「정말로 유저에게 필요한 것만」).
// 모델이 쓸 만한지 보는 지표(대표 지표 먼저, 셋까지)와 무엇으로 얼마나 배웠는지(데이터 줄 수 · 걸린 시간)만 둔다.
// 합격 판정은 위 배지가 보인다. 엔진이 적은 나머지 칸은 관리 화면의 학습 상세에 있다.
import { metricRows } from "@/lib/works/train/run-view"
import type { TrainRunReport } from "./report-body"
import { durationText } from "./run-detail"

const MAX_METRICS = 3

export type SummaryRow = { key: string; label: string; value: string; full?: string }

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)

export function resultSummary(report: TrainRunReport): SummaryRow[] {
  const primary = report.result?.primary_metric_name
  const metrics = metricRows(report)
  const ordered = [...metrics.filter((m) => m.name === primary), ...metrics.filter((m) => m.name !== primary)]
  const rows: SummaryRow[] = ordered.slice(0, MAX_METRICS).map((m) => ({ key: `metric-${m.name}`, label: m.label, value: m.value, full: m.full }))
  if (rows.length === 0) return [] // 결과가 없는 학습(도는 중 · 실패)에는 요약도 없다
  const count = report.result?.input_row_count
  if (finite(count)) rows.push({ key: "rows", label: "학습 데이터", value: `${count.toLocaleString("ko-KR")}줄` })
  const seconds = report.run?.elapsed_seconds
  if (finite(seconds)) rows.push({ key: "elapsed", label: "걸린 시간", value: durationText(seconds) })
  return rows
}
