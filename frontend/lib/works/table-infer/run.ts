/**
 * 표 모델 추론 한 번: 꺼져 있으면 켜고 → 보내고 → 큰 추론이면 끝날 때까지 묻고 → 결과를 받는다. React 없음.
 * 어디에 묻는지는 포트가 정한다. 여기에는 타이머가 없고, 다시 묻기 전 기다리는 일도 시계도 포트의 몫이다.
 * 단계마다 포트 시계(now)로 잰 시각을 log 에 쌓는다 — 잰 것만 보이고 짐작은 하지 않는다.
 */
import type {
  DeployEngineResult,
  InferenceResultBody,
  JobBody,
  ModelVersionStatus,
  PredictAccepted,
  PredictResponse,
  ServingAccepted,
} from "@/lib/data-source/contract"

import { jobFailureMessage, servingFailureMessage } from "@/lib/deploy-engine/messages"
import { appendOutput, EMPTY_OUTPUT, type OutputPage, type OutputState } from "@/lib/training/output-lines"
import { koreanOr } from "@/lib/text/plain-issue"

import type { RunInput } from "./fields"
import { closeStep, engineMsText, failOpen, openStep, type RunStep } from "./run-log"
import { appendStep, type WakeStep } from "./wake-steps"

export type InferencePort = {
  serving(): Promise<DeployEngineResult<ModelVersionStatus>>
  wake(): Promise<DeployEngineResult<ServingAccepted>>
  sleep(): Promise<DeployEngineResult<ServingAccepted>>
  send(input: RunInput): Promise<DeployEngineResult<PredictResponse | PredictAccepted>>
  job(jobId: number): Promise<DeployEngineResult<JobBody>>
  /** 큰 추론의 프로그램 출력 줄 한 쪽(after 보다 큰 순번부터). 없으면 로그를 읽지 않는다. */
  jobLogs?(jobId: number, after: number): Promise<DeployEngineResult<OutputPage>>
  result(ref: { result_id: number } | { job_id: number }): Promise<DeployEngineResult<InferenceResultBody>>
  /** 다음에 물을 때까지 기다린다. */
  pause(seconds: number): Promise<void>
  /** 지금 시각(ms). 단계마다 걸린 시간을 이 시계로 잰다. 시험이 가짜 시계를 끼운다. */
  now(): number
  /** 돌고 있는 동안 1초마다 부른다(경과 시간 다시 그리기). 돌려주는 함수가 멈춘다. 타이머는 포트에만 있다. */
  watch(onTick: () => void): () => void
}

export type RunView = {
  phase: "idle" | "waking" | "sending" | "job" | "done" | "failed"
  steps: readonly WakeStep[]
  /** 마지막으로 들은 서빙 상태. 들은 적이 없으면 null. */
  serving: string | null
  job: JobBody | null
  /** 큰 추론이 되었을 때 엔진이 남긴 출력 줄. undefined = 읽는 길이 없음(견본 · 큰 추론 아님), null = 읽지 못함. */
  jobLogs?: OutputState | null
  result: InferenceResultBody | null
  error: string | null
  /** 오류의 영어 코드. 화면 글이 아니라 data-error-code 에만 싣는다(시험 · 지원이 읽는다). */
  errorCode?: string | null
  /** 이번 추론에서 잰 단계 기록. 눌러서 시작한 뒤에야 생긴다. */
  log: readonly RunStep[]
  /** 포트 시계(ms)로 누른 때와 끝난 때. */
  startedAt: number | null
  finishedAt: number | null
}

export const idleView: RunView = { phase: "idle", steps: [], serving: null, job: null, result: null, error: null, log: [], startedAt: null, finishedAt: null }

export const isRunning = (view: RunView) => view.phase === "waking" || view.phase === "sending" || view.phase === "job"

const POLL_SECONDS = 2
const MAX_ASKS = 600
/** 한 번에 이어 받는 출력 줄 쪽 수 상한(쪽마다 최대 2000줄). */
const LOG_PAGES = 5

class Stop extends Error {}

/** 사람에게 보일 글 하나와 그 오류의 코드. 코드는 글에 섞지 않는다. */
class RunError extends Error {
  code: string | null
  constructor(message: string, code: string | null) {
    super(message)
    this.code = code
  }
}

/** 엔진 글(deMessage)은 우리말일 때만 쓴다. 영어이거나 코드가 박혀 있으면 코드로 고른 우리말 글(message)을 쓴다. */
const failureText = (r: { message: string; deMessage?: string | null }) => koreanOr(r.deMessage, null) ?? r.message

type Ask = <T>(call: () => Promise<DeployEngineResult<T>>) => Promise<T>

/** 답이 올 때까지 묻는다. 「기다려라」 는 기다렸다 다시 묻고, 오류는 까닭과 함께 끝낸다. 묻는 횟수는 한 흐름 안에서 함께 센다. */
function asker(port: InferencePort, stopped: () => boolean, tooLong: string): Ask {
  let asks = 0
  return async <T>(call: () => Promise<DeployEngineResult<T>>): Promise<T> => {
    for (;;) {
      if (stopped()) throw new Stop()
      if (++asks > MAX_ASKS) throw new Error(tooLong)
      const r = await call()
      if (r.kind === "ok") return r.data
      if (r.kind === "error") throw new RunError(failureText(r), r.code)
      await port.pause(r.retryAfterSeconds)
    }
  }
}

/** 큰 추론 하나를 끝날 때까지 묻는다(진행 · 출력 줄을 보인다). 성공이면 돌아오고, 실패 · 취소면 까닭을 던진다. */
async function followJob(port: InferencePort, jobId: number, ask: Ask, set: (patch: Partial<RunView>) => void, stopped: () => boolean): Promise<void> {
  /**
   * 큰 추론의 출력 줄을 이어 받는다. 묻기(ask)와 따로다 — 한 쪽을 못 읽어도 추론을 실패시키지 않고 묻기 횟수도 쓰지 않는다.
   * 첫 쪽부터 못 읽으면 null(읽지 못함), 일부만 읽었으면 받은 줄까지.
   */
  let logs: OutputState | null = null
  let logAfter = 0
  const pullLogs = async () => {
    if (!port.jobLogs) return
    for (let page = 0; page < LOG_PAGES; page++) {
      if (stopped()) throw new Stop()
      const r = await port.jobLogs(jobId, logAfter)
      if (r.kind !== "ok" || !Array.isArray(r.data?.lines)) break
      logs = appendOutput(logs ?? EMPTY_OUTPUT, r.data)
      const moved = r.data.next_after > logAfter
      logAfter = Math.max(logAfter, r.data.next_after)
      if (!r.data.more || !moved) break
    }
    set({ jobLogs: logs })
  }

  for (;;) {
    const job = await ask(() => port.job(jobId))
    set({ phase: "job", job })
    // 상태를 읽은 뒤에 줄을 읽는다 — 끝났다고 읽은 순간의 줄이 마지막까지 들어온다.
    await pullLogs()
    if (job.status === "succeeded") return
    if (job.status === "failed") throw new RunError(koreanOr(job.error?.message, null) ?? (job.error?.code ? jobFailureMessage(job.error.code) : "큰 추론이 실패했어요."), job.error?.code ?? null)
    if (job.status === "canceled") throw new Error("큰 추론이 취소됐어요.")
    await port.pause(POLL_SECONDS)
  }
}

export async function runTable(
  port: InferencePort,
  input: RunInput,
  before: RunView,
  emit: (view: RunView) => void,
  stopped: () => boolean,
): Promise<void> {
  const began = port.now()
  let view: RunView = { ...before, phase: "waking", job: null, jobLogs: undefined, result: null, error: null, log: openStep([], "check", began), startedAt: began, finishedAt: null }
  const set = (patch: Partial<RunView>) => {
    if (stopped()) throw new Stop()
    view = { ...view, ...patch }
    emit(view)
  }
  const ask = asker(port, stopped, "답을 오래 받지 못했어요. 잠시 뒤 다시 추론해 주세요.")

  const stateWord: Record<string, string> = { off: "꺼져 있음", waking: "켜지는 중", on: "켜져 있음", sleeping: "꺼지는 중", failed: "실패 상태" }
  const open = (id: Parameters<typeof openStep>[1], at = port.now()) => set({ log: openStep(view.log, id, at) })
  const close = (id: Parameters<typeof closeStep>[1], status: "done" | "failed" = "done", note?: string | null) => set({ log: closeStep(view.log, id, port.now(), status, note) })
  const isOpen = (id: string) => view.log.some((s) => s.id === id)

  try {
    set({})
    let asked = false
    let first = true
    for (;;) {
      const { serving } = await ask(() => port.serving())
      set({ steps: appendStep(view.steps, serving), serving: serving.state })
      if (first) {
        close("check", "done", stateWord[serving.state] ?? null)
        first = false
      }
      if (serving.state === "on") {
        if (isOpen("ready")) close("ready")
        break
      }
      if (serving.state === "failed" && asked) {
        close("ready", "failed", null)
        throw new RunError(`모델을 켜지 못했어요. ${servingFailureMessage(serving.error_code)}`, serving.error_code ?? null)
      }
      if (serving.state === "sleeping") {
        // 끄는 중에는 켜기를 받지 않는다. 다 꺼질 때까지 되묻고, 꺼지면 그때 켠다.
        asked = false
        await port.pause(POLL_SECONDS)
        continue
      }
      if (!asked && serving.state !== "waking") {
        const wakeAt = port.now()
        // 켜는 중에 누가 꺼서 다시 켜는 것이면 단계 줄은 처음 것을 이어 쓴다.
        if (!view.log.some((s) => s.id === "wake")) open("wake", wakeAt)
        try {
          await ask(() => port.wake())
        } catch (e) {
          // 상태를 읽은 뒤 꺼지기 시작했으면 엔진이 거절한다 — 위로 돌아가 다 꺼지기를 기다린다.
          if (!(e instanceof RunError) || e.code !== "serving.cannot_wake") throw e
          await port.pause(POLL_SECONDS)
          continue
        }
        close("wake")
        if (!isOpen("ready")) open("ready", wakeAt)
      } else {
        if (!isOpen("ready")) open("ready")
        await port.pause(POLL_SECONDS)
      }
      asked = true
    }

    set({ phase: "sending" })
    open("send")
    const sent = await ask(() => port.send(input))
    close("send")
    open("answer")
    let ref: { result_id: number } | { job_id: number }
    if ("result_id" in sent) ref = { result_id: sent.result_id }
    else if (typeof sent.done_result_id === "number") ref = { result_id: sent.done_result_id }
    else {
      await followJob(port, sent.job_id, ask, set, stopped)
      ref = { job_id: sent.job_id }
    }

    let result: InferenceResultBody
    try {
      result = await ask(() => port.result(ref))
    } catch (e) {
      // 바로 받은 답은 결과 조회가 실패해도 이미 손에 있다. 걸린 시간만 모른다.
      if (e instanceof Stop || !("result_id" in sent)) throw e
      result = {
        result_id: sent.result_id,
        inference_job_id: null,
        input_row_count: input.rows.length,
        prediction_count: sent.predictions.length,
        predictions: sent.predictions,
        storage_object_id: null,
        execution_ms: null,
        created_at: "",
        provenance: sent.provenance ?? null,
      }
    }
    const end = port.now()
    set({ phase: "done", result, log: closeStep(view.log, "answer", end, "done", engineMsText(result.execution_ms)), finishedAt: end })
  } catch (e) {
    if (e instanceof Stop || stopped()) return
    const end = port.now()
    view = { ...view, phase: "failed", error: e instanceof Error ? koreanOr(e.message, "추론하지 못했어요. 잠시 뒤 다시 해 주세요.") : "추론하지 못했어요.", errorCode: e instanceof RunError ? e.code : null, log: failOpen(view.log, end, null), finishedAt: end }
    emit(view)
  }
}

/** 주소의 job 값 → 작업 번호. 양의 정수 글 하나일 때만이고, 그 밖(없음 · 여럿 · 다른 글)은 null. */
export function jobIdOf(raw: string | string[] | undefined): number | null {
  if (typeof raw !== "string" || !/^[1-9]\d*$/.test(raw)) return null
  const n = Number(raw)
  return Number.isSafeInteger(n) ? n : null
}

/**
 * 이미 보낸 큰 추론을 작업 번호로 다시 연다. 읽기만 한다 — 모델을 켜지도(wake) 입력을 보내지도(send) 않는다.
 * 도는 작업은 끝날 때까지 이어 묻고, 끝났으면 결과, 실패 · 취소 · 없는 작업은 까닭을 보인다.
 * versionId 는 이 화면의 판이다. 결과가 다른 판의 것이면 보이지 않는다.
 * 여기서 걸린 시간은 추론 시간이 아니라서 재지 않는다(startedAt · log 없음).
 */
export async function resumeJob(port: InferencePort, jobId: number, versionId: number, emit: (view: RunView) => void, stopped: () => boolean): Promise<void> {
  let view: RunView = { ...idleView, phase: "job" }
  const set = (patch: Partial<RunView>) => {
    if (stopped()) throw new Stop()
    view = { ...view, ...patch }
    emit(view)
  }
  const ask = asker(port, stopped, "아직 답을 받지 못했어요. 잠시 뒤 화면을 다시 열어 주세요.")
  try {
    set({})
    await followJob(port, jobId, ask, set, stopped)
    const result = await ask(() => port.result({ job_id: jobId }))
    if (typeof result.ai_model_version_id === "number" && result.ai_model_version_id !== versionId) {
      set({ phase: "failed", job: null, jobLogs: undefined, error: "이 작업은 다른 버전의 모델에서 돌린 것이라 여기서는 결과를 보이지 않아요." })
      return
    }
    set({ phase: "done", result })
  } catch (e) {
    if (e instanceof Stop || stopped()) return
    const fallback = "작업을 불러오지 못했어요. 잠시 뒤 화면을 다시 열어 주세요."
    view = { ...view, phase: "failed", error: e instanceof Error ? koreanOr(e.message, fallback) : fallback, errorCode: e instanceof RunError ? e.code : null }
    emit(view)
  }
}

/**
 * 모델을 끄고 「끄는 중」 이 끝날 때까지 사이(port.pause)를 두고 되묻는다. 끝은 꺼짐(끄는 중이 아닌 상태) · 실패 · 횟수 상한 · 멈춤(stopped).
 * 그 사이 바뀐 것은 emit 으로 흘린다. 못 끄면 까닭을 담는다.
 */
export async function sleepModel(port: InferencePort, view: RunView, emit: (view: RunView) => void = () => {}, stopped: () => boolean = () => false): Promise<RunView> {
  const asked = await port.sleep()
  if (asked.kind !== "ok") return { ...view, error: asked.kind === "error" ? failureText(asked) : asked.message, errorCode: asked.code }
  let now: RunView = { ...view, serving: asked.data.state, error: null, errorCode: null }
  for (let asks = 1; !stopped(); asks++) {
    emit(now)
    const read = await port.serving()
    if (stopped()) break
    if (read.kind === "ok") {
      const { serving } = read.data
      now = { ...now, steps: appendStep(now.steps, serving), serving: serving.state }
      if (serving.state === "failed") now = { ...now, error: `모델을 끄지 못했어요. ${servingFailureMessage(serving.error_code)}`, errorCode: serving.error_code ?? null }
    } else if (read.kind === "error" && !read.retryable) {
      if (now.serving === "sleeping") now = { ...now, error: "모델이 꺼졌는지 확인하지 못했어요. 잠시 뒤 화면을 다시 열어 주세요." }
      break
    }
    if (now.serving !== "sleeping") break
    if (asks >= MAX_ASKS) {
      now = { ...now, error: "아직 모델을 끄는 중이에요. 잠시 뒤 화면을 다시 열어 확인해 주세요." }
      break
    }
    await port.pause(read.kind === "ok" || read.kind === "error" ? POLL_SECONDS : read.retryAfterSeconds)
  }
  return now
}

type ServingPatch = Pick<RunView, "serving" | "steps"> & Partial<Pick<RunView, "error" | "errorCode">>

/**
 * 화면을 열 때 서빙 상태를 읽기만 한다(켜지 않는다). 켜는 중 · 끄는 중이면 끝날 때까지 사이를 두고 되묻는다.
 * 처음부터 못 읽거나 꺼져 있으면 아무것도 흘리지 않는다. 도중에 그만두면 serving 을 비워 「켜는 중」 이 남지 않게 한다.
 */
export async function watchServing(port: InferencePort, emit: (patch: ServingPatch) => void, stopped: () => boolean): Promise<void> {
  let steps: readonly WakeStep[] = []
  let moving: "waking" | "sleeping" | null = null
  for (let asks = 1; !stopped(); asks++) {
    const read = await port.serving()
    if (stopped()) return
    if (read.kind === "ok") {
      const { serving } = read.data
      const state = serving.state
      if (!moving && state !== "waking" && state !== "sleeping") {
        if (state === "on") emit({ serving: state, steps })
        return
      }
      steps = appendStep(steps, serving)
      if (state === "failed") {
        emit({ serving: state, steps, error: `모델을 ${moving === "waking" ? "켜지" : "끄지"} 못했어요. ${servingFailureMessage(serving.error_code)}`, errorCode: serving.error_code ?? null })
        return
      }
      emit({ serving: state, steps })
      if (state !== "waking" && state !== "sleeping") return
      moving = state
    } else if (read.kind === "error" && (!moving || !read.retryable)) {
      if (moving) emit({ serving: null, steps, error: "모델 상태를 확인하지 못했어요. 잠시 뒤 화면을 다시 열어 주세요." })
      return
    }
    if (asks >= MAX_ASKS) {
      if (moving) emit({ serving: null, steps, error: `아직 모델을 ${moving === "waking" ? "켜는" : "끄는"} 중이에요. 잠시 뒤 화면을 다시 열어 확인해 주세요.` })
      return
    }
    await port.pause(read.kind === "ok" || read.kind === "error" ? POLL_SECONDS : read.retryAfterSeconds)
  }
}
