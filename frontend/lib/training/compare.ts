// 7단계 전후 비교: 같은 모델 판의 앞 학습을 고르고, 같은 조건일 때만 지표를 맞댄다. 순수 모듈.
import type { JobListItem } from "@/lib/de/client"

import { isRatioMetric, METRIC_ORDER, metricName } from "./korean-names"
import type { ReportRecord, TrainRunReport } from "./report-body"

export const NO_PREVIOUS = "이 모델의 앞 학습이 없습니다"
export const NO_COMMON_METRIC = "맞대어 볼 지표가 없습니다"

// 이번 잡보다 job_id 가 작은 같은 판의 성공한 학습 가운데 가장 새 것.
export function pickPrevious(current: { jobId: number; versionId: number }, jobs: JobListItem[]): JobListItem | null {
  let best: JobListItem | null = null
  for (const j of jobs) {
    if (j.kind !== "train" || j.status !== "succeeded") continue
    if (j.ai_model_version_id !== current.versionId || j.job_id >= current.jobId) continue
    if (best === null || j.job_id > best.job_id) best = j
  }
  return best
}

export type SameConditions = { ok: true } | { ok: false; reason: "데이터가 다릅니다" | "데이터 분할이 다릅니다" }

const isRecord = (v: unknown): v is ReportRecord => typeof v === "object" && v !== null && !Array.isArray(v)

// 엔진 칸이 숫자이거나 숫자 글자여도 같게 본다. 없음은 모두 null.
function norm(v: unknown): unknown {
  if (v === undefined || v === null) return null
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v)
  return v
}

const same = (a: unknown, b: unknown): boolean => norm(a) === norm(b)

// 실제 쓴 씨앗값(결과 행)을 먼저, 없으면 요청 씨앗값(레시피).
function seedOf(r: TrainRunReport): unknown {
  const used = isRecord(r.result) ? r.result.random_seed : null
  return norm(used) ?? norm(r.recipe.random_seed)
}

const SPLIT_KEYS = ["split_method", "time_column", "train_ratio", "valid_ratio", "test_ratio"] as const

export function sameConditions(prev: TrainRunReport, cur: TrainRunReport): SameConditions {
  if (!same(prev.run.ai_ready_dataset_id, cur.run.ai_ready_dataset_id)) return { ok: false, reason: "데이터가 다릅니다" }
  const splitSame = SPLIT_KEYS.every((k) => same(prev.recipe[k], cur.recipe[k]))
  if (!splitSame || seedOf(prev) !== seedOf(cur)) return { ok: false, reason: "데이터 분할이 다릅니다" }
  return { ok: true }
}

export type CompareRow = {
  name: string
  label: string
  before: number
  after: number
  diff: number
  better: "좋아짐" | "나빠짐" | "같음"
}

function metricsOf(r: TrainRunReport): Record<string, number> {
  const m = isRecord(r.result) ? r.result.metrics : null
  const out: Record<string, number> = {}
  if (!isRecord(m)) return out
  for (const [k, v] of Object.entries(m)) if (typeof v === "number" && Number.isFinite(v)) out[k] = v
  return out
}

// 둘 다 가진 이름표 있는 지표만, 표 순서로. 숫자는 반올림하지 않는다.
export function compareRows(prev: TrainRunReport, cur: TrainRunReport): CompareRow[] {
  const a = metricsOf(prev)
  const b = metricsOf(cur)
  const rows: CompareRow[] = []
  for (const name of METRIC_ORDER) {
    if (!(name in a) || !(name in b)) continue
    const { label, better } = metricName(name)
    const diff = b[name] - a[name]
    const up = diff > 0
    const result = diff === 0 ? "같음" : up === (better === "높을수록") ? "좋아짐" : "나빠짐"
    rows.push({ name, label, before: a[name], after: b[name], diff, better: result })
  }
  return rows
}

export type CompareView = { kind: "rows"; rows: CompareRow[]; ratioScale: boolean } | { kind: "none"; reason: string }

// 막대(0 ~ 1 눈금)는 모든 지표가 비율 지표일 때만. 회귀 오차는 막대에 넣을 수 없다.
export function compareView(prevJob: JobListItem | null, prevReport: TrainRunReport | null, curReport: TrainRunReport): CompareView {
  if (prevJob === null || prevReport === null) return { kind: "none", reason: NO_PREVIOUS }
  const cond = sameConditions(prevReport, curReport)
  if (!cond.ok) return { kind: "none", reason: cond.reason }
  const rows = compareRows(prevReport, curReport)
  if (rows.length === 0) return { kind: "none", reason: NO_COMMON_METRIC }
  return { kind: "rows", rows, ratioScale: rows.every((r) => isRatioMetric(r.name)) }
}
