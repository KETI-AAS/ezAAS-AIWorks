// React 없는 순수 로직. 대기 재시도 판단.
import type { DeployEngineFail } from "./client"
import { messageForError } from "./messages"
import type { Notice } from "@/lib/inference/run-machine"

// DeployEngine 의 깨우기 상한(serving_wake_timeout_seconds 기본 600초)과 같다. 화면이 먼저 포기하면 DeployEngine 은 켜는데 사용자는 실패로 본다.
export const MAX_TOTAL_WAIT_MS = 600_000

export type WaitDecision = { retry: true; delayMs: number } | { retry: false }

// elapsedMs 는 첫 시도부터 지금까지. 남은 시간이 없으면 멈춘다. 마지막 대기는 남은 시간까지만 기다린다.
export function nextWait(elapsedMs: number, retryAfterSeconds: number): WaitDecision {
  const remaining = MAX_TOTAL_WAIT_MS - elapsedMs
  if (remaining <= 0) return { retry: false }
  return { retry: true, delayMs: Math.min(Math.max(retryAfterSeconds, 0) * 1000, remaining) }
}

// 마지막 실패를 화면 알림으로. 엔진이 본문에 적은 문구는 detail 로 그대로 싣는다.
export function failNotice(r: DeployEngineFail): Notice {
  return { code: r.code, message: r.message || messageForError(r.code, r.status), detail: r.deMessage }
}
