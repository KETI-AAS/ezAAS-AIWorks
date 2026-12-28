// 학습 한 번의 분석 파일(엔진 GET /train-runs/{번호}/artifacts/analysis, 판 1) → 화면 꼴. 순수 함수(React · fetch · 환경값을 모른다).
// 엔진의 영어 글 · 코드는 이 파일에서 걸러 낸다: 문제 종류는 두 갈래로, 중요도 계산 방식은 우리말 이름으로 바꾸고, 모르는 것은 비운다.
// 열 이름은 파일에 적힌 그대로다(데이터의 이름이지 엔진 코드가 아니다). 값을 지어내거나 고르지 않는다 — 읽지 못한 칸은 null.
import { fixed4, type CompareRow } from "@/lib/works/train/run-view"

import type { CurvePoint } from "./curve"

const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)

export type Cell = number | string | null
export type ImportanceItem = { name: string; value: number }
export type TestRow = { i: number; actual: Cell; predicted: Cell; inputs: Cell[] }
export type TrainAnalysis = {
  /** 회귀 · 분류. 모르는 종류는 null — 그림을 고르지 않는다. */
  kind: "regression" | "classification" | null
  importance: ImportanceItem[] | null
  /** 우리말 이름. 모르는 방식은 null(영어 이름을 그대로 내지 않는다). */
  importanceMethod: string | null
  /** 학습 · 검증 오차 곡선. 점이 둘보다 적으면 그 줄은 null. */
  curves: { train: CurvePoint[] | null; valid: CurvePoint[] | null } | null
  test: { rowsTotal: number; rowsKept: number; cut: "largest_error" | null; columns: string[]; rows: TestRow[] } | null
  /** 정답이 0 인 줄을 뺀 평균 절대 백분율 오차(%). 못 구했으면 null. */
  mape: number | null
  mapeSkippedZeroRows: number
}

/** 읽을 분석 파일 상한(바이트). 서버 읽기가 쓴다. */
export const MAX_ANALYSIS_BYTES = 32_000_000

/** 변수 중요도를 계산한 방식 → 우리말. 표에 없는 방식은 이름을 내지 않는다. */
export const IMPORTANCE_METHOD_LABELS: Record<string, string> = {
  PredictionValuesChange: "예측값 변화량",
  gain: "분할 이득",
  impurity_decrease: "불순도 감소",
}

const methodLabel = (v: unknown): string | null => (typeof v === "string" && Object.hasOwn(IMPORTANCE_METHOD_LABELS, v) ? IMPORTANCE_METHOD_LABELS[v] : null)

function kindOf(v: unknown): TrainAnalysis["kind"] {
  if (v === "regression") return "regression"
  return typeof v === "string" && v.endsWith("classification") ? "classification" : null
}

function importanceOf(v: unknown): ImportanceItem[] | null {
  if (!Array.isArray(v)) return null
  const items = v.flatMap((x): ImportanceItem[] => {
    const r = rec(x)
    return r && typeof r.name === "string" && r.name !== "" && finite(r.value) ? [{ name: r.name, value: r.value }] : []
  })
  return items.length > 0 ? items : null
}

function pointsOf(v: unknown): CurvePoint[] | null {
  if (!Array.isArray(v)) return null
  const byIteration = new Map<number, number>()
  for (const p of v) if (Array.isArray(p) && Number.isSafeInteger(p[0]) && finite(p[1])) byIteration.set(p[0], p[1])
  if (byIteration.size < 2) return null
  return [...byIteration.entries()].sort((a, b) => a[0] - b[0]).map(([iteration, value]) => ({ iteration, value }))
}

const cell = (v: unknown): Cell => (finite(v) || typeof v === "string" ? v : null)

function testOf(v: unknown): TrainAnalysis["test"] {
  const t = rec(v)
  if (!t || !Array.isArray(t.rows) || !Array.isArray(t.columns)) return null
  const columns = t.columns.filter((c): c is string => typeof c === "string")
  if (columns.length !== t.columns.length) return null
  const rows = t.rows.flatMap((x): TestRow[] => {
    const r = rec(x)
    if (!r || !finite(r.i) || !Array.isArray(r.inputs)) return []
    return [{ i: r.i, actual: cell(r.actual), predicted: cell(r.predicted), inputs: r.inputs.map(cell) }]
  })
  const rowsKept = finite(t.rows_kept) ? t.rows_kept : rows.length
  const rowsTotal = finite(t.rows_total) ? t.rows_total : rowsKept
  return { rowsTotal, rowsKept, cut: t.cut === "largest_error" ? "largest_error" : null, columns, rows }
}

/** 분석 파일 본문 → 화면 꼴. 판이 1 이 아니거나 꼴이 아니면 null. */
export function analysisOf(raw: unknown): TrainAnalysis | null {
  const b = rec(raw)
  if (!b || b.version !== 1) return null
  const curves = rec(b.curves)
  const extra = rec(b.extra_metrics)
  const skipped = extra?.mape_skipped_zero_rows
  return {
    kind: kindOf(b.problem_type),
    importance: importanceOf(b.feature_importance),
    importanceMethod: methodLabel(b.importance_method),
    curves: curves ? { train: pointsOf(curves.train), valid: pointsOf(curves.valid) } : null,
    test: testOf(b.test),
    mape: finite(extra?.mape) ? (extra.mape as number) : null,
    mapeSkippedZeroRows: typeof skipped === "number" && Number.isSafeInteger(skipped) && skipped > 0 ? skipped : 0,
  }
}

// ---- 화면 서버 길 ---------------------------------------------------------------

/** 화면 서버 길의 주소. 브라우저는 엔진이 아니라 이 주소만 부른다. */
export const analysisUrl = (id: number) => `/api/training/runs/${id}/analysis`

/** 화면 서버 길에서 분석을 받는다. 못 받으면 null — 값을 짐작하지 않는다. */
export async function requestAnalysis(ask: typeof fetch, id: number): Promise<TrainAnalysis | null> {
  try {
    const res = await ask(analysisUrl(id), { cache: "no-store" })
    if (!res.ok) return null
    return analysisFromRoute(await res.json())
  } catch {
    return null
  }
}

/** 화면 서버 길이 돌려주는 꼴({ analysis }) 그대로의 값 → 화면 꼴. 서버가 이미 걸러 준 값을 한 번 더 확인만 한다. */
function analysisFromRoute(body: unknown): TrainAnalysis | null {
  const a = rec(rec(body)?.analysis)
  return a && Object.hasOwn(a, "importanceMethod") && Object.hasOwn(a, "mapeSkippedZeroRows") ? (a as unknown as TrainAnalysis) : null
}

// ---- 크게 틀린 줄 -----------------------------------------------------------------

export const TOP_ERROR_ROWS = 20

export type ErrorRow = { rank: number; actual: string; predicted: string; diff: string; inputs: string[] }

/** 칸의 보이는 글: 숫자는 소수 넷째 자리, 글은 그대로, 비었으면 「—」. */
export const cellText = (c: Cell): string => (typeof c === "number" ? fixed4(c) : c === null ? "—" : c)

/** 회귀 줄 중 |실제 − 예측| 이 큰 순 위 20줄. 실제 · 예측이 숫자가 아닌 줄은 센 적이 없다. 같으면 파일 순서. 회귀가 아니면 null. */
export function topErrors(a: TrainAnalysis | null): { columns: string[]; rows: ErrorRow[] } | null {
  if (!a || a.kind !== "regression" || !a.test) return null
  const scored = a.test.rows.flatMap((r, order) => (typeof r.actual === "number" && typeof r.predicted === "number" ? [{ r, order, gap: Math.abs(r.actual - r.predicted) }] : []))
  if (scored.length === 0) return null
  scored.sort((x, y) => y.gap - x.gap || x.order - y.order)
  return {
    columns: a.test.columns,
    rows: scored.slice(0, TOP_ERROR_ROWS).map(({ r, gap }, k) => ({
      rank: k + 1,
      actual: cellText(r.actual),
      predicted: cellText(r.predicted),
      diff: fixed4(gap),
      inputs: a.test!.columns.map((_, c) => cellText(r.inputs[c] ?? null)),
    })),
  }
}

// ---- 곡선 ------------------------------------------------------------------------

/** 분석에 곡선이 있으면 그것을(학습 · 검증), 없으면 로그에서 읽은 학습 곡선만. 분석의 학습 곡선이 비면 로그 쪽 학습 곡선을 쓴다. */
export function curvesOf(a: TrainAnalysis | null, fromLog: CurvePoint[] | null): { train: CurvePoint[] | null; valid: CurvePoint[] | null } {
  return { train: a?.curves?.train ?? fromLog, valid: a?.curves?.valid ?? null }
}

// ---- MAPE ------------------------------------------------------------------------

export const MAPE_LABEL = "MAPE (평균 절대 백분율 오차)"

/** 소수 한 자리 %. */
export const percentText = (n: number): string => `${n.toFixed(1)}%`

export const mapeSkippedNote = (n: number): string => `정답이 0 인 ${n.toLocaleString("ko-KR")}줄은 빼고 셌어요`

// ---- 분류: 실제 × 예측 개수 --------------------------------------------------------

/** 한 표에 둘 수 있는 가장 많은 갈래. 넘으면 표를 그리지 않는다. */
export const MAX_CONFUSION_CLASSES = 12

export type Confusion = { labels: string[]; counts: number[][] }

/** 분류의 실제 × 예측 개수. 줄을 잘라 낸 경우(cut) · 갈래가 너무 많은 경우 · 줄이 없는 경우는 null — 잘린 줄로 개수를 세지 않는다. */
export function confusionOf(a: TrainAnalysis | null): Confusion | null {
  if (!a || a.kind !== "classification" || !a.test || a.test.cut !== null || a.test.rows.length === 0) return null
  const name = (c: Cell) => (typeof c === "number" ? String(c) : (c ?? "—"))
  const labels = [...new Set(a.test.rows.flatMap((r) => [name(r.actual), name(r.predicted)]))].sort((x, y) => x.localeCompare(y, "ko", { numeric: true }))
  if (labels.length > MAX_CONFUSION_CLASSES) return null
  const at = new Map(labels.map((l, i) => [l, i]))
  const counts = labels.map(() => labels.map(() => 0))
  for (const r of a.test.rows) counts[at.get(name(r.actual))!][at.get(name(r.predicted))!] += 1
  return { labels, counts }
}

/**
 * 지표 표에 더할 MAPE 줄. 값(mape)은 이미 % 다. 못 구했으면 null(줄을 그리지 않는다). 엔진 지표에 이미 mape 가 있으면 두 번 보이지 않게 null.
 * 기존 모델 · 차이 칸은 「—」 — 기존 모델에는 이 값이 없다.
 */
export function mapeRow(a: TrainAnalysis | null, reportHasMape: boolean): CompareRow | null {
  if (!a || a.mape === null || reportHasMape) return null
  return { name: "mape", label: MAPE_LABEL, base: "—", now: percentText(a.mape), diff: "—", better: null, word: null, hasBase: false, baseTitle: "", nowTitle: String(a.mape), diffTitle: "" }
}
