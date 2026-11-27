import { expect, it } from "vitest"

import type { ReadyDatasetItem, TrainAlgorithmList } from "@/lib/de/client"

import { datasetLabel, metricsFor, splitMethodsOf } from "./choices"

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

it("데이터셋 줄은 엔진이 비운 칸을 「null」로 찍지 않고 빼며, 이름이 비면 「이름 기록 없음」이다", () => {
  const base: ReadyDatasetItem = {
    ai_ready_dataset_id: 3,
    dataset_build_id: 9,
    name: "개발도구 씨앗",
    version: "v1",
    format: "csv",
    record_count: 1000,
    column_count: 8,
    size_bytes: 1,
    created_at: "2026-11-10T00:00:00Z",
  }
  expect(datasetLabel(base)).toBe("개발도구 씨앗 · v1 · csv · 1000행 · 번호 3")
  expect(datasetLabel({ ...base, version: null, record_count: null })).toBe("개발도구 씨앗 · csv · 번호 3")
  expect(datasetLabel({ ...base, name: null, version: " ", format: null, record_count: 0 })).toBe(
    "이름 기록 없음 · 0행 · 번호 3",
  )
})

it("데이터셋 이름이 「Null」 같은 빈 자리 글이면 「이름 없음(AAS 값 Null)」 로 찍는다", () => {
  const base: ReadyDatasetItem = {
    ai_ready_dataset_id: 3, dataset_build_id: 9, name: "Null", version: "v1", format: "csv", record_count: 5, column_count: 2, size_bytes: 1, created_at: "2026-11-10T00:00:00Z",
  }
  expect(datasetLabel(base)).toBe("이름 없음(AAS 값 Null) · v1 · csv · 5행 · 번호 3")
  expect(datasetLabel({ ...base, name: "nullable sensors" })).toBe("nullable sensors · v1 · csv · 5행 · 번호 3")
})
