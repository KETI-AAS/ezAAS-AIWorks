// 추론 한 번의 흐름을 정하는 상태 기계. React 없음.
// 화면에 나오는 숫자는 DE 가 준 값만 담는다. 퍼센트도 DE 의 processed · total 에서 나눈 것뿐이다.

// uploading: 파일을 먼저 올리는 중(파일 입력만). 올리기가 끝나면 sending 으로 넘어간다.
export type Phase = "idle" | "uploading" | "sending" | "waiting" | "job" | "done" | "canceled" | "error"
export type Notice = {
  code: string
  message: string
  detail?: string | null
  // 켜는 중 알림일 때 엔진이 말한 예상 초(Retry-After). 화면이 「엔진 예상 약 N초」 로 보인다.
  retryAfterSeconds?: number
}
export type JobInfo = {
  id: number
  // 다시 붙은 직후에는 아직 읽지 못해 "unknown" 이다.
  status: string
  processed: number | null
  total: number | null
  error: Notice | null
  // 기다리는 중일 때 DE 가 주는 대략의 순번. 없으면 보이지 않는다.
  queuePosition?: number | null
  // 시도 번호 · 이번 시도가 0 부터 다시 세는지 · 일꾼 소식이 끊긴 초(엔진 시계). 옛 엔진은 없다.
  attempt?: number | null
  restarted?: boolean
  silentSeconds?: number | null
}
export type Step = { at: string; from: string | null; to: string; reason: string | null }
// rows: 줄 목록을 받았다 · file: 파일로 저장돼 본문이 없다 · missing: DE 가 아직 본문 경로를 주지 않는다
export type ResultKind = "rows" | "file" | "missing"

import { weakestProvenance, type Provenance } from "@/lib/inference/provenance"

export type RunState = {
  phase: Phase
  rows: Record<string, unknown>[]
  startedAt: number | null
  endedAt: number | null
  wait: Notice | null
  error: Notice | null
  job: JobInfo | null
  steps: Step[]
  cancelRequested: boolean
  cancelError: string | null
  // 잡 상태를 연달아 읽지 못했을 때. 다시 시도 버튼을 보인다.
  readError: string | null
  doneResultId: number | null
  donePredictions: unknown[]
  // 다시 붙은 실행인데 앞 조각을 읽지 못했을 때의 말. 이때 아래 줄은 앞 조각만큼 어긋날 수 있다.
  doneError: string | null
  // 새로 고침이나 알림 종으로 다시 붙은 실행. 처음부터 잰 시간이 없다.
  reattached: boolean
  // 결과를 읽을 때 DE 가 준 실행 시간(ms).
  executionMs: number | null
  resultId: number | null
  resultKind: ResultKind | null
  storageObjectId: number | null
  // 앞 조각 답이 먼저, 잡의 답이 뒤. 파일로 낸 결과나 본문이 없을 때는 앞 조각만 있다.
  predictions: unknown[]
  // 결과의 출처. 끝난 결과에만 값이 있다. 없다고 real 이 아니다.
  provenance: Provenance | null
  // 앞 조각(도중에 넘겨 먼저 끝난 것)의 출처. 읽지 못했으면 null 이고 합칠 때 unknown 으로 친다.
  doneProvenance: Provenance | null
}

export const INITIAL: RunState = {
  phase: "idle",
  rows: [],
  startedAt: null,
  endedAt: null,
  wait: null,
  error: null,
  job: null,
  steps: [],
  cancelRequested: false,
  cancelError: null,
  readError: null,
  doneResultId: null,
  donePredictions: [],
  doneError: null,
  reattached: false,
  executionMs: null,
  resultId: null,
  resultKind: null,
  storageObjectId: null,
  predictions: [],
  provenance: null,
  doneProvenance: null,
}

export type Action =
  | { type: "start"; rows: Record<string, unknown>[]; now: number; upload?: boolean }
  | { type: "uploaded" }
  | { type: "wait"; notice: Notice }
  | { type: "ok"; resultId: number; predictions: unknown[]; now: number; provenance?: unknown }
  | { type: "accepted"; jobId: number; status: string; doneResultId: number | null; donePredictions: unknown[]; doneProvenance?: unknown }
  | { type: "attach"; jobId: number; doneResultId?: number | null; now: number }
  | { type: "done_loaded"; predictions: unknown[]; provenance?: unknown }
  | { type: "done_failed"; message: string }
  | { type: "fail"; notice: Notice; now: number }
  | { type: "step"; step: Step }
  | { type: "progress"; status: string | null; processed: number | null; total: number | null; queuePosition?: number | null; attempt?: number | null; restarted?: boolean; silentSeconds?: number | null }
  | { type: "cancel_requested" }
  | { type: "cancel_failed"; message: string }
  | { type: "read_failed"; message: string }
  | { type: "settled"; job: JobInfo; now: number }
  | { type: "result"; resultId: number; kind: ResultKind; predictions: unknown[] | null; storageObjectId: number | null; executionMs?: number | null; now: number; provenance?: unknown }
  | { type: "reset" }

const isTerminal = (s: string) => s === "succeeded" || s === "failed" || s === "canceled"
export const isTerminalStatus = isTerminal

const STATUS_WORD: Record<string, string> = {
  queued: "대기 중",
  starting: "모델 준비 중",
  running: "추론 중",
  succeeded: "완료",
  failed: "실패",
  canceled: "취소됨",
}
export function statusWord(status: string): string {
  return STATUS_WORD[status] ?? (status === "unknown" ? "상태를 읽는 중" : status)
}

// 취소 버튼은 대기와 실행 중에만. 띄우는 중은 DE 가 409 로 막는다.
export const canCancel = (status: string) => status === "queued" || status === "running"

// total 을 알고 0 보다 클 때만 값이 있다. 아니면 상태 말만 보인다.
export function progressOf(job: Pick<JobInfo, "processed" | "total">): { processed: number; total: number; percent: number } | null {
  if (job.total === null || job.total <= 0 || job.processed === null) return null
  const processed = Math.min(Math.max(job.processed, 0), job.total)
  return { processed, total: job.total, percent: Math.round((processed / job.total) * 100) }
}

// 기다리는 중이고 순번이 있을 때만 말이 있다. 대략의 값이라 「약」을 붙인다.
export function queueWord(job: Pick<JobInfo, "status" | "queuePosition">): string | null {
  const n = job.queuePosition
  return job.status === "queued" && typeof n === "number" && Number.isFinite(n) && n > 0 ? `대기 약 ${Math.round(n)}번째` : null
}

// 걸린 시간으로 보일 값. 이 화면에서 처음부터 잰 것만 쓰고, 다시 붙은 실행은 DE 가 준 실행 시간을 쓴다.
export function shownDuration(s: Pick<RunState, "reattached" | "startedAt" | "endedAt" | "executionMs">): { ms: number; fromDe: boolean } | null {
  if (s.reattached) return s.executionMs === null ? null : { ms: s.executionMs, fromDe: true }
  return s.startedAt !== null && s.endedAt !== null ? { ms: s.endedAt - s.startedAt, fromDe: false } : null
}

// 앞 조각이 있는 실행인가. 있으면 그 출처도 합친다(읽지 못한 앞 조각은 unknown).
const hasDonePart = (s: Pick<RunState, "doneResultId" | "donePredictions">) => s.doneResultId !== null || s.donePredictions.length > 0

export const mergePredictions = (done: unknown[], job: unknown[]): unknown[] => [...done, ...job]

export function elapsedSeconds(startedAt: number | null, endedAt: number | null, now: number): number {
  if (startedAt === null) return 0
  return Math.max(0, Math.floor(((endedAt ?? now) - startedAt) / 1000))
}

const inFlight = (p: Phase) => p === "sending" || p === "waiting"

export function reduce(state: RunState, a: Action): RunState {
  switch (a.type) {
    case "reset":
      return INITIAL
    case "start":
      if (state.phase === "uploading" || state.phase === "sending" || state.phase === "waiting" || state.phase === "job") return state
      return { ...INITIAL, phase: a.upload ? "uploading" : "sending", rows: a.rows, startedAt: a.now }
    case "uploaded":
      return state.phase === "uploading" ? { ...state, phase: "sending" } : state
    case "attach":
      if (state.phase !== "idle") return state
      return {
        ...INITIAL,
        phase: "job",
        startedAt: a.now,
        reattached: true,
        doneResultId: a.doneResultId ?? null,
        job: { id: a.jobId, status: "unknown", processed: null, total: null, error: null },
      }
    case "done_loaded":
      return state.phase === "job" ? { ...state, donePredictions: a.predictions, predictions: a.predictions, doneError: null, doneProvenance: weakestProvenance([a.provenance]) } : state
    case "done_failed":
      return state.phase === "job" ? { ...state, doneError: a.message } : state
    case "wait":
      return inFlight(state.phase) ? { ...state, phase: "waiting", wait: a.notice } : state
    case "ok":
      if (!inFlight(state.phase)) return state
      return {
        ...state,
        phase: "done",
        wait: null,
        endedAt: a.now,
        resultId: a.resultId,
        resultKind: "rows",
        predictions: a.predictions,
        provenance: weakestProvenance([a.provenance]),
      }
    case "accepted":
      if (!inFlight(state.phase)) return state
      return {
        ...state,
        phase: "job",
        wait: null,
        job: { id: a.jobId, status: a.status, processed: null, total: null, error: null },
        doneResultId: a.doneResultId ?? null,
        donePredictions: a.donePredictions,
        predictions: a.donePredictions,
        // 202 에 끝난 조각이 없으면 값이 없다. 그때는 합칠 앞 조각도 없다.
        doneProvenance: a.doneResultId !== null || a.donePredictions.length > 0 ? weakestProvenance([a.doneProvenance]) : null,
      }
    case "fail":
      if (state.phase === "idle" || state.phase === "done") return state
      return { ...state, phase: "error", wait: null, error: a.notice, endedAt: a.now }
    case "step":
      return state.phase === "job" ? { ...state, steps: [...state.steps, a.step] } : state
    case "progress": {
      if (state.phase !== "job" || !state.job) return state
      const j = state.job
      return {
        ...state,
        job: {
          ...j,
          status: a.status ?? j.status,
          processed: a.processed ?? j.processed,
          total: a.total ?? j.total,
          // 순번은 그때그때의 값이다. 이번 알림에 없으면 지운다.
          queuePosition: a.queuePosition ?? null,
          // 줄어든 숫자는 그대로 받고, 까닭(다시 시작)을 같이 싣는다. 시도 · 소식 없음도 그때그때의 값이다.
          attempt: a.attempt ?? j.attempt ?? null,
          restarted: a.restarted ?? false,
          silentSeconds: a.silentSeconds ?? null,
        },
      }
    }
    case "cancel_requested":
      return state.phase === "job" ? { ...state, cancelRequested: true, cancelError: null } : state
    case "cancel_failed":
      return state.phase === "job" ? { ...state, cancelError: a.message } : state
    case "read_failed":
      return state.phase === "job" ? { ...state, readError: a.message } : state
    case "settled": {
      if (state.phase !== "job") return state
      const base = { ...state, job: a.job, readError: null }
      if (a.job.status === "failed") {
        const error = a.job.error ?? { code: "job.failed", message: "작업이 실패했습니다." }
        return { ...base, phase: "error", error, endedAt: a.now }
      }
      if (a.job.status === "canceled") return { ...base, phase: "canceled", endedAt: a.now }
      return base
    }
    case "result":
      if (state.phase !== "job" || state.job?.status !== "succeeded") return state
      return {
        ...state,
        phase: "done",
        endedAt: a.now,
        resultId: a.resultId,
        resultKind: a.kind,
        storageObjectId: a.storageObjectId,
        executionMs: a.executionMs ?? null,
        predictions: a.predictions ? mergePredictions(state.donePredictions, a.predictions) : state.donePredictions,
        provenance: weakestProvenance(hasDonePart(state) ? [a.provenance, state.doneProvenance] : [a.provenance]),
      }
  }
}
