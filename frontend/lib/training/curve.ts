// 학습 오차 곡선 — 학습 컨테이너 로그 줄에서 CatBoost 가 찍는 한 가지 꼴만 읽는다. 순수 함수(React · fetch 를 모른다).
// 줄 꼴: 「0:\tlearn: 0.0236950\ttotal: 50.9ms\tremaining: 50.8s」. 다른 알고리즘의 줄 · 맞지 않는 줄은 읽지 않는다 — 곡선을 지어내지 않는다.

export type CurvePoint = { iteration: number; value: number }

const LINE = /^(\d+):\s+learn:\s+(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)(?:\s|$)/

/**
 * 줄 → 점. 맞는 줄이 하나도 없으면 null. 같은 반복 번호가 또 나오면(다시 시도) 나중 값을 쓰고, 반복 번호 순으로 돌려준다.
 * 줄 앞의 순번 · 시각은 이 함수가 보지 않는다 — 줄 본문만 받는다.
 */
export function curveOf(lines: readonly string[]): CurvePoint[] | null {
  const byIteration = new Map<number, number>()
  for (const line of lines) {
    const m = LINE.exec(line)
    if (!m) continue
    const iteration = Number(m[1])
    const value = Number(m[2])
    if (Number.isSafeInteger(iteration) && Number.isFinite(value)) byIteration.set(iteration, value)
  }
  if (byIteration.size === 0) return null
  return [...byIteration.entries()].sort((a, b) => a[0] - b[0]).map(([iteration, value]) => ({ iteration, value }))
}

/** 곡선을 그릴 만한가: 점이 둘 이상. */
export const drawable = (points: CurvePoint[] | null): points is CurvePoint[] => points !== null && points.length >= 2

// ---- 그림 틀 ------------------------------------------------------------------

export const CHART = { width: 480, height: 240, left: 64, right: 16, top: 16, bottom: 44 } as const

/** 눈금 글자: 3자리 유효숫자. 1 이상이면 소수 둘째 자리까지. */
export function tickText(v: number): string {
  if (v === 0) return "0"
  return Math.abs(v) >= 1 ? String(Number(v.toFixed(2))) : String(Number(v.toPrecision(3)))
}

export type Chart = {
  path: string
  dots: { x: number; y: number; iteration: number; value: number }[]
  /** 검증 곡선. 없으면 null(그림에 선이 하나뿐). */
  validPath: string | null
  validDots: { x: number; y: number; iteration: number; value: number }[]
  xTicks: { x: number; label: string }[]
  yTicks: { y: number; label: string }[]
}

/**
 * 점 → 그림 좌표 · 눈금. 세로축은 0(또는 가장 작은 값)부터 가장 큰 값까지. 학습 점이 둘보다 적으면 null.
 * 검증 곡선(valid)이 그릴 만하면 같은 눈금 위에 두 번째 선으로 얹는다 — 두 선의 범위를 함께 덮는다.
 */
export function chartOf(points: CurvePoint[] | null, valid: CurvePoint[] | null = null): Chart | null {
  if (!drawable(points)) return null
  const second = drawable(valid) ? valid : null
  const { width, height, left, right, top, bottom } = CHART
  const all = second ? [...points, ...second] : points
  const x0 = Math.min(...all.map((p) => p.iteration))
  const x1 = Math.max(...all.map((p) => p.iteration))
  const values = all.map((p) => p.value)
  const lo = Math.min(0, ...values)
  const hi = Math.max(...values)
  const spanX = x1 - x0 || 1
  const spanY = hi - lo || 1
  const px = (i: number) => left + ((i - x0) / spanX) * (width - left - right)
  const py = (v: number) => top + (1 - (v - lo) / spanY) * (height - top - bottom)
  const place = (list: CurvePoint[]) => list.map((p) => ({ x: px(p.iteration), y: py(p.value), iteration: p.iteration, value: p.value }))
  const round = (n: number) => Math.round(n * 10) / 10
  const draw = (list: { x: number; y: number }[]) => list.map((d, i) => `${i === 0 ? "M" : "L"}${round(d.x)} ${round(d.y)}`).join(" ")
  const dots = place(points)
  const validDots = second ? place(second) : []
  return {
    path: draw(dots),
    dots,
    validPath: second ? draw(validDots) : null,
    validDots,
    xTicks: [0, 1, 2, 3, 4].map((k) => {
      const i = Math.round(x0 + (spanX * k) / 4)
      return { x: px(i), label: String(i) }
    }),
    yTicks: [0, 1, 2, 3].map((k) => {
      const v = lo + (spanY * k) / 3
      return { y: py(v), label: tickText(v) }
    }),
  }
}
