import { describe, expect, it } from "vitest"

import type { DeResult, JobList, JobListItem } from "@/lib/de/client"

import { loadCompareView, READ_FAILED, type PreviousDeps } from "./previous-run"
import { NO_PREVIOUS } from "./compare"
import type { TrainRunReport } from "./report-body"

// 앞 학습 찾기 순서. 가짜 목록 · 가짜 보고를 넣는다. 못 보는 것: 실제 엔진 응답(끝 시험이 본다).
const job = (id: number): JobListItem => ({
  job_id: id, kind: "train", status: "succeeded", processed: null, total: null, cancel_requested: false, error: null,
  created_at: null, started_at: null, finished_at: null, queue_position: null, user_id: null, ai_model_version_id: 7,
})
const report = (accuracy: number): TrainRunReport => ({
  run: { ai_ready_dataset_id: 3 },
  recipe: { split_method: "random", time_column: null, train_ratio: 0.7, valid_ratio: 0.1, test_ratio: 0.2, random_seed: 42 },
  result: { random_seed: 42, metrics: { accuracy } },
  model_file: null, events: [], container: null, log: null,
})
const ok = <T,>(data: T): DeResult<T> => ({ kind: "ok", status: 200, data })
const fail = <T,>(): DeResult<T> => ({ kind: "error", status: 500, code: "x", message: "m", retryable: false, deMessage: null })
const deps = (items: JobListItem[] | null, prev: TrainRunReport | null): PreviousDeps => ({
  listJobs: async () => (items ? ok<JobList>({ items, next_before: null }) : fail<JobList>()),
  getReport: async () => (prev ? ok(prev) : fail<TrainRunReport>()),
})

describe("앞 학습 맞대기 순서", () => {
  it("같은 판의 앞 학습이 있고 같은 조건이면 줄을 낸다", async () => {
    const v = await loadCompareView(10, 7, report(0.9), deps([job(4), job(8)], report(0.8)))
    expect(v.kind).toBe("rows")
    if (v.kind === "rows") expect(v.rows.map((r) => [r.name, r.before, r.after])).toEqual([["accuracy", 0.8, 0.9]])
  })
  it("앞 학습이 없으면 비교할 수 없음 · 까닭은 앞 학습 없음", async () => {
    expect(await loadCompareView(10, 7, report(0.9), deps([job(12)], null))).toEqual({ kind: "none", reason: NO_PREVIOUS })
  })
  it("목록 읽기 · 앞 보고 읽기가 실패하면 읽지 못했다는 까닭", async () => {
    expect(await loadCompareView(10, 7, report(0.9), deps(null, null))).toEqual({ kind: "none", reason: READ_FAILED })
    expect(await loadCompareView(10, 7, report(0.9), deps([job(8)], null))).toEqual({ kind: "none", reason: READ_FAILED })
  })
})
