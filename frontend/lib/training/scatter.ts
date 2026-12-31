// 실제 대 예측 흩뿌림 그림의 좌표. 순수 함수. 두 축이 같은 범위(실제 · 예측 값을 모두 덮는 구간)라서 y = x 선이 정확히 대각선이다.
import { tickText } from "./curve"
import type { TrainAnalysis } from "./analysis"

export const SCATTER = { size: 400, left: 56, right: 16, top: 16, bottom: 56 } as const

export type Scatter = {
  /** 그릴 점(실제 · 예측이 모두 숫자인 줄). */
  dots: { x: number; y: number }[]
  /** y = x 선의 두 끝. */
  diagonal: { x1: number; y1: number; x2: number; y2: number }
  xTicks: { x: number; label: string }[]
  yTicks: { y: number; label: string }[]
}

/** 회귀의 남은 줄 모두 → 그림 좌표. 회귀가 아니거나 그릴 줄이 없으면 null. 줄을 고르거나 줄이지 않는다. */
export function scatterOf(a: TrainAnalysis | null): Scatter | null {
  if (!a || a.kind !== "regression" || !a.test) return null
  const pairs = a.test.rows.flatMap((r) => (typeof r.actual === "number" && typeof r.predicted === "number" ? [[r.actual, r.predicted] as const] : []))
  if (pairs.length === 0) return null
  let lo = Infinity
  let hi = -Infinity
  for (const [x, y] of pairs) {
    lo = Math.min(lo, x, y)
    hi = Math.max(hi, x, y)
  }
  const span = hi - lo || 1
  const { size, left, right, top, bottom } = SCATTER
  const px = (v: number) => left + ((v - lo) / span) * (size - left - right)
  const py = (v: number) => top + (1 - (v - lo) / span) * (size - top - bottom)
  const round = (n: number) => Math.round(n * 10) / 10
  const ticks = [0, 1, 2, 3, 4].map((k) => lo + (span * k) / 4)
  return {
    dots: pairs.map(([x, y]) => ({ x: round(px(x)), y: round(py(y)) })),
    diagonal: { x1: round(px(lo)), y1: round(py(lo)), x2: round(px(hi)), y2: round(py(hi)) },
    xTicks: ticks.map((v) => ({ x: px(v), label: tickText(v) })),
    yTicks: ticks.map((v) => ({ y: py(v), label: tickText(v) })),
  }
}

/** 크게 틀린 순으로 줄을 잘랐다는 말. 자르지 않았으면 null. */
export function cutLine(a: TrainAnalysis | null): string | null {
  const t = a?.test
  return t && t.cut === "largest_error" ? `평가 ${t.rowsTotal.toLocaleString("ko-KR")}줄 중 크게 틀린 순 ${t.rowsKept.toLocaleString("ko-KR")}줄만 보여요` : null
}
