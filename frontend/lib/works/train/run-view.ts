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

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)

/** 지표 숫자는 소수 넷째 자리까지 보인다. 온전한 값은 title(마우스를 올리면 뜨는 글)에 넣는다. 반올림해서 -0.0000 이 되면 부호를 뗀다. */
export const fixed4 = (n: number): string => {
  const s = n.toFixed(4)
  return /^-0\.0+$/.test(s) ? s.slice(1) : s
}

/** 지표 이름 → 기술 이름 + 우리말. 모르는 이름은 받은 그대로. */
const METRIC_LABELS: Record<string, string> = {
  rmse: "RMSE (평균 제곱근 오차)",
  mae: "MAE (평균 절대 오차)",
  mse: "MSE (평균 제곱 오차)",
  mape: "MAPE (평균 절대 비율 오차)",
  r2: "R² (결정 계수)",
  accuracy: "Accuracy (정확도)",
  precision: "Precision (정밀도)",
  recall: "Recall (재현율)",
  f1: "F1 (F1 점수)",
  roc_auc: "ROC AUC (곡선 아래 면적)",
  auc: "AUC (곡선 아래 면적)",
}
/** 지표 하나의 보이는 값. 0~1 비율 지표(정확도 · 정밀도 · 재현율 · F1 등)는 % 소수 한 자리, 나머지(오차 · 결정 계수)는 소수 넷째 자리. */
export const metricValue = (name: string, n: number): string => {
  if (!RATIO_METRICS.has(name)) return fixed4(n)
  const s = (Math.round(n * 1000) / 10).toFixed(1)
  return `${s === "-0.0" ? "0.0" : s}%`
}

export const metricLabel = (name: string): string => (Object.hasOwn(METRIC_LABELS, name.toLowerCase()) ? METRIC_LABELS[name.toLowerCase()] : name)

export type MetricCell = { name: string; label: string; value: string; full: string }
const cell = (name: string, n: number): MetricCell => ({ name, label: metricLabel(name), value: metricValue(name, n), full: String(n) })

/** 보고의 지표. 숫자인 것만 · 소수 넷째 자리까지(온전한 값은 full). */
export function metricRows(report: TrainRunReport | null): MetricCell[] {
  const metrics = report?.result?.metrics
  if (typeof metrics !== "object" || metrics === null || Array.isArray(metrics)) return []
  return Object.entries(metrics).flatMap(([name, value]) => (finite(value) ? [cell(name, value)] : []))
}

export function reportScore(report: TrainRunReport | null): MetricCell | null {
  const name = report?.result?.primary_metric_name
  const value = report?.result?.primary_metric_value
  return typeof name === "string" && finite(value) ? cell(name, value) : null
}

/** 평가 점수 r2 가 0 보다 작으면 true — 평균값만 답하는 것보다 못했다는 뜻이다(r2 의 정의). 까닭은 말하지 않는다. */
export function negativeR2(report: TrainRunReport | null): boolean {
  const metrics = report?.result?.metrics
  if (typeof metrics !== "object" || metrics === null || Array.isArray(metrics)) return false
  const v = (metrics as Record<string, unknown>).r2
  return finite(v) && v < 0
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
  /** 엔진이 준 기술 이름(맞대는 열쇠). */
  name: string
  /** 화면에 쓰는 이름 — 기술 이름 + 우리말. */
  label: string
  /** 기존 모델 점수. 기존 값이 없으면 「—」. */
  base: string
  now: string
  /** 차이. 기존 값이 없으면 「—」. */
  diff: string
  /** 나아졌나. 같거나 방향을 모르면 null. */
  better: boolean | null
  /** 「나아졌어요」 · 「나빠졌어요」 · 「같아요」. 기존 값이 없거나 방향을 모르면 null. */
  word: string | null
  hasBase: boolean
  /** 마우스를 올리면 뜨는 온전한 값. */
  baseTitle: string
  nowTitle: string
  diffTitle: string
}

const NO_VALUE = "—"

/**
 * 엔진이 돌려준 모든 지표의 줄. 기존 모델 점수가 있는 지표는 맞대고(차이 · 나아짐 여부), 없는 지표는 기존 모델 · 차이를 「—」 로 둔다.
 * 기존 모델 점수가 쓸 수 없는 경우(점수 없는 모델 · 보고가 다른 판에서 시작) 모든 줄이 「—」 이다. 값은 지어내지 않는다.
 * 0~1 비율 지표(정확도 등)는 % 소수 한 자리로 보인다 — 기존 값은 % 로 등록돼 있고, 엔진 값(0~1)은 100 을 곱해 맞춘다. 차이는 %p.
 * 나머지 지표는 소수 넷째 자리.
 */
export function compareRows(base: CompareBase | null, report: TrainRunReport | null, directions: TrainMetric[]): CompareRow[] {
  const metrics = report?.result?.metrics
  if (typeof metrics !== "object" || metrics === null || Array.isArray(metrics)) return []
  const started = report?.run?.base_ai_model_version_id
  const usable = base !== null && base.measured && !(finite(started) && base.versionId !== null && started !== base.versionId)
  return Object.entries(metrics).flatMap(([name, after]): CompareRow[] => {
    if (!finite(after)) return []
    const registered = usable ? base.metrics.find((m) => m.name === name)?.value : undefined
    const row = { name, label: metricLabel(name), now: metricValue(name, after), nowTitle: String(after) }
    if (!finite(registered)) return [{ ...row, base: NO_VALUE, diff: NO_VALUE, better: null, word: null, hasBase: false, baseTitle: "", diffTitle: "" }]
    const ratio = RATIO_METRICS.has(name)
    const before = ratio ? registered / 100 : registered
    // 부동소수 찌꺼기(0.0073000000000000004)를 걷어 낸다. 비율 지표의 차이는 %p(한 자리)로 본다.
    const delta = ratio ? Math.round((after * 100 - registered) * 10) / 10 : Number((after - before).toPrecision(6))
    const dir = directions.find((d) => d.name === name)
    const better = delta === 0 || !dir ? null : dir.higher_is_better ? delta > 0 : delta < 0
    return [
      {
        ...row,
        base: ratio ? `${registered.toFixed(1)}%` : fixed4(before),
        diff: ratio ? `${delta > 0 ? "+" : ""}${delta.toFixed(1)}%p` : `${delta > 0 ? "+" : ""}${fixed4(delta)}`,
        better,
        word: delta === 0 ? "같아요" : dir ? (better ? "나아졌어요" : "나빠졌어요") : null,
        hasBase: true,
        baseTitle: ratio ? `${registered}% (등록된 값)` : String(registered),
        diffTitle: `${delta > 0 ? "+" : ""}${delta}`,
      },
    ]
  })
}
