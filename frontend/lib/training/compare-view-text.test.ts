import { describe, expect, it } from "vitest"

import { compareView } from "./compare"
import { compareLines } from "./compare-view-text"
import type { JobListItem } from "@/lib/de/client"
import type { TrainRunReport } from "./report-body"

// 7단계 비교 줄의 글. 회귀 견본(오차 지표 · 막대 없음) · 분류 견본(비율 지표 · 막대). 못 보는 것: 화면 모양(끝 시험이 본다).
const PREV_JOB = { job_id: 4, kind: "train", status: "succeeded", ai_model_version_id: 7 } as JobListItem
function sample(problem: string, metrics: Record<string, number>): TrainRunReport {
  return {
    run: { ai_ready_dataset_id: 3 },
    recipe: { problem_type: problem, split_method: "random", time_column: null, train_ratio: 0.7, valid_ratio: 0.1, test_ratio: 0.2, random_seed: 42 },
    result: { random_seed: 42, primary_metric_name: Object.keys(metrics)[0], metrics },
    model_file: null, events: [], container: null, log: null,
  }
}

describe("전후 비교 줄 글", () => {
  it("회귀 견본: 막대 없이 숫자 줄, rmse 줄면 좋아짐 · r2 줄면 나빠짐, 숫자는 반올림하지 않음", () => {
    const prev = sample("regression", { rmse: 12.5, mae: 8.1, r2: 0.91 })
    const cur = sample("regression", { rmse: 10.25, mae: 8.1, r2: 0.8987654321 })
    const v = compareView(PREV_JOB, prev, cur)
    expect(v.kind).toBe("rows")
    if (v.kind !== "rows") return
    expect(v.ratioScale).toBe(false)
    const lines = compareLines(v.rows, v.ratioScale)
    const by = Object.fromEntries(lines.map((l) => [l.name, l]))
    expect(by.rmse).toMatchObject({ better: "좋아짐", direction: "낮을수록 좋음", beforeText: "12.5", afterText: "10.25", diffText: "-2.25", beforeWidth: null, afterWidth: null })
    expect(by.r2).toMatchObject({ better: "나빠짐", direction: "높을수록 좋음", beforeText: "0.91", afterText: "0.8987654321" })
    expect(by.mae).toMatchObject({ better: "같음", diffText: "0" })
  })
  it("분류 견본: 비율 지표라 막대, 너비는 값 × 100 %, 차이에서 부동소수 잡음을 걷어 낸다", () => {
    const prev = sample("binary_classification", { accuracy: 0.8, f1: 0.7 })
    const cur = sample("binary_classification", { accuracy: 0.9, f1: 0.75 })
    const v = compareView(PREV_JOB, prev, cur)
    expect(v.kind).toBe("rows")
    if (v.kind !== "rows") return
    expect(v.ratioScale).toBe(true)
    const [acc, f1] = compareLines(v.rows, v.ratioScale)
    expect(acc).toMatchObject({ name: "accuracy", better: "좋아짐", direction: "높을수록 좋음", beforeWidth: 80, afterWidth: 90, diffText: "+0.1" })
    expect(f1).toMatchObject({ name: "f1", afterWidth: 75, afterText: "0.75", diffText: "+0.05" })
  })
})
