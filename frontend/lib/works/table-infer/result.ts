/**
 * 표 모델 결과의 요약 · 오차 · 기준 답 대조 · 파일 줄. 순수 함수.
 * 받은 값(예측 · 정답)은 자르지 않는다. 여기서 셈한 요약 · 지표만 significant 로 줄여 보인다.
 */
import { toCsv } from "./csv"
import type { Row, RunInput } from "./fields"

/** 예측 표 한 쪽의 줄 수. 줄이 많아도 스크롤을 길게 내리지 않게 끊는다. */
export const PAGE_SIZE = 20
/** 화면 표에 올리는 줄 수의 끝. 파일로 받는 결과에는 전부 들어간다. */
export const HEAD_ROWS = 1000

/** 한 쪽이 보이는 줄 범위(1부터, 끝 포함). 쪽은 0부터. */
export function pageRange(page: number, total: number, size = PAGE_SIZE): { from: number; to: number; pages: number; page: number } {
  const pages = Math.max(1, Math.ceil(total / size))
  const at = Math.min(Math.max(page, 0), pages - 1)
  return { from: total === 0 ? 0 : at * size + 1, to: Math.min((at + 1) * size, total), pages, page: at }
}

/** 쪽 단추에 올릴 쪽 번호(0부터). 많으면 처음 · 끝과 지금 곁만 두고 사이는 null(…). */
export function pageButtons(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i)
  const keep = new Set([0, pages - 1, page - 1, page, page + 1])
  const out: (number | null)[] = []
  for (let i = 0; i < pages; i++) {
    if (keep.has(i)) out.push(i)
    else if (out[out.length - 1] !== null) out.push(null)
  }
  return out
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)

/**
 * 예측 하나하나가 같은 이름의 사전({"A1523": 1.2})이고 값이 모두 맨 값이면, 그 이름들을 칸으로 편다.
 * 화면 · 파일에는 이름을 칸 머리에, 값만 칸에 둔다. 사전이 아니거나 이름이 줄마다 다르면 null(받은 그대로 보인다).
 */
export function predictionKeys(predictions: unknown[]): string[] | null {
  if (predictions.length === 0) return null
  const plain = (v: unknown): v is Row => v !== null && typeof v === "object" && !Array.isArray(v)
  const first = predictions[0]
  if (!plain(first)) return null
  const keys = Object.keys(first)
  if (keys.length === 0) return null
  const same = predictions.every((p) => plain(p) && Object.keys(p).length === keys.length && keys.every((k) => k in p && (p[k] === null || typeof p[k] !== "object")))
  return same ? keys : null
}

/** 요약 · 분포 · 오차에 쓸 값. 이름이 하나뿐인 사전이면 그 값만, 아니면 받은 그대로. */
export function predictionScalars(predictions: unknown[]): unknown[] {
  const keys = predictionKeys(predictions)
  return keys && keys.length === 1 ? predictions.map((p) => (p as Row)[keys[0]]) : predictions
}

/** 결과 파일 · 표의 정답과 맞댈 출력. 출력이 하나면 그것, 여럿이면 정답 이름과 정확히 같은 출력이 꼭 하나일 때만(엔진의 정답 열 규칙과 같다). */
export function answerColumnOf(outputs: readonly { name: string }[], target: string | null | undefined): string | null {
  if (outputs.length === 1) return outputs[0].name
  const hit = target ? outputs.filter((o) => o.name === target) : []
  return hit.length === 1 ? hit[0].name : null
}

/** 정답과 맞댈 예측 값. 예측이 이름 붙은 사전이면 정답 열의 값만 꺼낸다(요약 · 분포는 predictionScalars 그대로). */
export function answerValues(predictions: unknown[], column: string | null): unknown[] {
  const scalars = predictionScalars(predictions)
  return predictions.map((p, i) => (column !== null && p !== null && typeof p === "object" && Object.hasOwn(p, column) ? (p as Row)[column] : scalars[i]))
}

export type MatchStats = { withAnswer: number; matched: number }

/** 분류: 라벨이 같은 줄 수. 1 · "1" · 1.0 은 같은 라벨. 빈 정답과 맨 값이 아닌 예측은 뺀다. 맞댈 줄이 없으면 null. */
export function matchStats(predictions: unknown[], answers: unknown[] | null): MatchStats | null {
  if (!answers) return null
  let n = 0
  let matched = 0
  predictions.forEach((predicted, i) => {
    const actual = String(answers[i] ?? "").trim()
    if (actual === "" || !["string", "number", "boolean"].includes(typeof predicted)) return
    n += 1
    if (sameInput(String(predicted).trim(), actual)) matched += 1
  })
  return n === 0 ? null : { withAnswer: n, matched }
}

export type Summary = { count: number; mean: number | null; min: number | null; max: number | null }

/** number 형만 센다. */
export function summarize(values: unknown[]): Summary {
  const nums = values.filter(isNum)
  if (nums.length === 0) return { count: 0, mean: null, min: null, max: null }
  let sum = 0
  let min = nums[0]
  let max = nums[0]
  for (const n of nums) {
    sum += n
    if (n < min) min = n
    if (n > max) max = n
  }
  return { count: nums.length, mean: sum / nums.length, min, max }
}

export type ValueCount = { value: string; count: number }

/** 이보다 종류가 많으면 분류 라벨로 보지 않는다. */
const MAX_LABELS = 20

/** 분류: 라벨마다 줄 수. 1 · "1" · 1.0 은 같은 라벨(정답 비교와 같은 규칙). 소수(확률) · 맨 값이 아닌 예측이 섞였거나 종류가 너무 많으면 null. */
export function labelCounts(predictions: unknown[]): ValueCount[] | null {
  const counts = new Map<string, number>()
  for (const p of predictions) {
    if (!["string", "number", "boolean"].includes(typeof p)) return null
    const n = asNumber(p)
    if (n !== null && !Number.isInteger(n)) return null
    const value = n !== null ? String(n) : String(p).trim()
    counts.set(value, (counts.get(value) ?? 0) + 1)
    if (counts.size > MAX_LABELS) return null
  }
  return counts.size === 0 ? null : [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => a.value.localeCompare(b.value, "ko", { numeric: true }))
}

export type ErrorStats = { withAnswer: number; mae: number; rmse: number; maxAbs: number }

/** 정답은 CSV 글이라 Number() 로 읽는다. 빈 글 · 못 읽는 글 · 숫자가 아닌 예측은 뺀다. 맞댈 줄이 없으면 null. */
export function errorStats(predictions: unknown[], answers: unknown[] | null): ErrorStats | null {
  if (!answers) return null
  let n = 0
  let abs = 0
  let sq = 0
  let maxAbs = 0
  predictions.forEach((predicted, i) => {
    const raw = answers[i]
    const actual = isNum(raw) ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : Number.NaN
    if (!isNum(predicted) || !Number.isFinite(actual)) return
    const e = Math.abs(predicted - actual)
    n += 1
    abs += e
    sq += e * e
    if (e > maxAbs) maxAbs = e
  })
  return n === 0 ? null : { withAnswer: n, mae: abs / n, rmse: Math.sqrt(sq / n), maxAbs }
}

/** 유효 숫자 6개. 0 끝자리는 뗀다. */
export function significant(x: number): string {
  return Number.isFinite(x) ? String(Number(x.toPrecision(6))) : String(x)
}

export type Bin = { from: number; to: number; count: number }

/** 같은 폭 칸. 최댓값은 마지막 칸에 든다. 값이 모두 같으면 칸 하나, 숫자가 없으면 칸 없음. */
export function histogram(values: unknown[], bins = 10): Bin[] {
  const nums = values.filter(isNum)
  const { min, max } = summarize(nums)
  if (min === null || max === null) return []
  if (min === max) return [{ from: min, to: max, count: nums.length }]
  const width = (max - min) / bins
  const out: Bin[] = Array.from({ length: bins }, (_, i) => ({ from: min + i * width, to: i === bins - 1 ? max : min + (i + 1) * width, count: 0 }))
  for (const n of nums) out[Math.min(Math.floor((n - min) / width), bins - 1)].count += 1
  return out
}

export function durationText(ms: number | null): string {
  if (ms === null) return "처리 시간 아직 없음"
  return ms < 100 ? `처리 시간 ${Math.round(ms)}ms` : `처리 시간 ${(ms / 1000).toFixed(1)}초`
}

const RTOL = 1e-6
const ATOL = 1e-9

const asNumber = (v: unknown): number | null => {
  if (isNum(v)) return v
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v)
  return null
}

function sameInput(a: unknown, b: unknown): boolean {
  const x = asNumber(a)
  const y = asNumber(b)
  if (x !== null && y !== null) return x === y
  return String(a ?? "") === String(b ?? "")
}

/** 답 하나를 잎 목록으로 편다. 값 하나짜리 사전과 맨 값은 같은 잎이 된다. */
function leaves(v: unknown): unknown[] {
  if (Array.isArray(v)) return v.flatMap(leaves)
  if (v !== null && typeof v === "object") {
    const o = v as Row
    return Object.keys(o)
      .sort()
      .flatMap((k) => leaves(o[k]))
  }
  return [v]
}

function sameLeaf(a: unknown, b: unknown): boolean {
  if (isNum(a) && isNum(b)) {
    if (Number.isInteger(a) && Number.isInteger(b)) return a === b
    return Math.abs(a - b) <= ATOL + RTOL * Math.abs(b)
  }
  return a === b
}

export type AnswerCheck = "off" | "same" | "differs" | null

/** 보낸 입력이 기준 입력과 같고 기준 답이 있을 때만 맞댄다. 다른 값을 넣었으면 null. */
export function answerCheckOf(
  enabled: boolean,
  baseline: { rows: Row[]; answers: unknown[] | null } | null,
  sent: Row[],
  predictions: unknown[],
): AnswerCheck {
  const expected = baseline?.answers
  if (!enabled || !baseline || !expected) return "off"
  const ref = baseline.rows
  if (ref.length === 0 || sent.length !== ref.length || expected.length !== ref.length || predictions.length !== ref.length) return null
  if (!ref.every((row, i) => Object.keys(row).every((k) => sameInput(sent[i]?.[k], row[k])))) return null
  const same = expected.every((want, i) => {
    const a = leaves(predictions[i])
    const b = leaves(want)
    return a.length === b.length && a.every((x, j) => sameLeaf(x, b[j]))
  })
  return same ? "same" : "differs"
}

export type ResultTable = { headers: string[]; rows: unknown[][] }

/** 입력 칸 · 예측 · (있으면) 정답을 한 표로. CSV 와 엑셀이 같은 표를 쓴다. */
export function resultTable(names: string[], input: Pick<RunInput, "rows" | "answers">, predictions: unknown[]): ResultTable {
  const { rows, answers } = input
  const keys = predictionKeys(predictions)
  return {
    headers: [...names, ...(keys ? keys.map((k) => `예측 ${k}`) : ["예측"]), ...(answers ? ["정답"] : [])],
    rows: predictions.map((p, i) => [...names.map((n) => rows[i]?.[n]), ...(keys ? keys.map((k) => (p as Row)[k]) : [p]), ...(answers ? [answers[i]] : [])]),
  }
}

export function resultCsv(names: string[], input: Pick<RunInput, "rows" | "answers">, predictions: unknown[]): string {
  const { headers, rows } = resultTable(names, input, predictions)
  return toCsv(headers, rows)
}
