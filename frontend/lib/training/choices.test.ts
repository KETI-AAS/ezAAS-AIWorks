import { expect, it } from "vitest"

import type { TrainAlgorithmList } from "@/lib/de/client"

import { metricsFor, splitMethodsOf } from "./choices"

// 엔진 본문 꼴을 그대로 읽는지만 본다. 못 보는 것: 실제 엔진 응답 — 엔진 쪽 계약 시험(설정 목록 = 원본 표)과 끝 시험이 본다.
const LIST: TrainAlgorithmList = {
  algorithms: [],
  metrics: {
    binary_classification: [
      { name: "accuracy", higher_is_better: true },
      { name: "f1", higher_is_better: true },
      { name: "roc_auc", higher_is_better: true },
    ],
    multiclass_classification: [
      { name: "accuracy", higher_is_better: true },
      { name: "f1_macro", higher_is_better: true },
    ],
    regression: [
      { name: "rmse", higher_is_better: false },
      { name: "mae", higher_is_better: false },
      { name: "r2", higher_is_better: true },
    ],
  },
  split_methods: ["random", "time_based"],
}

it("엔진이 준 지표 · 나눔 방식을 그대로 꺼내고, 칸이 없으면 null 로 모름을 알린다", () => {
  expect(metricsFor(LIST, "regression")?.map((m) => [m.name, m.higher_is_better])).toEqual([
    ["rmse", false],
    ["mae", false],
    ["r2", true],
  ])
  expect(metricsFor(LIST, "binary_classification")?.map((m) => m.name)).toEqual(["accuracy", "f1", "roc_auc"])
  expect(metricsFor(LIST, "clustering")).toEqual([])
  expect(splitMethodsOf(LIST)).toEqual(["random", "time_based"])
  expect(metricsFor({}, "regression")).toBeNull()
  expect(splitMethodsOf({})).toBeNull()
})
