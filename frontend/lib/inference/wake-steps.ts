// 모델이 켜지는 동안 받은 서빙 상태 바뀜을 시각과 함께 쌓는 순수 부분. React 없음.
// 시각은 엔진이 준 changed_at 만 쓴다 — 없으면 시각 없이 적고 화면 시계로 채우지 않는다.
import { servingFailureMessage } from "@/lib/de/messages"

export type WakeStep = { state: string; at: string | null; errorCode: string | null }
export type WakeEvent = { state: string; changed_at?: string | null; error_code?: string | null }

export const MAX_WAKE_STEPS = 20

const WORD: Record<string, string> = {
  off: "꺼짐",
  waking: "켜는 중",
  on: "켜짐",
  sleeping: "끄는 중",
  failed: "실패",
}

const millis = (at: string | null) => {
  const n = at === null ? Number.NaN : Date.parse(at)
  return Number.isNaN(n) ? null : n
}

// 같은 상태가 이어 오면 거른다. 실패만은 새 시각으로 다시 오면(그 사이를 놓친 새 실패) 마지막 줄을 바꾼다.
// 켜짐까지 갔던 기록 뒤에 다시 켜기 시작하면 새 기록이다. 실패 뒤 다시 켜기는 실패 줄이 남게 이어 적는다.
export function appendStep(prev: readonly WakeStep[], event: WakeEvent): readonly WakeStep[] {
  const next: WakeStep = {
    state: event.state,
    at: event.changed_at ?? null,
    errorCode: event.state === "failed" ? (event.error_code ?? null) : null,
  }
  const last = prev[prev.length - 1]
  if (!last) return [next]
  const before = millis(last.at)
  const now = millis(next.at)
  // 늦게 닿은 옛 읽기는 버린다.
  if (before !== null && now !== null && now < before) return prev
  if (last.state === next.state) {
    const newFailure = next.state === "failed" && before !== null && now !== null && now > before
    return newFailure ? [...prev.slice(0, -1), next] : prev
  }
  if (next.state === "waking" && prev.some((s) => s.state === "on")) {
    return last.state === "off" ? [last, next] : [next]
  }
  return [...prev, next].slice(-MAX_WAKE_STEPS)
}

// 켜진 적도 실패한 적도 켜는 중이던 적도 없으면(처음부터 꺼짐 · 켜짐) 보일 기록이 없다.
export const hasWakeStory = (steps: readonly WakeStep[]) => steps.some((s) => s.state === "waking" || s.state === "failed")

// 켜짐 · 실패 줄에 붙는 「걸린 초」. 바로 앞 「켜는 중」 줄과의 차이이고, 두 시각이 다 있을 때만.
export function tookSeconds(steps: readonly WakeStep[], index: number): number | null {
  const step = steps[index]
  const prev = steps[index - 1]
  if (!step || (step.state !== "on" && step.state !== "failed") || prev?.state !== "waking") return null
  const from = millis(prev.at)
  const to = millis(step.at)
  return from === null || to === null || to < from ? null : Math.round((to - from) / 1000)
}

// hh:mm:ss. now 를 주면 그날이 아닌 시각 앞에 월-일을 붙인다(며칠 전 「꺼짐」 이 오늘로 읽히지 않게).
// timeZone 은 시험용이고 화면은 보는 사람의 시각대다.
export function clockText(at: string | null, timeZone?: string, now?: number): string | null {
  const n = millis(at)
  if (n === null) return null
  const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZone }).format(n)
  if (now === undefined) return clock
  // en-CA 는 yyyy-mm-dd 꼴이다.
  const day = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone })
  return day.format(n) === day.format(now) ? clock : `${day.format(n).slice(5)} ${clock}`
}

export function stepText(step: WakeStep, took: number | null = null, timeZone?: string, now?: number): string {
  const clock = clockText(step.at, timeZone, now)
  const head = `${WORD[step.state] ?? "알 수 없는 상태"}${clock ? ` ${clock}` : ""}`
  const spent = took === null ? "" : ` · 걸린 ${took}초`
  const why = step.state === "failed" ? ` · ${servingFailureMessage(step.errorCode)}` : ""
  return `${head}${spent}${why}`
}
