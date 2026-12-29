// 출처: develop 535096b frontend/lib/training/output-lines.ts
// 프로그램 출력 줄 — 이어 붙이기 · 겹침 거름 · 생략 줄. 순수 모듈(React · fetch 를 모른다). 계약: 엔진 DE-API 7장 「프로그램 출력 줄」.

export type OutputLine = { seq: number; at: string; attempt: number; origin: string; text: string }

// 줄 api 한 쪽과 SSE log 이벤트가 같이 갖는 칸. scope 는 엔진이 어느 줄을 모았는지(추론 잡: request_tagged).
export type OutputBatch = { lines: OutputLine[]; truncated: boolean; dropped_lines: number; scope?: "all" | "request_tagged" | string; expired?: boolean }

export type OutputState = {
  lines: OutputLine[]
  // 받은 마지막 순번. 다음 요청의 after · log_after.
  lastSeq: number
  truncated: boolean
  dropped: number
  // 마지막으로 받은 쪽이 알린 scope. 아직 못 받았으면 null.
  scope: string | null
  // 엔진이 보존 기간이 지나 줄을 지웠다고 알렸다.
  expired: boolean
}

export const EMPTY_OUTPUT: OutputState = { lines: [], lastSeq: 0, truncated: false, dropped: 0, scope: null, expired: false }

// 줄 api 한 쪽(GET …/logs).
export type OutputPage = OutputBatch & { next_after: number; more: boolean; finished: boolean; expired: boolean }

// 엔진이 생략 자리 뒤에 남기는 줄 수와 같다(그보다 오래된 줄은 엔진도 지운다).
export const TAIL_KEEP = 5000
// 화면이 그리는 묶음 크기. 뒤 상한을 넘긴 줄도 이 배수로만 덜어 낸다 — 묶음 경계가 그대로라 뒤 묶음을 다시 그리지 않는다.
export const CHUNK_LINES = 200

// 엔진이 생략 자리에 끼우는 줄(글은 뒤에 바뀐다 — 그래서 화면 글은 dropped 로 다시 만든다).
const MARKER = /^── (출력이 상한을 넘어 가운데를 생략한다|가운데 \d+ 줄 생략) ──$/

export const isOmitMarker = (l: OutputLine): boolean => l.origin === "engine" && MARKER.test(l.text)

// 프로그램이 찍은 몇 번째 줄인가. 엔진은 순번을 1 부터 빈틈없이 매기고 지운 줄의 순번을 다시 쓰지 않는다.
// 생략 줄도 순번 하나를 쓰므로 그 뒤는 하나 뺀다. omitAt = 생략 줄의 순번(없으면 null).
export const lineNumber = (l: OutputLine, omitAt: number | null): number => (omitAt !== null && l.seq > omitAt ? l.seq - 1 : l.seq)

export const omitText = (dropped: number): string => (dropped > 0 ? `가운데 ${dropped}줄 생략` : "출력이 많아 가운데를 생략합니다")

export const lineText = (l: OutputLine, dropped: number): string => (isOmitMarker(l) ? omitText(dropped) : l.text)

// 오류로 보이는 줄. 학습 프로그램(파이썬)이 찍는 꼴만 — 「error: 0.12」 같은 지표 줄은 오류가 아니다.
const ERROR_LINE = /^\s*(Traceback \(most recent call last\):|([A-Za-z_][\w.]*\.)?[A-Z]\w*(Error|Exception)(:|$)|(\[?(ERROR|CRITICAL|FATAL)\b)|입력 오류:)/

export const isErrorLine = (l: OutputLine): boolean => ERROR_LINE.test(l.text)

/** 복사할 글: 시각과 글. */
export const plainText = (lines: readonly OutputLine[], dropped: number): string => lines.map((l) => (isOmitMarker(l) ? lineText(l, dropped) : `${timeOf(l.at)} ${l.text}`)).join("\n")

// 줄 앞 시각(보는 곳 시간대의 시:분:초). 읽지 못하는 값은 빈 글.
export function timeOf(at: string): string {
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return ""
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":")
}

// 새 묶음을 뒤에 붙인다. 이미 받은 순번은 다시 넣지 않는다(순번 틈은 정상).
export function appendOutput(prev: OutputState, batch: OutputBatch, tailKeep = TAIL_KEEP, step = CHUNK_LINES): OutputState {
  let last = prev.lastSeq
  const fresh: OutputLine[] = []
  for (const l of batch.lines) {
    if (l.seq <= last) continue
    fresh.push(l)
    last = l.seq
  }
  const truncated = prev.truncated || batch.truncated
  const dropped = Math.max(prev.dropped, batch.dropped_lines)
  const scope = batch.scope ?? prev.scope
  const expired = prev.expired || batch.expired === true
  if (fresh.length === 0 && truncated === prev.truncated && dropped === prev.dropped && scope === prev.scope && expired === prev.expired) return prev
  let lines = fresh.length === 0 ? prev.lines : prev.lines.concat(fresh)
  if (truncated) {
    const at = lines.findIndex(isOmitMarker)
    const over = at < 0 ? 0 : lines.length - at - 1 - tailKeep
    const cut = over > 0 ? over - (over % step) : 0
    if (cut > 0) lines = lines.slice(0, at + 1).concat(lines.slice(at + 1 + cut))
  }
  return { lines, lastSeq: last, truncated, dropped, scope, expired }
}

// 화면이 묶음 단위로 그리게 자른다(앞 묶음은 줄이 늘어도 다시 그리지 않는다).
export function chunksOf<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}
