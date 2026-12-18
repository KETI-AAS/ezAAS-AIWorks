/**
 * 실제 학습 포트 — 같은 출처의 /api/deploy-engine 중계를 통해 DeployEngine 을 부른다(브라우저에서). 주소 · 환경값은 모른다.
 * 꼴은 lib/works/train/replay.ts 의 TrainPort 와 같고, 견본 포트와 같은 흐름 시험이 둘 다 돈다.
 * 시작은 누를 때마다 요청 열쇠(Idempotency-Key) 하나를 붙여 한 번만 보낸다. 오류는 엔진이 준 코드 그대로(client.ts 가 messages.ts 로 글을 고른다). 지어낸 성공 없음.
 * 기다리는 타이머는 이 파일에만 둔다(화면 · 학습 갈래 파일들에는 타이머가 없다는 시험이 있다).
 */
import type { DeployEngineFail, JobBody, TrainRunBody, TrainRunReport } from "@/lib/data-source/contract"
import { newClientKey } from "@/lib/client-key"
import * as engine from "@/lib/deploy-engine/client"
import { appendOutput, EMPTY_OUTPUT, type OutputState } from "@/lib/training/output-lines"
import { runSnapshot } from "@/lib/training/run-snapshot"
import type { TrainPort, TrainResult } from "@/lib/works/train/replay"

export type RealTrainPortOptions = {
  body: TrainRunBody
  /** 학습에 쓰는 데이터셋의 이름(화면이 고른 것). 모르면 null. */
  datasetName: string | null
  /** 다시 읽기 사이에 쉬는 시간(초). */
  intervalSeconds?: number
  /** 다음에 읽을 때까지 기다리는 법. 시험이 바꿔 끼운다. */
  pause?: (seconds: number) => Promise<void>
  /** 누를 때마다 하나인 요청 열쇠. 시험이 바꿔 끼운다. */
  newKey?: () => string
}

/** 한 번에 이어 받는 출력 줄 쪽 수 상한(쪽마다 최대 2000줄). */
const LOG_PAGES = 5
export const POLL_SECONDS = 3

const sleepFor = (seconds: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.max(seconds, 0) * 1000))
const requestKey = () => newClientKey()

const notStarted = (): DeployEngineFail => ({ kind: "error", status: 0, code: "train.not_started", message: "학습을 아직 시작하지 않았어요.", retryable: false, deMessage: null })
const badAnswer = (): DeployEngineFail => ({ kind: "error", status: 0, code: "train.bad_answer", message: "AI 엔진의 답을 읽을 수 없어요. 잠시 뒤 다시 시도해 주세요.", retryable: true, deMessage: null })

export function realTrainPort({ body, datasetName, intervalSeconds = POLL_SECONDS, pause = sleepFor, newKey = requestKey }: RealTrainPortOptions): TrainPort {
  let jobId: number | null = null
  let out: OutputState | null = null
  let after = 0
  let report: TrainRunReport | null = null
  let cancelSent = false

  /** 새 줄을 이어 붙인다. 한 쪽을 못 읽으면 지금까지 받은 줄을 그대로 둔다(상태 읽기를 막지 않는다). */
  async function pullLogs(id: number): Promise<void> {
    for (let page = 0; page < LOG_PAGES; page++) {
      const r = await engine.getTrainRunLogs(id, after)
      if (r.kind !== "ok") return
      out = appendOutput(out ?? EMPTY_OUTPUT, r.data)
      const moved = r.data.next_after > after
      after = Math.max(after, r.data.next_after)
      if (!r.data.more || !moved) return
    }
  }

  async function read(): Promise<TrainResult> {
    if (jobId === null) return notStarted()
    const id = jobId
    const job = await engine.getTrainRun(id)
    if (job.kind !== "ok") return job
    await pullLogs(id)
    const terminal = job.data.status === "succeeded" || job.data.status === "failed" || job.data.status === "canceled"
    if (terminal && report === null) {
      const r = await engine.getTrainRunReport(id)
      if (r.kind === "ok") report = r.data
    }
    return { kind: "ok", status: 200, data: runSnapshot({ job: job.data as JobBody, out, report, datasetName }) }
  }

  return {
    async start() {
      const r = await engine.submitTrainRun(body, newKey())
      if (r.kind !== "ok") return r
      if (!Number.isInteger(r.data.job_id)) return badAnswer()
      jobId = r.data.job_id
      out = null
      after = 0
      report = null
      cancelSent = false
      const job: JobBody = { job_id: r.data.job_id, kind: r.data.kind, status: r.data.status }
      return { kind: "ok", status: r.status, data: runSnapshot({ job, out: null, report: null, datasetName }) }
    },
    read,
    async cancel() {
      if (jobId === null) return notStarted()
      // 멈추기는 한 번만 보낸다. 엔진이 멈췄다고 답할 때까지는 상태만 읽는다.
      if (!cancelSent) {
        const r = await engine.cancelTrainRun(jobId)
        if (r.kind !== "ok") return r
        cancelSent = true
      }
      return read()
    },
    pause: () => pause(intervalSeconds),
  }
}
