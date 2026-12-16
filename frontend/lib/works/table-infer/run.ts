/**
 * 표 모델 추론 한 번: 꺼져 있으면 켜고 → 보내고 → 큰 추론이면 끝날 때까지 묻고 → 결과를 받는다. React 없음.
 * 어디에 묻는지는 포트가 정한다. 여기에는 타이머가 없고, 다시 묻기 전 기다리는 일도 포트의 몫이다.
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

import type { RunInput } from "./fields"
import { appendStep, type WakeStep } from "./wake-steps"

export type InferencePort = {
  serving(): Promise<DeployEngineResult<ModelVersionStatus>>
  wake(): Promise<DeployEngineResult<ServingAccepted>>
  sleep(): Promise<DeployEngineResult<ServingAccepted>>
  send(input: RunInput): Promise<DeployEngineResult<PredictResponse | PredictAccepted>>
  job(jobId: number): Promise<DeployEngineResult<JobBody>>
  result(ref: { result_id: number } | { job_id: number }): Promise<DeployEngineResult<InferenceResultBody>>
  /** 다음에 물을 때까지 기다린다. */
  pause(seconds: number): Promise<void>
}

export type RunView = {
  phase: "idle" | "waking" | "sending" | "job" | "done" | "failed"
  steps: readonly WakeStep[]
  /** 마지막으로 들은 서빙 상태. 들은 적이 없으면 null. */
  serving: string | null
  job: JobBody | null
  result: InferenceResultBody | null
  error: string | null
}

export const idleView: RunView = { phase: "idle", steps: [], serving: null, job: null, result: null, error: null }

export const isRunning = (view: RunView) => view.phase === "waking" || view.phase === "sending" || view.phase === "job"

const POLL_SECONDS = 2
const MAX_ASKS = 600

class Stop extends Error {}

const failureText = (r: { message: string; deMessage?: string | null }) => r.deMessage || r.message

export async function runTable(
  port: InferencePort,
  input: RunInput,
  before: RunView,
  emit: (view: RunView) => void,
  stopped: () => boolean,
): Promise<void> {
  let view: RunView = { ...before, phase: "waking", job: null, result: null, error: null }
  const set = (patch: Partial<RunView>) => {
    if (stopped()) throw new Stop()
    view = { ...view, ...patch }
    emit(view)
  }
  let asks = 0
  /** 답이 올 때까지 묻는다. 「기다려라」 는 기다렸다 다시 묻고, 오류는 까닭과 함께 끝낸다. */
  const ask = async <T>(call: () => Promise<DeployEngineResult<T>>): Promise<T> => {
    for (;;) {
      if (stopped()) throw new Stop()
      if (++asks > MAX_ASKS) throw new Error("답을 오래 받지 못했어요. 잠시 뒤 다시 실행해 주세요.")
      const r = await call()
      if (r.kind === "ok") return r.data
      if (r.kind === "error") throw new Error(failureText(r))
      await port.pause(r.retryAfterSeconds)
    }
  }

  try {
    set({})
    let asked = false
    for (;;) {
      const { serving } = await ask(() => port.serving())
      set({ steps: appendStep(view.steps, serving), serving: serving.state })
      if (serving.state === "on") break
      if (serving.state === "failed" && asked) {
        throw new Error(`모델을 켜지 못했어요.${serving.error_code ? ` (${serving.error_code})` : ""}`)
      }
      if (!asked && serving.state !== "waking") await ask(() => port.wake())
      else await port.pause(POLL_SECONDS)
      asked = true
    }

    set({ phase: "sending" })
    const sent = await ask(() => port.send(input))
    let ref: { result_id: number } | { job_id: number }
    if ("result_id" in sent) ref = { result_id: sent.result_id }
    else if (typeof sent.done_result_id === "number") ref = { result_id: sent.done_result_id }
    else {
      for (;;) {
        const job = await ask(() => port.job(sent.job_id))
        set({ phase: "job", job })
        if (job.status === "succeeded") break
        if (job.status === "failed") throw new Error(job.error?.message || "큰 추론이 실패했어요.")
        if (job.status === "canceled") throw new Error("큰 추론이 취소됐어요.")
        await port.pause(POLL_SECONDS)
      }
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
    set({ phase: "done", result })
  } catch (e) {
    if (e instanceof Stop || stopped()) return
    view = { ...view, phase: "failed", error: e instanceof Error ? e.message : "실행하지 못했어요." }
    emit(view)
  }
}

/** 모델을 끄고 상태 기록에 한 줄을 더한다. 못 끄면 까닭을 담는다. */
export async function sleepModel(port: InferencePort, view: RunView): Promise<RunView> {
  const asked = await port.sleep()
  if (asked.kind !== "ok") return { ...view, error: asked.kind === "error" ? failureText(asked) : asked.message }
  const read = await port.serving()
  if (read.kind !== "ok") return { ...view, serving: asked.data.state, error: null }
  const { serving } = read.data
  return { ...view, steps: appendStep(view.steps, serving), serving: serving.state, error: null }
}
