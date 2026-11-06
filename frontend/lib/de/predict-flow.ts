// React 없는 순수 로직. 표 입력 → DE rows, 대기 재시도 판단.
import { messageForError } from "./messages"

// 계약: 10줄 이상은 큰 추론이다.
export const ONLINE_MAX_ROWS = 9
// DE 의 깨우기 상한(serving_wake_timeout_seconds 기본 600초)과 같다. 화면이 먼저 포기하면 DE 는 켜는데 사용자는 실패로 본다.
export const MAX_TOTAL_WAIT_MS = 600_000

export type ColumnSpec = { name: string; label: string; type: string; required?: boolean }

export type InputError =
  | { reason: "too_many_rows" }
  | { reason: "no_rows" }
  | { reason: "required" | "not_number"; row: number; column: string }

export type BuildResult =
  | { ok: true; rows: Record<string, unknown>[] }
  | { ok: false; error: InputError }

export function buildRows(
  columns: ColumnSpec[],
  inputRows: Record<string, string>[],
): BuildResult {
  if (inputRows.length === 0) return { ok: false, error: { reason: "no_rows" } }
  if (inputRows.length > ONLINE_MAX_ROWS) return { ok: false, error: { reason: "too_many_rows" } }

  const rows: Record<string, unknown>[] = []
  for (let i = 0; i < inputRows.length; i++) {
    const out: Record<string, unknown> = {}
    for (const col of columns) {
      const text = (inputRows[i][col.name] ?? "").trim()
      if (text === "") {
        if (col.required) return { ok: false, error: { reason: "required", row: i, column: col.name } }
        continue
      }
      if (col.type === "number") {
        const n = Number(text)
        if (!Number.isFinite(n)) return { ok: false, error: { reason: "not_number", row: i, column: col.name } }
        out[col.name] = n
      } else {
        out[col.name] = text
      }
    }
    rows.push(out)
  }
  return { ok: true, rows }
}

export function describeInputError(error: InputError, columns: ColumnSpec[]): string {
  if (error.reason === "too_many_rows") return messageForError("inference.too_many_rows", 400)
  if (error.reason === "no_rows") return "입력 줄이 없다. 줄을 추가한다."
  const label = columns.find((c) => c.name === error.column)?.label ?? error.column
  const where = `${error.row + 1}번째 줄 ${label}`
  return error.reason === "required" ? `${where}: 값을 입력한다.` : `${where}: 숫자로 입력한다.`
}

export type WaitDecision = { retry: true; delayMs: number } | { retry: false }

// elapsedMs 는 첫 시도부터 지금까지. 남은 시간이 없으면 멈춘다. 마지막 대기는 남은 시간까지만 기다린다.
export function nextWait(elapsedMs: number, retryAfterSeconds: number): WaitDecision {
  const remaining = MAX_TOTAL_WAIT_MS - elapsedMs
  if (remaining <= 0) return { retry: false }
  return { retry: true, delayMs: Math.min(Math.max(retryAfterSeconds, 0) * 1000, remaining) }
}
