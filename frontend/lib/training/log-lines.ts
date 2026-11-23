// 학습 잡 보고의 상태 바뀜 기록(events) → 로그 칸의 줄. 순수 모듈.
// 이 줄은 엔진이 적은 상태 바뀜(이전 상태 → 이후 상태 · 이유 · 세부)이다. 학습 프로그램이 출력한 로그(stdout)가 아니다.
import type { ReportRecord, TrainRunReport } from "./report-body"
import { valueText } from "./report-view"

export const TRAIN_LOG_NOTE = "상태가 바뀐 줄입니다 — 학습 프로그램이 출력한 로그(stdout)가 아닙니다"

const STATUS_WORD: Record<string, string> = {
  queued: "대기",
  starting: "시작 중",
  running: "실행 중",
  succeeded: "성공",
  failed: "실패",
  canceled: "취소됨",
}

export type LogLine = { at: string | null; text: string }

const isRecord = (v: unknown): v is ReportRecord => typeof v === "object" && v !== null && !Array.isArray(v)
const word = (s: unknown): string | null => (typeof s === "string" && s ? (STATUS_WORD[s] ?? s) : null)

// 한 줄 글: 「이전 → 이후 · 이유 · 세부」. 값이 없는 조각은 뺀다(지어내지 않는다).
export function lineOf(ev: ReportRecord): LogLine {
  const from = word(ev.from_status)
  const to = word(ev.to_status)
  const parts: string[] = []
  if (from && to) parts.push(`${from} → ${to}`)
  else if (to) parts.push(to)
  else if (from) parts.push(`${from} →`)
  for (const key of ["reason", "detail"] as const) {
    const v = ev[key]
    if (v !== null && v !== undefined && v !== "") parts.push(valueText(v).text.replace(/\s*\n\s*/g, " "))
  }
  const at = typeof ev.created_at === "string" && ev.created_at ? ev.created_at : null
  return { at, text: parts.length > 0 ? parts.join(" · ") : "상태 바뀜(내용 없음)" }
}

// 시각 순(오래된 것이 위). 시각이 없는 줄은 받은 차례를 지킨다.
export function logLines(report: TrainRunReport): LogLine[] {
  const events = Array.isArray(report.events) ? report.events.filter(isRecord) : []
  return events
    .map((ev, i) => ({ line: lineOf(ev), i }))
    .sort((a, b) => {
      const ta = a.line.at ? Date.parse(a.line.at) : Number.NaN
      const tb = b.line.at ? Date.parse(b.line.at) : Number.NaN
      if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb
      return a.i - b.i
    })
    .map((x) => x.line)
}

export function clockOf(at: string): string {
  const d = new Date(at)
  return Number.isNaN(d.getTime()) ? at : d.toLocaleTimeString("ko-KR", { hour12: false })
}
