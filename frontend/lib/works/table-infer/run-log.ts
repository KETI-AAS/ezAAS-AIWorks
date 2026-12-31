/**
 * 추론 한 번의 단계 기록. 시각은 포트의 시계(port.now)로 잰 것만 쓴다 — 엔진이 지난 켜기 기록을 주지 않아
 * 예상 · 평균 같은 값은 만들지 않는다. React 없음 · 타이머 없음.
 */
export type RunStepId = "check" | "wake" | "ready" | "send" | "answer"
export type RunStepStatus = "running" | "done" | "failed"

export type RunStep = {
  id: RunStepId
  label: string
  status: RunStepStatus
  /** 포트 시계(ms)로 이 단계가 시작된 때. */
  startedAt: number
  /** 끝난 단계가 걸린 ms. 진행 중이면 null. */
  took: number | null
  /** 덧붙는 말. 예: 엔진 처리 시간 · 실패 까닭. */
  note: string | null
}

export const STEP_LABEL: Record<RunStepId, string> = {
  check: "상태 확인",
  wake: "모델 깨우기 요청",
  ready: "모델 켜짐",
  send: "추론 요청 보냄",
  answer: "답 받음",
}

const STATUS_WORD: Record<RunStepStatus, string> = { running: "진행 중", done: "완료", failed: "실패" }

/** 0.4초 · 12.3초 · 75초. 음수는 0 으로. */
export function secondsText(ms: number): string {
  const s = Math.max(ms, 0) / 1000
  return `${s < 60 ? s.toFixed(1) : Math.round(s)}초`
}

export function openStep(log: readonly RunStep[], id: RunStepId, at: number, note: string | null = null): readonly RunStep[] {
  return [...log, { id, label: STEP_LABEL[id], status: "running", startedAt: at, took: null, note }]
}

/** 진행 중인 id 단계를 끝낸다. 없으면 그대로. */
export function closeStep(log: readonly RunStep[], id: RunStepId, at: number, status: "done" | "failed" = "done", note?: string | null): readonly RunStep[] {
  return log.map((s) => (s.id === id && s.status === "running" ? { ...s, status, took: Math.max(at - s.startedAt, 0), note: note === undefined ? s.note : note } : s))
}

/** 진행 중인 단계를 모두 실패로 끝낸다(오류 · 멈춤 때). */
export function failOpen(log: readonly RunStep[], at: number, note: string | null): readonly RunStep[] {
  return log.map((s) => (s.status === "running" ? { ...s, status: "failed" as const, took: Math.max(at - s.startedAt, 0), note: note ?? s.note } : s))
}

/** 한 줄. 진행 중이면 now 까지 지난 초를 보인다(now 가 없으면 초는 생략). */
export function stepLineText(step: RunStep, now: number | null): string {
  const ms = step.took ?? (now === null ? null : now - step.startedAt)
  const parts = [step.label, STATUS_WORD[step.status]]
  if (ms !== null) parts.push(secondsText(ms))
  if (step.note) parts.push(step.note)
  return parts.join(" · ")
}

export const engineMsText = (ms: number | null | undefined) => (typeof ms === "number" && Number.isFinite(ms) ? `엔진 처리 ${Math.round(ms)}ms` : null)
