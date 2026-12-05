import { expect, test } from "vitest"

import { assetPairs, datasets, models } from "@/lib/registry-data"
import { presentFilterGroups, datasetFacetValues, datasetFilterGroups, modelFacetValues, pairFacetValues, pairFilterGroups } from "@/lib/registry-facets"

import { toAssetPair, toDataset, toModel } from "./catalog-adapter"
import { datasetItem, modelItem, pairLine } from "./catalog-fixtures"
import { availableSorts, datasetSortValue, modelSortValue, pairSortValue } from "./list-sort"

const keys = (...k: string[]) => k.map((key) => ({ key }))
const shown = <T>(items: T[], options: { key: string }[], valueOf: (item: T, key: string) => number | undefined) =>
  availableSorts(options, items, valueOf).map((o) => o.key)

const dbModel = toModel(modelItem({ metrics: { rmse: 2.5 }, serving: null }))
const dbDataset = toDataset(datasetItem({ file_format: "csv" }))
const dbPair = toAssetPair(pairLine(), dbModel, dbDataset, "ready")

test("진짜 줄만 있으면 값 없는 정렬 단추는 없고, 예시 줄이 있으면 9월 단추가 다 있다", () => {
  expect(shown([dbDataset], keys("latest", "count", "usage"), datasetSortValue)).toEqual(["latest", "count"])
  expect(shown([dbModel], keys("latest", "performance", "usage"), modelSortValue)).toEqual(["latest"])
  expect(shown([dbPair], keys("latest", "downloads", "performance", "used"), pairSortValue)).toEqual(["latest"])
  expect(shown([dbDataset, ...datasets], keys("latest", "count", "usage"), datasetSortValue)).toEqual(["latest", "count", "usage"])
  expect(shown([dbModel, ...models], keys("latest", "performance", "usage"), modelSortValue)).toEqual(["latest", "performance", "usage"])
  expect(shown([dbPair, ...assetPairs], keys("latest", "downloads", "performance", "used"), pairSortValue)).toEqual(["latest", "downloads", "performance", "used"])
})

test("건수순 값은 진짜 줄도 건수이고, 건수가 없는 줄은 값이 없다", () => {
  expect(datasetSortValue(toDataset(datasetItem({ records: 1200 })), "count")).toBe(1200)
  expect(datasetSortValue(toDataset(datasetItem({ records: null })), "count")).toBeUndefined()
})

test("진짜 줄의 거르개는 칸에 있는 값만 낸다 — 짐작한 산업 · 활용 분야 · 공개 범위 · 파일 형식은 없다", () => {
  expect(pairFacetValues(dbPair)).toMatchObject({ industry: [], dataType: [] })
  expect(modelFacetValues(dbModel, "ready")).toMatchObject({ inputType: [], access: [], framework: [dbModel.framework] })
  expect(datasetFacetValues(dbDataset)).toMatchObject({ domain: [], access: [], fileFormat: ["CSV"] })
  expect(presentFilterGroups(pairFilterGroups, [pairFacetValues(dbPair)]).map((g) => g.id)).toEqual(["task"])
  expect(presentFilterGroups(datasetFilterGroups, [datasetFacetValues(dbDataset)]).map((g) => g.id)).toEqual(["task", "dataType", "fileFormat"])
})

test("선택지는 9월 순서이고 목록에 없는 값은 뒤에 붙는다", () => {
  const groups = [{ id: "framework", label: "프레임워크", options: ["PyTorch", "ONNX"] }]
  expect(presentFilterGroups(groups, [{ framework: ["CatBoost"] }, { framework: ["ONNX"] }])[0].options).toEqual(["ONNX", "CatBoost"])
})
