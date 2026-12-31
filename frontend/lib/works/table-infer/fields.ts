/**
 * 표 모델의 입력 칸: 검사 · 학습 범위 · 줄↔JSON · 기준 입력 · 크기 판정. React 없음.
 * 학습 범위 밖은 오류가 아니다 — 세어서 알리기만 하고 보내는 것을 막지 않는다.
 */
import type { ScreenFeature } from "@/lib/data-source/contract"
import { predictBodyBytes } from "@/lib/deploy-engine/predict-body"
import { RELAY_MAX_BODY_BYTES } from "@/lib/deploy-engine/relay-body"

export type TextRow = Record<string, string>
export type Row = Record<string, unknown>
export type FieldKind = "number" | "int" | "bool" | "category" | "text" | "json"

export function kindOf(f: ScreenFeature): FieldKind {
  if (f.allowed_values?.length) return "category"
  switch (f.dtype) {
    case "float":
      return "number"
    case "int":
      return "int"
    case "bool":
      return "bool"
    case "string":
    case "category":
      return "text"
    default:
      return "json"
  }
}

const required = (f: ScreenFeature) => f.is_required ?? true
const bound = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null)

/** 「학습 범위 a~b」. 양쪽 다 없으면 null. */
export function rangeText(f: ScreenFeature): string | null {
  const min = bound(f.train_min)
  const max = bound(f.train_max)
  return min === null && max === null ? null : `학습 범위 ${min ?? ""}~${max ?? ""}`
}

export function isOutside(f: ScreenFeature, value: unknown): boolean {
  if (typeof value !== "number" || !Number.isFinite(value)) return false
  const min = bound(f.train_min)
  const max = bound(f.train_max)
  return (min !== null && value < min) || (max !== null && value > max)
}

/** 학습 범위 밖의 값이 하나라도 있는 줄 번호(0부터). */
export function outOfRangeRows(fields: ScreenFeature[], rows: Row[]): number[] {
  return rows.flatMap((row, i) => (fields.some((f) => isOutside(f, row[f.name])) ? [i] : []))
}

export type CellIssue = { row: number; field: string; message: string }
export type Checked = { rows: Row[]; errors: CellIssue[] }

const WHY = {
  required: "비워 둘 수 없어요.",
  number: "숫자로 입력해 주세요.",
  int: "정수로 입력해 주세요.",
  bool: "true 또는 false 로 입력해 주세요.",
  category: "고를 수 있는 값이 아니에요.",
  json: "올바른 JSON 으로 입력해 주세요.",
}

function read(kind: FieldKind, f: ScreenFeature, text: string): { value: unknown } | { why: string } {
  switch (kind) {
    case "number":
    case "int": {
      const n = Number(text)
      if (!Number.isFinite(n)) return { why: WHY.number }
      if (kind === "int" && !Number.isInteger(n)) return { why: WHY.int }
      return { value: n }
    }
    case "bool":
      return text === "true" || text === "false" ? { value: text === "true" } : { why: WHY.bool }
    case "category":
      return f.allowed_values?.includes(text) ? { value: text } : { why: WHY.category }
    case "text":
      return { value: text }
    case "json":
      try {
        return { value: JSON.parse(text) }
      } catch {
        return { why: WHY.json }
      }
  }
}

/** 글자 줄을 검사하고 모델에 보낼 값으로 바꾼다. */
export function checkRows(fields: ScreenFeature[], input: TextRow[]): Checked {
  const rows: Row[] = []
  const errors: CellIssue[] = []
  input.forEach((src, row) => {
    const out: Row = {}
    for (const f of fields) {
      const text = (src[f.name] ?? "").trim()
      const answer = text === "" ? (required(f) ? { why: WHY.required } : null) : read(kindOf(f), f, text)
      if (!answer) continue
      if ("why" in answer) errors.push({ row, field: f.name, message: `${row + 1}번째 줄 ${f.name}: ${answer.why}` })
      else out[f.name] = answer.value
    }
    rows.push(out)
  })
  return { rows, errors }
}

export const emptyRow = (fields: ScreenFeature[]): TextRow => Object.fromEntries(fields.map((f) => [f.name, ""]))

const cellText = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v))

/** 값 줄 → 글자 줄. 계약에 있는 칸만 가져온다. */
export function toTextRows(fields: ScreenFeature[], rows: Row[]): TextRow[] {
  return rows.map((r) => Object.fromEntries(fields.map((f) => [f.name, cellText(r[f.name])])))
}

/** 쪽이 열릴 때의 입력 표. 기준 입력이 있으면 그 첫 줄, 없으면 빈 줄 하나. */
export function initialRows(fields: ScreenFeature[], baseline: Row[] | null): TextRow[] {
  return baseline?.length ? toTextRows(fields, baseline.slice(0, 1)) : [emptyRow(fields)]
}

/** 비어 있는 칸은 뺀다. 형을 못 맞추는 글자는 글자 그대로 둔다(JSON 탭에서 고칠 수 있게). */
export function rowsToJsonText(fields: ScreenFeature[], rows: TextRow[]): string {
  const out = rows.map((row) => {
    const o: Row = {}
    for (const f of fields) {
      const text = (row[f.name] ?? "").trim()
      if (text === "") continue
      const answer = read(kindOf(f), f, text)
      o[f.name] = "value" in answer ? answer.value : text
    }
    return o
  })
  return JSON.stringify(out, null, 2)
}

export type ParsedJson = { ok: true; rows: Row[] } | { ok: false; message: string }

export function parseJsonRows(text: string): ParsedJson {
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return { ok: false, message: "올바른 JSON 이 아니에요. [{…}, …] 꼴로 적어 주세요." }
  }
  const isRecord = (x: unknown) => typeof x === "object" && x !== null && !Array.isArray(x)
  if (!Array.isArray(v) || v.length === 0 || !v.every(isRecord)) {
    return { ok: false, message: "객체의 배열이어야 하고 한 줄 이상 있어야 해요." }
  }
  return { ok: true, rows: v as Row[] }
}

export type Route = { route: "online" | "job" } | { route: "blocked"; limit: number }

/** 엔진이 상한을 안 줄 때 안내에 쓰는 시작값. 어느 길로 갈지는 엔진이 정한다. */
const ONLINE_HINT_BYTES = 1_000_000

const limitOf = (limits: Row | null | undefined, key: string) => {
  const v = limits?.[key]
  return typeof v === "number" && Number.isFinite(v) ? v : null
}

/** 엔진이 상한을 안 줄 때의 값. 엔진의 요청 본문 상한 기본값이고, 중계 상한(relay-body.ts)보다 작다. */
const DEFAULT_MAX_BYTES = 25_000_000

/** 보낼 크기의 판정. 큰 추론 상한(모르면 엔진 기본값)을 넘으면 막는다. 엔진 상한이 더 커도 중계가 받는 크기까지만이다. */
export function routeOf(bytes: number, limits: Row | null | undefined): Route {
  const max = Math.min(limitOf(limits, "job_max_input_bytes") ?? DEFAULT_MAX_BYTES, RELAY_MAX_BODY_BYTES)
  if (bytes > max) return { route: "blocked", limit: max }
  return { route: bytes <= (limitOf(limits, "online_max_table_bytes") ?? ONLINE_HINT_BYTES) ? "online" : "job" }
}

/** 10진 단위. 예 "137 B", "1.2 KB", "1.31 MB" */
export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} KB`
  return `${(bytes / 1_000_000).toFixed(2)} MB`
}

export type LoadedCsv = {
  name: string
  size: number
  /** 파일 그대로 보낼 때 쓴다. 견본 CSV 처럼 파일이 없으면 null. */
  file: Blob | null
  rows: TextRow[]
  ignored: string[]
  missingRequired: string[]
  problems: string[]
  /** 정답 열. rows 와 같은 순서. 없으면 null. */
  answers: unknown[] | null
  /** 파일째로 못 보내는 까닭(하나). 올리는 순간 알리고 「추론하기」 를 끈다. */
  fileIssue?: string | null
  /** 빈 파일 · 「;」 로 나눈 파일 — 열을 못 읽었으니 줄 · 열에 대한 안내를 하지 않는다. */
  unreadable?: boolean
}

/** 넣는 방법은 직접 입력 · CSV 둘(JSON 탭은 사람 12-23 지움). */
export type InputState = { tab: "direct" | "csv"; rows: TextRow[]; csv: LoadedCsv | null }

export type RunInput = {
  rows: Row[]
  outOfRange: number[]
  /** 표 파일을 그대로 큰 추론에 넣을 때만. */
  file: Blob | null
  answers: unknown[] | null
  bytes: number
  route: "online" | "job"
}

export type Prepared = { ok: true; input: RunInput } | { ok: false; reason: string; errors: CellIssue[] }

/** 지금 탭의 내용으로 보낼 것을 만든다. 못 보내면 까닭. compositionId 는 크기를 잴 때 몸통에 싣는 짝 번호 — 모르면 가장 긴 번호로 넉넉히 잰다. */
export function prepareInput(fields: ScreenFeature[], limits: Row | null | undefined, state: InputState, compositionId?: number | null): Prepared {
  const refuse = (reason: string, errors: CellIssue[] = []): Prepared => ({ ok: false, reason, errors })
  let rows: Row[]
  let file: Blob | null = null
  let answers: unknown[] | null = null
  {
    const csv = state.tab === "csv" ? state.csv : null
    if (state.tab === "csv" && !csv) return refuse("먼저 CSV 파일을 골라 주세요.")
    if (csv?.fileIssue) return refuse(csv.fileIssue)
    if (csv?.missingRequired.length) return refuse(`필수 칸이 없어요: ${csv.missingRequired.join(", ")}`)
    if (csv && csv.rows.length === 0) return refuse("읽을 줄이 없어요.")
    const checked = checkRows(fields, csv ? csv.rows : state.rows)
    if (checked.errors.length) return refuse(`고칠 곳이 ${checked.errors.length}칸 있어요.`, checked.errors)
    rows = checked.rows
    answers = csv?.answers ?? null
    const online = limitOf(limits, "online_max_table_bytes")
    if (csv?.file && online !== null && csv.size > online && csv.ignored.length === 0) file = csv.file
  }
  // 실제로 보내는 것은 줄을 담은 JSON 몸통이다(CSV 보다 훨씬 커질 수 있다). 파일을 담아 둔 길은 파일 크기도 함께 본다.
  const bytes = predictBodyBytes(compositionId ?? Number.MAX_SAFE_INTEGER, rows)
  const size = Math.max(bytes, file ? state.csv!.size : 0)
  const verdict = routeOf(size, limits)
  if (verdict.route === "blocked") return refuse(`보낼 크기가 ${formatBytes(size)}로 큰 추론 상한 ${formatBytes(verdict.limit)}를 넘어요. 줄을 줄이거나 나눠 주세요.`)
  return { ok: true, input: { rows, outOfRange: outOfRangeRows(fields, rows), file, answers, bytes, route: file ? "job" : verdict.route } }
}
