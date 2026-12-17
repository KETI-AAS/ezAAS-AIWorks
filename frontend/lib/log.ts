// 출처: develop 535096b frontend/lib/log.ts
// 서버 전용. 로그 한 줄의 꼴은 엔진 리포 docs/로그-꼴.md 와 같다 — 같은 필드 · 같은 순서의 JSON 한 줄.
// 로그에는 값(요청 몸 · 질의 문자열 · 머리글 값 · 파일 이름 · 입력 값 · 비밀)을 싣지 않는다. msg 에는 경로 틀 · 상태 · ms 같은 값이 아닌 것만 쓴다.
if (typeof window !== "undefined") {
  throw new Error("lib/log.ts 는 서버에서만 불러올 수 있다")
}

export type LogLevel = "DEBUG" | "INFO" | "WARNING" | "ERROR" | "CRITICAL"

export const SERVICE_NAME = "screen"
const MSG_LIMIT = 4096
const EXC_LIMIT = 16384
const EVENT_WORD = /^[a-z][a-z0-9_]*$/

// 엔진 형식기처럼 한도를 넘으면 앞쪽만 남기고 원래 길이를 적는다.
function clip(text: string, limit: number): string {
  return text.length > limit ? `${text.slice(0, limit)}…(잘림 ${text.length})` : text
}

// 메시지 첫 낱말이 사건 이름이면 그것, 아니면 "-".
function eventOf(msg: string): string {
  const first = msg.split(/\s/, 1)[0] ?? ""
  return EVENT_WORD.test(first) ? first : "-"
}

// JSON.stringify 가 이스케이프하지 않는 줄 경계 글자(U+0085 · U+2028 · U+2029)도 막아 메시지가 줄을 쪼갤 수 없게 한다.
const BACKSLASH = String.fromCharCode(92)
const LINE_BREAKS =new RegExp(`[${[0x85, 0x2028, 0x2029].map((c) => String.fromCharCode(c)).join("")}]`, "g")
function oneLine(json: string): string {
  return json.replace(LINE_BREAKS, (c) => BACKSLASH + "u" + c.charCodeAt(0).toString(16).padStart(4, "0"))
}

export type LogFields = { logger: string; traceId?: string; msg: string; exc?: string }

export function formatLine(level: LogLevel, f: LogFields, now: Date = new Date()): string {
  const rec: Record<string, string> = {
    ts: now.toISOString(),
    level,
    service: SERVICE_NAME,
    logger: f.logger,
    trace_id: f.traceId || "-",
    job: "-",
    event: eventOf(f.msg),
    msg: clip(f.msg, MSG_LIMIT),
  }
  if (f.exc) rec.exc = clip(f.exc, EXC_LIMIT)
  return `${oneLine(JSON.stringify(rec))}\n`
}

function emit(level: LogLevel, f: LogFields): void {
  process.stdout.write(formatLine(level, f))
}

export const log = {
  info: (f: LogFields) => emit("INFO", f),
  warning: (f: LogFields) => emit("WARNING", f),
  error: (f: LogFields) => emit("ERROR", f),
}
