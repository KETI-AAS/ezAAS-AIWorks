/** 표 모델 입력의 CSV 읽기 · 쓰기. 순수 함수. */
import type { ScreenFeature } from "@/lib/data-source/contract"
import { isSemicolonCsv } from "@/lib/inference/csv"

import type { LoadedCsv } from "./fields"

export type ParsedCsv = { headers: string[]; rows: string[][]; problems: string[] }

/** 따옴표 · 따옴표 두 개 · 줄바꿈(CRLF 포함) · 맨 앞 BOM 을 처리한다. 빈 줄은 건너뛴다. */
export function parseCsv(text: string): ParsedCsv {
  const problems: string[] = []
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const records: string[][] = []
  let row: string[] = []
  let cell = ""
  let inQuote = false
  let afterQuote = false
  let line = 1
  let badAfterQuote = false

  const endRow = () => {
    row.push(cell)
    cell = ""
    afterQuote = false
    if (!(row.length === 1 && row[0].trim() === "")) records.push(row)
    row = []
  }

  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (inQuote) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"'
          i++
        } else {
          inQuote = false
          afterQuote = true
        }
      } else {
        if (c === "\n") line++
        cell += c
      }
      continue
    }
    if (c === '"' && cell === "" && !afterQuote) {
      inQuote = true
    } else if (c === ",") {
      row.push(cell)
      cell = ""
      afterQuote = false
    } else if (c === "\r" || c === "\n") {
      if (c === "\r" && src[i + 1] === "\n") i++
      endRow()
      line++
    } else if (afterQuote) {
      if (!badAfterQuote) problems.push(`${line}번째 줄: 닫는 따옴표 뒤에 글자가 더 있어요.`)
      badAfterQuote = true
      cell += c
    } else {
      cell += c
    }
  }
  if (inQuote) problems.push("따옴표가 닫히지 않은 채 파일이 끝났어요.")
  if (cell !== "" || row.length > 0 || inQuote) endRow()

  if (records.length === 0) return { headers: [], rows: [], problems: [...problems, "내용이 없어요."] }
  const headers = records[0].map((h) => h.trim())
  const rows = records.slice(1)

  const seen = new Set<string>()
  for (const h of headers) {
    if (seen.has(h)) problems.push(`머리글 ${h === "" ? "(빈 이름)" : h}이 겹쳐요.`)
    seen.add(h)
  }
  const wrong = rows.reduce((n, r) => (r.length !== headers.length ? n + 1 : n), 0)
  if (wrong > 0) {
    const first = rows.findIndex((r) => r.length !== headers.length)
    problems.push(`칸 수가 머리글(${headers.length}칸)과 다른 줄이 ${wrong}개 있어요. 첫 곳은 데이터 ${first + 1}번째 줄(${rows[first].length}칸).`)
  }
  return { headers, rows, problems }
}

/**
 * CSV 글을 입력 칸에 맞춘다. 칸 이름은 정확히 같아야 한다.
 * answerColumn 과 이름이 같은 열이 있으면 정답 열로 따로 든다.
 */
export function loadCsv(
  fields: ScreenFeature[],
  answerColumn: string | null,
  source: { name: string; size: number; file: Blob | null; text: string },
): LoadedCsv {
  const parsed = parseCsv(source.text)
  const index = new Map<string, number>()
  parsed.headers.forEach((h, i) => {
    if (!index.has(h)) index.set(h, i)
  })
  const names = new Set(fields.map((f) => f.name))
  const answerAt = answerColumn !== null && !names.has(answerColumn) ? index.get(answerColumn) : undefined
  const missingRequired = fields.filter((f) => (f.is_required ?? true) && !index.has(f.name)).map((f) => f.name)
  // 앞의 까닭이 있으면 뒤의 것은 그 결과일 뿐이라 하나만 말한다.
  const empty = parsed.headers.length === 0
  const semicolon = !empty && isSemicolonCsv(source.text)
  const fileIssue = empty
    ? "빈 파일이에요. 내용이 있는 CSV를 골라 주세요."
    : semicolon
      ? "열이 「;」 로 나뉘어 있어요. 쉼표(,)로 나눈 CSV로 저장해 올려 주세요."
      : parsed.rows.length === 0
        ? "제목 줄만 있고 읽을 줄이 없어요."
        : missingRequired.length
          ? `필수 칸이 없어요: ${missingRequired.join(", ")}`
          : null
  return {
    name: source.name,
    size: source.size,
    file: source.file,
    rows: parsed.rows.map((r) => Object.fromEntries(fields.map((f) => [f.name, r[index.get(f.name) ?? -1] ?? ""]))),
    ignored: [...index.keys()].filter((h) => h !== "" && !names.has(h)),
    missingRequired,
    problems: parsed.problems,
    answers: answerAt === undefined ? null : parsed.rows.map((r) => r[answerAt] ?? ""),
    fileIssue,
    unreadable: empty || semicolon,
  }
}

/** 읽지 않은 파일(형식이 다름 · 읽다 실패). 앞서 고른 CSV 를 밀어내고, 까닭은 fileIssue 길로 「추론하기」 곁에서 말한다. */
export const refusedCsv = (file: { name: string; size: number }, fileIssue: string): LoadedCsv => ({
  name: file.name,
  size: file.size,
  file: null,
  rows: [],
  ignored: [],
  missingRequired: [],
  problems: [],
  answers: null,
  fileIssue,
  unreadable: true,
})

const PLAIN_NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/

function csvCell(v: unknown): string {
  let s: string
  if (v === null || v === undefined) s = ""
  else if (typeof v === "string") s = v
  else if (typeof v === "object") s = JSON.stringify(v) ?? ""
  else s = String(v)
  // 표 계산기가 수식으로 읽지 못하게 앞에 ' 를 붙인다. 숫자는 그대로 둔다.
  if (typeof v !== "number" && /^[=+\-@]/.test(s) && !PLAIN_NUMBER.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n"
}
