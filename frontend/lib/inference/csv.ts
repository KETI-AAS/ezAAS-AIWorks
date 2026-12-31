// CSV 읽기 · 쓰기. 순수 함수만 둔다. React 없음.
type InputField = { name: string; dtype: string; required: boolean; description?: string; unit?: string }

export type ParsedCsv = { headers: string[]; rows: string[][]; problems: string[] }

/** 열을 「;」 로 나눈 파일인가: 머리줄에 쉼표가 없고 따옴표 밖에 「;」 가 있다. */
export function isSemicolonCsv(text: string): boolean {
  const head = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/).find((line) => line.trim() !== "") ?? ""
  const bare = head.replace(/"[^"]*"/g, "")
  return !bare.includes(",") && bare.includes(";")
}

// 따옴표 · 따옴표 두 개(") · 줄바꿈(CRLF 포함) · 맨 앞 BOM 을 처리한다. 빈 줄은 건너뛴다.
export function parseCsv(text: string): ParsedCsv {
  const problems: string[] = []
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const records: string[][] = []
  let row: string[] = []
  let cell = ""
  let inQuote = false
  let afterQuote = false // 닫는 따옴표 바로 뒤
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
      // 닫는 따옴표 뒤에 글자가 더 있다. 그대로 이어 붙이고 알린다.
      if (!badAfterQuote) problems.push(`${line}번째 줄: 닫는 따옴표 뒤에 글자가 더 있습니다.`)
      badAfterQuote = true
      cell += c
    } else {
      cell += c
    }
  }
  if (inQuote) problems.push("따옴표가 닫히지 않은 채 파일이 끝났습니다.")
  if (cell !== "" || row.length > 0 || inQuote) endRow()

  if (records.length === 0) return { headers: [], rows: [], problems: [...problems, "내용이 없습니다."] }
  const headers = records[0].map((h) => h.trim())
  const rows = records.slice(1)

  const seen = new Set<string>()
  for (const h of headers) {
    if (seen.has(h)) problems.push(`머리글 ${h === "" ? "(빈 이름)" : h} 이 겹칩니다.`)
    seen.add(h)
  }
  const wrong = rows.reduce((n, r) => (r.length !== headers.length ? n + 1 : n), 0)
  if (wrong > 0) {
    const first = rows.findIndex((r) => r.length !== headers.length)
    problems.push(`칸 수가 머리글(${headers.length}칸)과 다른 줄이 ${wrong}개 있습니다. 첫 곳은 데이터 ${first + 1}번째 줄(${rows[first].length}칸).`)
  }
  return { headers, rows, problems }
}

export type CsvInputRows = {
  rows: Record<string, string>[]
  ignoredColumns: string[]
  missingRequired: string[]
  missingOptional: string[]
}

// 칸 이름은 정확히 같아야 맞춘다. 계약에 없는 칸은 버리고, 계약에 있는데 파일에 없는 칸은 알린다.
export function csvToInputRows(inputs: InputField[], parsed: Pick<ParsedCsv, "headers" | "rows">): CsvInputRows {
  const index = new Map<string, number>()
  parsed.headers.forEach((h, i) => {
    if (!index.has(h)) index.set(h, i)
  })
  const names = new Set(inputs.map((f) => f.name))
  const ignoredColumns = parsed.headers.filter((h, i) => h !== "" && !names.has(h) && parsed.headers.indexOf(h) === i)
  const missing = inputs.filter((f) => !index.has(f.name))
  const rows = parsed.rows.map((r) => {
    const o: Record<string, string> = {}
    for (const f of inputs) {
      const i = index.get(f.name)
      o[f.name] = i === undefined ? "" : (r[i] ?? "")
    }
    return o
  })
  return {
    rows,
    ignoredColumns,
    missingRequired: missing.filter((f) => f.required).map((f) => f.name),
    missingOptional: missing.filter((f) => !f.required).map((f) => f.name),
  }
}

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
