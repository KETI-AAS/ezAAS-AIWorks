// 학습 잡 보고의 상태 바뀜 기록(events) → 로그 칸의 줄. 순수 모듈.
// 이 줄은 엔진이 적은 상태 바뀜(이전 상태 → 이후 상태 · 이유 · 세부)이다. 학습 프로그램이 출력한 로그(stdout)가 아니다.
import { jobFailureMessage } from "@/lib/de/messages"

import type { ReportRecord, TrainRunReport } from "./report-body"

export const TRAIN_LOG_NOTE = "상태가 바뀐 기록이며 학습 프로그램의 출력은 아닙니다."

const STATUS_WORD: Record<string, string> = {
  queued: "대기 중",
  starting: "시작하는 중",
  running: "실행 중",
  succeeded: "완료",
  failed: "실패",
  canceled: "취소됨",
}

// 엔진이 적는 까닭 낱말(jobs/repository). 성공 · 실패는 상태 낱말과 같은 말이라 덧붙이지 않는다.
const REASON_WORD: Record<string, string> = {
  submitted: "접수",
  claimed: "실행기가 맡음",
  started: "실행 시작",
  succeeded: "",
  failed: "",
  cancel_requested: "취소 요청",
  retry: "다시 시도",
  drained: "서비스 갱신으로 다시 대기",
  lease_expired: "실행기 응답 끊김",
  timed_out: "시간 초과",
  queue_expired: "대기 시간 초과",
}
export const UNKNOWN_REASON = "이름표 없는 까닭"

export type LogLine = { at: string | null; text: string }

const isRecord = (v: unknown): v is ReportRecord => typeof v === "object" && v !== null && !Array.isArray(v)
const word = (s: unknown): string | null => (typeof s === "string" && s ? (STATUS_WORD[s] ?? s) : null)

function reasonText(reason: unknown): string {
  if (typeof reason !== "string" || reason === "") return ""
  return Object.hasOwn(REASON_WORD, reason) ? REASON_WORD[reason] : UNKNOWN_REASON
}

// 세부 객체에서 사람이 읽는 칸만 말로 바꾼다. 일꾼 번호 같은 나머지 칸은 아래 자세한 기록 표에 그대로 있다.
function detailText(detail: unknown): string[] {
  if (typeof detail === "string") return detail ? [detail.replace(/\s*\n\s*/g, " ")] : []
  if (!isRecord(detail)) return []
  const out: string[] = []
  const num = (k: string) => (typeof detail[k] === "number" ? (detail[k] as number) : null)
  if (typeof detail.error_code === "string") out.push(jobFailureMessage(detail.error_code))
  const attempt = num("attempt")
  if (attempt !== null) out.push(`${attempt}번째 시도`)
  const retry = num("retry_after_seconds")
  if (retry !== null) out.push(`${retry}초 뒤 다시`)
  const timeout = num("timeout_seconds")
  if (timeout !== null) out.push(`제한 ${timeout}초`)
  const expiry = num("expiry_seconds")
  if (expiry !== null) out.push(`대기 한도 ${expiry}초`)
  if (detail.provenance === "simulated") out.push("예시 결과(실제 모델 값 아님)")
  return out
}

// 한 줄 글: 「이전 → 이후 · 이유 · 세부」. 값이 없는 조각은 뺀다(지어내지 않는다).
export function lineOf(ev: ReportRecord): LogLine {
  const from = word(ev.from_status)
  const to = word(ev.to_status)
  const parts: string[] = []
  if (from && to) parts.push(`${from} → ${to}`)
  else if (to) parts.push(to)
  else if (from) parts.push(`${from} →`)
  const reason = reasonText(ev.reason)
  if (reason) parts.push(reason)
  parts.push(...detailText(ev.detail))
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
