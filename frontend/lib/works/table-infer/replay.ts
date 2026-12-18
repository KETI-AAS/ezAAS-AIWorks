/**
 * 받은 기록을 그대로 돌려주는 포트. 값은 하나도 갖지 않는다 — 전부 데이터 입구가 준다.
 * 저장해 둔 입력에만 저장해 둔 답을 주고, 다른 입력에는 답이 없다고 말한다. 시간을 흉내 내지 않는다.
 */
import type { DeployEngineResult, InferenceReplay, ModelVersionStatus } from "@/lib/data-source/contract"

import type { Row } from "./fields"
import type { InferencePort } from "./run"

const canonical = (rows: Row[]) =>
  JSON.stringify(rows.map((row) => Object.keys(row).sort().map((key) => [key, row[key]])))

const ok = <T>(data: T): DeployEngineResult<T> => ({ kind: "ok", status: 200, data })
const refuse = <T>(code: string, message: string): DeployEngineResult<T> => ({
  kind: "error",
  status: 422,
  code,
  message,
  retryable: false,
  deMessage: null,
})

/** now 는 단계 시간을 재는 시계(ms). 시험이 가짜 시계를 끼운다. 견본은 기다리지 않아 1초마다 부르기(watch)는 하지 않는다. */
export function replayPort(data: InferenceReplay, versionId: number, now: () => number = Date.now): InferencePort {
  let serving: ModelVersionStatus["serving"] = data.off
  let queue: ModelVersionStatus["serving"][] = []
  let answer: InferenceReplay["answers"][number] | null = null
  let jobAsks = 0
  // 끈 뒤의 상태 바뀜에는 저장해 둔 시각이 맞지 않는다. 시각 없이 들려준다.
  let slept = false
  const JOB_ID = 1

  return {
    async serving() {
      serving = queue.shift() ?? serving
      return ok({ ai_model_version_id: versionId, prepare: null, serving })
    },
    async wake() {
      queue = data.wake.map((s) => (slept ? { ...s, changed_at: null } : s))
      return ok({ ai_model_version_id: versionId, state: "waking" })
    },
    async sleep() {
      queue = []
      serving = { ...data.off, changed_at: null }
      slept = true
      return ok({ ai_model_version_id: versionId, state: serving.state })
    },
    async send(input) {
      const key = canonical(input.rows)
      answer = data.answers.find((a) => canonical(a.rows) === key) ?? null
      if (!answer) return refuse("replay.no_answer", data.noAnswer)
      jobAsks = 0
      if (answer.asJob) return ok({ job_id: JOB_ID, kind: "batch", status: "queued" })
      return ok({ result_id: JOB_ID, predictions: answer.predictions })
    },
    async job(jobId) {
      const total = answer?.rows.length ?? 0
      jobAsks += 1
      return jobAsks === 1
        ? ok({ job_id: jobId, status: "running", processed: Math.floor(total / 2), total })
        : ok({ job_id: jobId, status: "succeeded", processed: total, total })
    },
    async result() {
      if (!answer) return refuse("replay.no_answer", data.noAnswer)
      return ok({
        result_id: JOB_ID,
        inference_job_id: answer.asJob ? JOB_ID : null,
        input_row_count: answer.rows.length,
        prediction_count: answer.predictions.length,
        predictions: answer.predictions,
        storage_object_id: null,
        execution_ms: answer.executionMs,
        created_at: "",
      })
    },
    async pause() {},
    now,
    watch: () => () => {},
  }
}
