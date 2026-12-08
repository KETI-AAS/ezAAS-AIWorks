import { describe, expect, it } from "vitest"

import type { JobListItem } from "@/lib/de/client"

import { compareRows, compareView, pickPrevious, sameConditions } from "./compare"
import type { TrainRunReport } from "./report-body"

// 앞 학습 고르기 · 같은 조건 · 줄 만들기. 못 보는 것: 실제 엔진 보고 몸통(끝 시험이 본다).
const job = (over: Partial<JobListItem>): JobListItem => ({
  job_id: 1, kind: "train", status: "succeeded", processed: null, total: null, cancel_requested: false, error: null,
  created_at: null, started_at: null, finished_at: null, queue_position: null, user_id: null, ai_model_version_id: 7,
  ...over,
})

type ReportOver = { dataset?: number; seed?: number; method?: string; metrics?: Record<string, unknown> | null; ratios?: [number, number, number] }
function report(o: ReportOver = {}): TrainRunReport {
  const r = o.ratios ?? [0.7, 0.1, 0.2]
  return {
    run: { train_run_id: 1, ai_ready_dataset_id: o.dataset ?? 3 },
    recipe: { split_method: o.method ?? "random", time_column: null, train_ratio: r[0], valid_ratio: r[1], test_ratio: r[2], random_seed: 42 },
    result: o.metrics === null ? null : { random_seed: o.seed ?? 42, metrics: o.metrics ?? { accuracy: 0.8 } },
    model_file: null, events: [], container: null, log: null,
  }
}

describe("앞 학습 고르기", () => {
  const cur = { jobId: 10, versionId: 7 }
  it("같은 판 · 성공한 학습 · 이번보다 작은 번호 가운데 가장 큰 것", () => {
    const jobs = [job({ job_id: 3 }), job({ job_id: 8 }), job({ job_id: 5 })]
    expect(pickPrevious(cur, jobs)?.job_id).toBe(8)
  })
  it("다른 판 · 학습이 아닌 것 · 실패 · 이번 또는 이번보다 늦은 잡은 무시한다", () => {
    const jobs = [
      job({ job_id: 9, ai_model_version_id: 8 }),
      job({ job_id: 9, kind: "inference" }),
      job({ job_id: 9, status: "failed" }),
      job({ job_id: 10 }),
      job({ job_id: 12 }),
    ]
    expect(pickPrevious(cur, jobs)).toBeNull()
    expect(pickPrevious(cur, [])).toBeNull()
  })
})

describe("같은 조건", () => {
  it("모두 같으면 ok, 데이터셋이 다르면 데이터가 다름", () => {
    expect(sameConditions(report(), report())).toEqual({ ok: true })
    expect(sameConditions(report(), report({ dataset: 4 }))).toEqual({ ok: false, reason: "데이터가 다릅니다" })
  })
  it("씨앗값 · 방식 · 비율이 다르면 나눔이 다름", () => {
    const bad = { ok: false, reason: "데이터 분할이 다릅니다" }
    expect(sameConditions(report(), report({ seed: 7 }))).toEqual(bad)
    expect(sameConditions(report(), report({ method: "time_based" }))).toEqual(bad)
    expect(sameConditions(report(), report({ ratios: [0.6, 0.2, 0.2] }))).toEqual(bad)
  })
  it("결과 행이 없으면 레시피 씨앗값으로 맞대고, 데이터가 다르면 나눔보다 먼저 말한다", () => {
    expect(sameConditions(report({ metrics: null }), report())).toEqual({ ok: true })
    expect(sameConditions(report({ dataset: 4, seed: 7 }), report())).toEqual({ ok: false, reason: "데이터가 다릅니다" })
  })
})

describe("줄 만들기", () => {
  it("회귀 오차는 낮을수록 좋아서 0.03 → 0.025 는 좋아짐, 숫자는 그대로", () => {
    const rows = compareRows(report({ metrics: { rmse: 0.03, r2: 0.5 } }), report({ metrics: { rmse: 0.025, r2: 0.4 } }))
    expect(rows.map((r) => [r.name, r.label, r.better])).toEqual([
      ["rmse", "평균 제곱근 오차 (RMSE)", "좋아짐"],
      ["r2", "결정 계수 (R²)", "나빠짐"],
    ])
    expect(rows[0]).toMatchObject({ before: 0.03, after: 0.025, diff: 0.025 - 0.03 })
  })
  it("분류는 높을수록 좋고 같으면 같음, 한쪽에만 있는 지표 · 모르는 지표 · 숫자 아닌 값은 뺀다", () => {
    const rows = compareRows(
      report({ metrics: { f1: 0.7, accuracy: 0.8, roc_auc: 0.9, extra: 1, mae: "x" } }),
      report({ metrics: { f1: 0.75, accuracy: 0.8, roc_auc: 0.85, extra: 2, mae: 1 } }),
    )
    expect(rows.map((r) => [r.name, r.better])).toEqual([["accuracy", "같음"], ["f1", "좋아짐"], ["roc_auc", "나빠짐"]])
  })
})

describe("비교 보기", () => {
  const prevJob = job({ job_id: 5 })
  it("앞 학습이 없으면 까닭 한 줄", () => {
    expect(compareView(null, null, report())).toEqual({ kind: "none", reason: "이 모델의 앞 학습이 없습니다" })
  })
  it("데이터 · 나눔이 다르면 까닭 한 줄", () => {
    expect(compareView(prevJob, report({ dataset: 9 }), report())).toEqual({ kind: "none", reason: "데이터가 다릅니다" })
    expect(compareView(prevJob, report({ seed: 1 }), report())).toEqual({ kind: "none", reason: "데이터 분할이 다릅니다" })
  })
  it("분류 지표만이면 막대 눈금 · 회귀면 막대 없음 · 겹치는 지표가 없으면 까닭", () => {
    const cls = compareView(prevJob, report({ metrics: { accuracy: 0.8, f1: 0.7 } }), report({ metrics: { accuracy: 0.85, f1: 0.7 } }))
    expect(cls.kind === "rows" && cls.ratioScale).toBe(true)
    const reg = compareView(prevJob, report({ metrics: { rmse: 0.03 } }), report({ metrics: { rmse: 0.025 } }))
    expect(reg.kind === "rows" && reg.ratioScale).toBe(false)
    const mixed = compareView(prevJob, report({ metrics: { rmse: 1, r2: 0.5 } }), report({ metrics: { rmse: 1, r2: 0.5 } }))
    expect(mixed.kind === "rows" && mixed.ratioScale).toBe(false)
    expect(compareView(prevJob, report({ metrics: null }), report())).toEqual({ kind: "none", reason: "맞대어 볼 지표가 없습니다" })
  })
})
