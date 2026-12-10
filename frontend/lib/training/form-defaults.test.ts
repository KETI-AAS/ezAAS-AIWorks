// 학습 6단계 문턱 적기(walk 서버1 · 12-10): 처음 열면 꺼져 있어, 엔진이 지표 목록을 줘도 빈 문턱 때문에 「학습 시작」 이 멈추지 않는다.
import { describe, expect, it } from "vitest"

import type { TrainAlgorithmList, TrainMetric } from "@/lib/de/client"

import { EMPTY_FORM, formFromContract } from "./form-defaults"
import { buildTrainRunBody } from "./request-body"
import type { LockedContract } from "./train-contract"

const LOCKED: LockedContract = { versionId: 7, algorithm: "algo_a", problemType: "regression", target: "col_y", params: [] }
const METRIC: TrainMetric = { name: "rmse", higher_is_better: false }
const LIST: TrainAlgorithmList = { algorithms: [], metrics: { regression: [METRIC] } }

describe("문턱 적기 기본값", () => {
  it("처음 열면 꺼짐 — 지표 목록이 와도 그대로이고 시작 단추가 문턱 때문에 막히지 않는다", () => {
    const form = { ...formFromContract(LOCKED, LIST, EMPTY_FORM), composition: "3", dataset: "5" }
    expect(form.validationOn).toBe(false)
    const built = buildTrainRunBody(form, LOCKED, [METRIC])
    const fields = built.ok ? [] : built.errors.map((e) => e.field)
    expect(fields).not.toContain("threshold")
    expect(fields).not.toContain("metric")
    expect(built.ok).toBe(true)
  })
})
