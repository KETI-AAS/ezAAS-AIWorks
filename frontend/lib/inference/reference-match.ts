// 「등록 때 기준 답과 같음」(0255). 순수 함수, React 없음.
// 보낸 입력이 묶음의 기준 입력과 줄마다 같고, 그 묶음에 기준 답이 있을 때만 모델의 답을 기준 답과 맞댄다.
// 값 비교는 엔진 출력 대조와 같은 뜻 — 정수 · 글은 같아야 하고, 소수는 허용 오차(상대 1e-6 · 절대 1e-9) 안이면 같다.

export type ReferenceMatch = "same" | "differs"

const RTOL = 1e-6
const ATOL = 1e-9

const asNumber = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v)
  return null
}

// 입력 칸 하나: 화면 칸은 글로, 기준 입력은 숫자로 올 수 있어 숫자면 숫자로 맞댄다.
function sameInput(a: unknown, b: unknown): boolean {
  const x = asNumber(a)
  const y = asNumber(b)
  if (x !== null && y !== null) return x === y
  return String(a ?? "") === String(b ?? "")
}

// 답 하나를 잎 목록으로 편다. 사전은 열쇠 순서대로 — 값 하나짜리 사전과 맨 값은 같은 잎이 된다.
function leaves(v: unknown): unknown[] {
  if (Array.isArray(v)) return v.flatMap(leaves)
  if (v !== null && typeof v === "object") {
    const o = v as Record<string, unknown>
    return Object.keys(o)
      .sort()
      .flatMap((k) => leaves(o[k]))
  }
  return [v]
}

function sameLeaf(a: unknown, b: unknown): boolean {
  if (typeof a === "number" && typeof b === "number") {
    if (Number.isInteger(a) && Number.isInteger(b)) return a === b
    return Math.abs(a - b) <= ATOL + RTOL * Math.abs(b)
  }
  return a === b
}

export function referenceMatch(p: {
  sentRows: Record<string, unknown>[] | null
  predictions: unknown[]
  referenceRows: Record<string, unknown>[] | null
  expected: unknown[] | null
}): ReferenceMatch | null {
  const { sentRows, predictions, referenceRows, expected } = p
  if (!sentRows || !referenceRows || !expected) return null
  if (referenceRows.length === 0 || sentRows.length !== referenceRows.length || expected.length !== referenceRows.length) return null
  if (predictions.length !== expected.length) return null
  const sameRows = referenceRows.every((ref, i) => Object.keys(ref).every((k) => sameInput(sentRows[i]?.[k], ref[k])))
  if (!sameRows) return null // 다른 값을 넣었으면 맞댈 기준 답이 없다
  const same = expected.every((want, i) => {
    const a = leaves(predictions[i])
    const b = leaves(want)
    return a.length === b.length && a.every((x, j) => sameLeaf(x, b[j]))
  })
  return same ? "same" : "differs"
}
