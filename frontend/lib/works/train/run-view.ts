/** 학습 잡 · 보고 → 화면 글. 받은 값이 없으면 「아직 없음」. 순수 함수. */
import type { JobBody, TrainMetric, TrainRunReport, TrainRunSnapshot } from "@/lib/data-source/contract"
import { RATIO_METRICS } from "@/lib/registry/catalog-adapter"

const TERMINAL = new Set(["succeeded", "failed", "canceled"])
export const isTerminal = (status: string) => TERMINAL.has(status)

export const NOT_YET = "아직 없음"

export function statusText(job: JobBody): string {
  switch (job.status) {
    case "queued":
      return job.queue_position != null ? `대기 중 — 대략 ${job.queue_position}번째` : "대기 중"
    case "starting":
      return "시작하는 중"
    case "running":
      return job.total != null && job.processed != null && job.processed >= job.total ? "반복은 끝났고 결과를 거두는 중이에요" : "학습하는 중"
    case "succeeded":
      return "완료"
    case "failed":
      return "실패"
    case "canceled":
      return "멈춤"
    default:
      return job.status
  }
}

/** 엔진이 센 진행. 둘 중 하나라도 없으면 null — 화면이 만들지 않는다. */
export function progressOf(job: JobBody): { done: number; total: number; percent: number } | null {
  const { processed, total } = job
  if (processed == null || total == null || total <= 0) return null
  const done = Math.min(Math.max(processed, 0), total)
  return { done, total, percent: Math.floor((done / total) * 100) }
}

const VERDICTS: Record<string, string> = {
  passed: "합격 기준을 넘었어요.",
  below_threshold: "합격 기준에 못 미쳤어요.",
  not_set: "합격 기준을 정하지 않고 학습했어요.",
}

export function verdictText(report: TrainRunReport | null): string | null {
  const v = report?.result?.validation_verdict
  return typeof v === "string" && Object.hasOwn(VERDICTS, v) ? VERDICTS[v] : null
}

/** 보고의 지표. 숫자인 것만, 반올림하지 않는다. */
export function metricRows(report: TrainRunReport | null): { name: string; value: string }[] {
  const metrics = report?.result?.metrics
  if (typeof metrics !== "object" || metrics === null || Array.isArray(metrics)) return []
  return Object.entries(metrics).flatMap(([name, value]) => (typeof value === "number" && Number.isFinite(value) ? [{ name, value: String(value) }] : []))
}

export function reportScore(report: TrainRunReport | null): { name: string; value: string } | null {
  const name = report?.result?.primary_metric_name
  const value = report?.result?.primary_metric_value
  return typeof name === "string" && typeof value === "number" && Number.isFinite(value) ? { name, value: String(value) } : null
}

const count = (n: number | null) => (n === null ? NOT_YET : `${n.toLocaleString("ko-KR")}행`)

export function recordRows(s: TrainRunSnapshot): { label: string; value: string }[] {
  return [
    { label: "학습 번호", value: String(s.jobId) },
    { label: "학습 데이터", value: s.datasetName ?? NOT_YET },
    { label: "학습 행 수", value: count(s.trainRows) },
    { label: "시험 행 수", value: count(s.testRows) },
    { label: "만든 사용자", value: s.createdBy ?? NOT_YET },
  ]
}

/** 기존 모델의 점수가 어디서 왔는지: 등록 서비스의 모델 상세 지표(Model.metrics — 0~1 비율 지표는 %로 옮겨 소수 한 자리). */
export type CompareBase = {
  metrics: { name: string; value: number }[]
  /** false 면 지표가 등록되지 않은 모델 — 맞대지 않는다. */
  measured: boolean
  /** 기존 모델의 판 번호. 모르면 null. */
  versionId: number | null
}

export type CompareRow = {
  name: string
  base: string
  now: string
  diff: string
  /** 나아졌나. 같으면 null. */
  better: boolean | null
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)
const signed = (n: number) => (n > 0 ? `+${n}` : String(n))

/**
 * 기존 모델 점수와 이번 학습 점수를 맞댄 줄. 두 쪽에 다 있고 엔진이 방향(클수록 좋음 여부)을 아는 지표만 싣는다.
 * 보고가 다른 판에서 시작했다고 하면(run.base_ai_model_version_id 가 다름) 비워 둔다. 값은 지어내지 않는다.
 * 0~1 비율 지표(정확도 등)는 기존 값이 %(소수 한 자리)라서 양쪽을 % 로 맞추고 차이는 %p 로 쓴다.
 */
export function compareRows(base: CompareBase | null, report: TrainRunReport | null, directions: TrainMetric[]): CompareRow[] {
  if (!base || !base.measured) return []
  const started = report?.run?.base_ai_model_version_id
  if (finite(started) && base.versionId !== null && started !== base.versionId) return []
  const metrics = report?.result?.metrics
  if (typeof metrics !== "object" || metrics === null || Array.isArray(metrics)) return []
  const rows: CompareRow[] = []
  for (const d of directions) {
    const before = base.metrics.find((m) => m.name === d.name)?.value
    const after = (metrics as Record<string, unknown>)[d.name]
    if (!finite(before) || !finite(after)) continue
    const ratio = RATIO_METRICS.has(d.name)
    const now = ratio ? Math.round(after * 1000) / 10 : after
    const diff = ratio ? Math.round((now - before) * 10) / 10 : Number((now - before).toPrecision(6))
    const unit = ratio ? "%" : ""
    rows.push({
      name: d.name,
      base: `${before}${unit}`,
      now: `${now}${unit}`,
      diff: `${signed(diff)}${ratio ? "%p" : ""}`,
      better: diff === 0 ? null : d.higher_is_better ? diff > 0 : diff < 0,
    })
  }
  return rows
}
