// 분류 값(라벨) 칸을 기준 답의 타깃 열 고유값으로 미리 채운다(카드 0231). React 없음 · 파일 읽기는 0226 의 bundle/reference 가 한다.
import type { ReferenceFile } from "@/lib/register/bundle/reference"

// 서비스 · 등록 문의 규칙과 같다: 256개까지 · 값마다 64자 이하 · ; 없음.
const MAX_VALUES = 256
const MAX_LENGTH = 64

export type AnswerClassValues =
  | { ok: true; values: string[] }
  | { ok: false; why: "no_column" | "empty" | "too_many" | "bad_value" }

const fail = (why: Extract<AnswerClassValues, { ok: false }>["why"]): AnswerClassValues => ({ ok: false, why })

/** 수만 있으면 크기 순, 아니면 글자 순 — 줄 순서에 따라 칸의 값 순서가 바뀌지 않게. */
function ordered(values: string[]): string[] {
  const numeric = values.every((v) => Number.isFinite(Number(v)))
  return [...values].sort(numeric ? (a, b) => Number(a) - Number(b) : (a, b) => (a < b ? -1 : a > b ? 1 : 0))
}

/** 열 하나의 값들 → 고유값. 빈 값은 건너뛰고, 규칙에 안 맞는 값이 하나라도 있으면 통째로 비운다(일부만 채우지 않는다). */
function uniqueValues(cells: unknown[]): AnswerClassValues {
  const seen = new Set<string>()
  for (const cell of cells) {
    if (cell === null || cell === undefined) continue
    if (typeof cell !== "string" && typeof cell !== "number") return fail("bad_value")
    const value = String(cell).trim()
    if (!value) continue
    if (value.includes(";") || value.length > MAX_LENGTH) return fail("bad_value")
    seen.add(value)
    if (seen.size > MAX_VALUES) return fail("too_many")
  }
  return seen.size ? { ok: true, values: ordered([...seen]) } : fail("empty")
}

/** 읽은 기준 답에서 타깃 열의 값. csv 는 칸의 글 그대로(「010」을 10 으로 바꾸지 않는다), json 은 준 값. */
export function classValuesFromAnswer(file: ReferenceFile, column: string): AnswerClassValues {
  const name = column.trim()
  const at = file.columns.indexOf(name)
  if (!name || at < 0) return fail("no_column")
  return uniqueValues(file.kind === "csv" ? file.cells.map((cells) => cells[at]) : file.rows.map((row) => row[name]))
}

/**
 * 라벨 칸에 새로 넣을 글. 바꾸지 않으면 null.
 * AAS 에 라벨이 있으면 손대지 않고, 사람이 적은 글은 덮지 않는다(칸이 비었거나 앞서 우리가 채운 글일 때만).
 */
export function answerFill(o: { current: string; aas: string; filled: string; answer: string }): string | null {
  if (o.aas) return null
  if (o.current && o.current !== o.filled) return null
  return o.answer === o.current ? null : o.answer
}
