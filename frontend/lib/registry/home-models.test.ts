import { expect, test } from "vitest"

import { modelItem } from "@/lib/registry/catalog-fixtures"
import { HOME_RECENT_LIMIT, recentRegisteredModels } from "@/lib/registry/home-models"

const item = (n: number, created: string | null, over = {}) =>
  modelItem({ ai_model_id: n, first_version_id: n, name: `m${n}`, latest_version: created ? { ai_model_version_id: n, version: "1.0", created_at: created } : null, ...over })

test("등록한 모델이 없으면 빈 목록 — 홈이 빈 글을 보이는 유일한 경우", () => {
  expect(recentRegisteredModels([])).toEqual([])
})

test("최신순으로 앞 6 개만 자른다(시각까지 봄 · 날짜 없는 줄은 뒤)", () => {
  expect(HOME_RECENT_LIMIT).toBe(6)
  const catalog = [
    item(1, "2026-11-01T00:00:00+00:00"),
    item(2, "2026-11-02T00:00:00+00:00"),
    item(3, "2026-11-03T09:00:00+00:00"),
    item(4, "2026-11-03T15:00:00+00:00"),
    item(5, "2026-11-05T00:00:00+00:00"),
    item(6, "2026-11-06T00:00:00+00:00"),
    item(7, "2026-11-07T00:00:00+00:00"),
    item(8, null),
  ]
  expect(recentRegisteredModels(catalog).map((l) => l.model.id)).toEqual(["reg-7", "reg-6", "reg-5", "reg-4", "reg-3", "reg-2"])
})

test("여섯 개보다 적으면 있는 만큼 · 줄마다 학습 데이터 이름을 함께 준다", () => {
  const lines = recentRegisteredModels([item(1, "2026-11-01T00:00:00+00:00", { dataset: { ai_dataset_id: 4, name: "AI4I 2020" } }), item(2, "2026-11-02T00:00:00+00:00", { dataset: null })])
  expect(lines.map((l) => l.model.id)).toEqual(["reg-2", "reg-1"])
  expect(lines[0].datasetName).toBeUndefined()
  expect(lines[1].datasetName).toBe("AI4I 2020")
})

test("몇 개를 자를지 바꿀 수 있다", () => {
  const catalog = [1, 2, 3].map((n) => item(n, `2026-11-0${n}T00:00:00+00:00`))
  expect(recentRegisteredModels(catalog, 2).map((l) => l.model.id)).toEqual(["reg-3", "reg-2"])
})
