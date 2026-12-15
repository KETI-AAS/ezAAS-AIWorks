// 사용자가 적은 줄을 입력 계약에 맞춰 검사하고 모델에 보낼 값으로 바꾼다. React 없음.
import type { InputField } from "./contract"

export const ONLINE_TABLE_HINT_BYTES = 1_000_000 // 안내용 시작값. 실제 판단은 DeployEngine 설정이 한다.

export type CellIssue = {
  row: number
  field: string
  reason: "required" | "not_number" | "not_int" | "not_bool" | "not_allowed" | "not_json"
  message: string
}
export type CellNotice = { row: number; field: string; reason: "out_of_range"; message: string }
export type CheckResult = {
  rows: Record<string, unknown>[]
  errors: CellIssue[]
  notices: CellNotice[]
  bytes: number
}

const REASON_TEXT: Record<CellIssue["reason"], string> = {
  required: "비워 둘 수 없습니다.",
  not_number: "숫자로 입력해 주세요.",
  not_int: "정수로 입력해 주세요.",
  not_bool: "true 또는 false 로 입력해 주세요.",
  not_allowed: "허용된 값이 아닙니다.",
  not_json: "올바른 JSON 으로 입력해 주세요.",
}

// 칸 안에는 짧은 말만 보인다. 전체 문장은 title 과 요약에 둔다.
export const SHORT_REASON: Record<CellIssue["reason"], string> = {
  required: "필수",
  not_number: "숫자",
  not_int: "정수",
  not_bool: "true/false",
  not_allowed: "값 목록 밖",
  not_json: "JSON",
}

// 고칠 곳 수와 앞의 문장 몇 개.
export function summarizeIssues(errors: CellIssue[], max = 3): { count: number; first: string[] } {
  return { count: errors.length, first: errors.slice(0, max).map((e) => e.message) }
}

export function checkRows(inputs: InputField[], inputRows: Record<string, string>[]): CheckResult {
  const rows: Record<string, unknown>[] = []
  const errors: CellIssue[] = []
  const notices: CellNotice[] = []

  inputRows.forEach((src, row) => {
    const out: Record<string, unknown> = {}
    const fail = (field: string, reason: CellIssue["reason"], extra = "") =>
      errors.push({ row, field, reason, message: `${row + 1}번째 줄 ${field}: ${REASON_TEXT[reason]}${extra}` })

    for (const f of inputs) {
      if (f.dtype === "image" || f.dtype === "audio" || f.dtype === "file") continue
      const text = (src[f.name] ?? "").trim()
      if (text === "") {
        if (f.required) fail(f.name, "required")
        continue
      }
      switch (f.dtype) {
        case "float":
        case "int": {
          const n = Number(text)
          if (!Number.isFinite(n)) {
            fail(f.name, "not_number")
            break
          }
          if (f.dtype === "int" && !Number.isInteger(n)) {
            fail(f.name, "not_int")
            break
          }
          out[f.name] = n
          const low = f.trainMin !== undefined && n < f.trainMin
          const high = f.trainMax !== undefined && n > f.trainMax
          if (low || high) {
            const range = `${f.trainMin ?? "-"} ~ ${f.trainMax ?? "-"}`
            notices.push({
              row,
              field: f.name,
              reason: "out_of_range",
              message: `${row + 1}번째 줄 ${f.name}: 학습 범위(${range}) 밖의 값입니다.`,
            })
          }
          break
        }
        case "bool":
          if (text === "true") out[f.name] = true
          else if (text === "false") out[f.name] = false
          else fail(f.name, "not_bool")
          break
        case "category": {
          const allowed = f.allowedValues ?? []
          if (!allowed.includes(text)) {
            fail(f.name, "not_allowed", ` 허용: ${allowed.join(", ")}`)
            break
          }
          const map = f.valueMapping
          out[f.name] = map && Object.prototype.hasOwnProperty.call(map, text) ? map[text] : text
          break
        }
        case "string":
          out[f.name] = text
          break
        default:
          try {
            out[f.name] = JSON.parse(text)
          } catch {
            fail(f.name, "not_json")
          }
      }
    }
    rows.push(out)
  })

  const bytes = new TextEncoder().encode(JSON.stringify(rows)).length
  return { rows, errors, notices, bytes }
}

// 10진 단위. 예 "137 B", "1.2 KB", "1.31 MB"
export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} KB`
  return `${(bytes / 1_000_000).toFixed(2)} MB`
}

export function sizeRoute(bytes: number): "online" | "job" {
  return bytes > ONLINE_TABLE_HINT_BYTES ? "job" : "online"
}

// DeployEngine 이 입력 계약에 실어 주는 크기 상한. 없으면 null 이고, 없는 상한을 지어내지 않는다.
export type InputLimits = {
  onlineTable: number | null
  jobInput: number | null
  onlineFile: number | null
  jobFile: number | null
}
export const NO_LIMITS: InputLimits = { onlineTable: null, jobInput: null, onlineFile: null, jobFile: null }

export type SizeVerdict = { route: "online" | "job" } | { route: "blocked"; limit: number }

// 줄 입력의 크기 판정. 큰 추론 상한(jobInput)을 알고 그것을 넘으면 보내기 전에 막는다.
// 상한을 모르면 막지 않는다. 온라인 문턱은 DeployEngine 값이 없으면 안내용 시작값을 쓴다.
export function sizeVerdict(bytes: number, limits: InputLimits): SizeVerdict {
  if (limits.jobInput !== null && bytes > limits.jobInput) return { route: "blocked", limit: limits.jobInput }
  return { route: bytes <= (limits.onlineTable ?? ONLINE_TABLE_HINT_BYTES) ? "online" : "job" }
}

// 파일 크기 판정. 상한은 DeployEngine 이 줄 때만 안다.
export function fileVerdict(bytes: number, limits: InputLimits): SizeVerdict | null {
  if (limits.jobFile !== null && bytes > limits.jobFile) return { route: "blocked", limit: limits.jobFile }
  if (limits.onlineFile !== null) return { route: bytes <= limits.onlineFile ? "online" : "job" }
  return null
}

export function blockedMessage(bytes: number, limit: number): string {
  return `입력이 ${formatBytes(bytes)} 로 큰 추론 상한 ${formatBytes(limit)} 을 넘어 보낼 수 없습니다. 줄을 줄여 주세요.`
}
