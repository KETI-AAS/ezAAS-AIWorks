// 회귀 결과의 요약 · 오차 · 분포를 셈하는 순수 모듈. React 없음.
// 받은 값(예측 · 정답 · 줄별 오차)은 자르지 않고 화면이 그대로 보인다. 여기서 셈한 요약 · 지표만 significant 로 줄여 보인다.

export type Summary = { count: number; mean: number | null; min: number | null; max: number | null; nonNumeric: number }

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)

// number 형만 센다. 숫자로 읽히는 글("12")은 숫자가 아니라서 nonNumeric 으로 센다.
export function summarize(values: unknown[]): Summary {
  const nums = values.filter(isNum)
  const nonNumeric = values.length - nums.length
  if (nums.length === 0) return { count: 0, mean: null, min: null, max: null, nonNumeric }
  let sum = 0
  let min = nums[0]
  let max = nums[0]
  for (const n of nums) {
    sum += n
    if (n < min) min = n
    if (n > max) max = n
  }
  return { count: nums.length, mean: sum / nums.length, min, max, nonNumeric }
}

export type ErrorStats = { withAnswer: number; mae: number | null; rmse: number | null; maxAbs: number | null }

// 정답은 CSV 글이라 Number() 로 읽는다. 빈 글 · 공백 · 못 읽는 글은 뺀다.
function readActual(v: unknown): number | null {
  if (isNum(v)) return v
  if (typeof v !== "string" || v.trim() === "") return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

// 오차 = 예측 − 정답. 예측이 숫자가 아니거나 정답이 없는 줄은 뺀다.
export function errorStats(pairs: { predicted: unknown; actual: unknown }[]): ErrorStats {
  let n = 0
  let abs = 0
  let sq = 0
  let maxAbs = 0
  for (const p of pairs) {
    const actual = readActual(p.actual)
    if (!isNum(p.predicted) || actual === null) continue
    const e = Math.abs(p.predicted - actual)
    n += 1
    abs += e
    sq += e * e
    if (e > maxAbs) maxAbs = e
  }
  if (n === 0) return { withAnswer: 0, mae: null, rmse: null, maxAbs: null }
  return { withAnswer: n, mae: abs / n, rmse: Math.sqrt(sq / n), maxAbs }
}

// 유효 숫자 digits 개로 보이는 글. 0 끝자리는 떼어 낸다(72.1000 → 72.1).
export function significant(x: number, digits = 6): string {
  if (!Number.isFinite(x)) return String(x)
  return String(Number(x.toPrecision(digits)))
}

export type Bin = { from: number; to: number; count: number }

// 같은 폭 칸 bins 개. 최댓값은 마지막 칸에 든다. 값이 모두 같으면 칸 하나, 비면 칸 없음.
export function histogram(values: number[], bins = 10): Bin[] {
  const nums = values.filter(isNum)
  if (nums.length === 0 || bins < 1) return []
  let lo = nums[0]
  let hi = nums[0]
  for (const n of nums) {
    if (n < lo) lo = n
    if (n > hi) hi = n
  }
  if (lo === hi) return [{ from: lo, to: hi, count: nums.length }]
  const width = (hi - lo) / bins
  const out: Bin[] = Array.from({ length: bins }, (_, i) => ({ from: lo + i * width, to: i === bins - 1 ? hi : lo + (i + 1) * width, count: 0 }))
  for (const n of nums) out[Math.min(Math.floor((n - lo) / width), bins - 1)].count += 1
  return out
}
