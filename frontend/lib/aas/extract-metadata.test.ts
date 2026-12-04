import { expect, test } from "vitest"

import type { Submodel } from "./aas-types"
import { extractDatasetMeta, extractModelMeta } from "./extract-metadata"

const prop = (idShort: string, value: string) => ({ modelType: "Property", idShort, value })
const box = (idShort: string, value: unknown[]) => ({ modelType: "SubmodelElementCollection", idShort, value })
const sm = (elements: unknown[]) => ({ idShort: "S", id: "s", submodelElements: elements }) as unknown as Submodel

test("버전은 서브모델 바로 아래 값이다 — 안쪽 참조 데이터셋의 Version 이 덮지 않는다", () => {
  const plate = sm([prop("Version", "M-2.0"), box("AIDataset", [box("AIDatasetCollection", [prop("Version", "D-2026.10")])])])
  expect(extractModelMeta(plate).version).toBe("M-2.0")
  expect(extractDatasetMeta(plate).version).toBe("M-2.0")
})

test("바로 아래에 버전이 없거나 자리 표시 글이면 값이 없다", () => {
  expect(extractModelMeta(sm([box("AIDataset", [prop("Version", "D-1")])])).version).toBeUndefined()
  expect(extractModelMeta(sm([prop("Version", "Null")])).version).toBeUndefined()
  expect(extractDatasetMeta(sm([])).version).toBeUndefined()
})
