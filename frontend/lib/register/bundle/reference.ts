// 기준 입력 · 기준 답 파일(csv · json)을 읽어 엔진이 받는 JSON 줄 목록으로 바꾼다(카드 0226). React 없음.
// 규칙의 뿌리는 엔진이다: reference/input.json · output.json 은 줄 목록 · 64 KiB 이하 · 줄 수 같음(prep/reference.py),
// 맞대기는 형을 본다(prep/output_check.py — 숫자 · 글 · 빈 값이 서로 다르다). 그래서 csv 글을 값으로 바꾸는 규칙을 여기 한 곳에 둔다.
import { parseCsv } from "@/lib/inference/csv"

export const MAX_REFERENCE_BYTES = 65_536
/** 이보다 큰 파일은 읽지 않는다(64 KiB JSON 이 될 수 없는 크기). */
export const MAX_REFERENCE_FILE_BYTES = 2_000_000

export type ReferenceRow = Record<string, unknown>

export type ReferenceFile =
  | { kind: "csv"; columns: string[]; cells: string[][] }
  | { kind: "json"; columns: string[]; rows: ReferenceRow[] }

export type ReferenceRead = { ok: true; file: ReferenceFile } | { ok: false; reason: string }

export type ReferenceSide = "기준 입력" | "기준 답"

export const NO_COLUMNS = "첫 줄에서 열 이름을 읽지 못했습니다"
export const NOT_UTF8 = "UTF-8 로 읽지 못했습니다 — UTF-8 로 저장해 다시 골라 주세요"
export const BAD_JSON = "JSON 을 읽지 못했습니다 — 줄(객체)의 목록이어야 합니다"
/** rows: 64 KiB 에 들어가는 앞 줄 수(모르면 null). */
export const tooLong = (side: ReferenceSide, rows: number | null) =>
  `${side}이 너무 깁니다(최대 64 KiB) — ${rows === 0 ? "한 줄이 상한을 넘습니다" : `앞의 ${rows === null ? "몇 " : rows}줄만 주세요`}`

const fail = (reason: string): ReferenceRead => ({ ok: false, reason })

function columnsProblem(columns: string[]): string | null {
  if (columns.length === 0 || columns.some((c) => c.trim() === "")) return NO_COLUMNS
  const twice = columns.find((c, i) => columns.indexOf(c) !== i)
  return twice === undefined ? null : `${NO_COLUMNS} — 「${twice}」 이 두 번 있습니다`
}

function readCsv(text: string): ReferenceRead {
  const parsed = parseCsv(text)
  const columns = columnsProblem(parsed.headers)
  if (columns) return fail(columns)
  if (parsed.problems.length > 0) return fail(parsed.problems[0])
  return { ok: true, file: { kind: "csv", columns: parsed.headers, cells: parsed.rows } }
}

const isRow = (v: unknown): v is ReferenceRow => typeof v === "object" && v !== null && !Array.isArray(v)

function readJson(text: string): ReferenceRead {
  let value: unknown
  try {
    value = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
  } catch {
    return fail(BAD_JSON)
  }
  if (!Array.isArray(value) || !value.every(isRow)) return fail(BAD_JSON)
  if (value.length === 0) return { ok: true, file: { kind: "json", columns: [], rows: [] } }
  const columns = Object.keys(value[0])
  const problem = columnsProblem(columns)
  if (problem) return fail(problem)
  const odd = value.findIndex((row) => Object.keys(row).length !== columns.length || columns.some((c) => !Object.hasOwn(row, c)))
  if (odd >= 0) return fail(`${odd + 1}번째 줄의 열이 첫 줄과 다릅니다`)
  return { ok: true, file: { kind: "json", columns, rows: value } }
}

/** 파일 글을 읽는다. 확장자가 .json 이면 json, 아니면 csv. */
export function parseReference(text: string, fileName: string): ReferenceRead {
  return fileName.toLowerCase().endsWith(".json") ? readJson(text) : readCsv(text)
}

/** 고른 파일 → 읽은 결과. 크기 상한 · UTF-8 을 먼저 본다. */
export async function readReferenceFile(file: Blob & { name: string }, side: ReferenceSide): Promise<ReferenceRead> {
  if (file.size > MAX_REFERENCE_FILE_BYTES) return fail(tooLong(side, null))
  let text: string
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer())
  } catch {
    return fail(NOT_UTF8)
  }
  return parseReference(text, file.name)
}

const INTEGER = /^[+-]?\d+$/
const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/

export const isIntegerText = (text: string) => INTEGER.test(text.trim())

/** csv 칸 글 → 값: 정수 · 소수 꼴은 숫자, 빈칸은 null, 그 밖은 글 그대로. */
export function csvValue(text: string): number | string | null {
  const t = text.trim()
  if (t === "") return null
  if (!INTEGER.test(t) && !DECIMAL.test(t)) return text
  const n = Number(t)
  return Number.isFinite(n) ? n : text
}

/** 답의 정답 열만은 모델이 내는 라벨의 형을 따른다 — 분류 값이 모두 정수 꼴이면 정수, 아니면 글. */
export type LabelColumn = { name: string; integer: boolean }

function labelValue(text: string, integer: boolean): number | string | null {
  const t = text.trim()
  if (t === "") return null
  if (!integer) return text
  const n = Number(t)
  return Number.isInteger(n) ? n : text
}

/** 읽은 파일 → 줄 목록(엔진에 보낼 JSON). json 은 준 형 그대로 둔다. */
export function referenceRows(file: ReferenceFile, label?: LabelColumn): ReferenceRow[] {
  if (file.kind === "json") return file.rows
  return file.cells.map((cells) =>
    Object.fromEntries(
      file.columns.map((column, i) => [column, label && column === label.name ? labelValue(cells[i] ?? "", label.integer) : csvValue(cells[i] ?? "")]),
    ),
  )
}

/** 줄 목록의 JSON 글. 64 KiB 를 넘으면 들어가는 앞 줄 수를 함께 돌려준다. */
export function referenceJson(rows: ReferenceRow[]): { ok: true; json: string } | { ok: false; fits: number } {
  const encoder = new TextEncoder()
  const lines = rows.map((row) => JSON.stringify(row))
  let bytes = 2 // 대괄호
  for (let i = 0; i < lines.length; i++) {
    bytes += encoder.encode(lines[i]).length + (i > 0 ? 1 : 0)
    if (bytes > MAX_REFERENCE_BYTES) return { ok: false, fits: i }
  }
  return { ok: true, json: `[${lines.join(",")}]` }
}
