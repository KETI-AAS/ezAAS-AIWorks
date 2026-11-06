import { expect, test } from "vitest"

import { models } from "./registry-data"
import { modelFacetValues } from "./registry-facets"

const m = models[0]

test("추론 필터: 준비됨은 가능, 안 됨은 불가능, 모름은 어느 쪽도 아니다", () => {
  expect(modelFacetValues(m, "ready").inference).toEqual(["추론 가능"])
  expect(modelFacetValues(m, "not_ready").inference).toEqual(["추론 불가능"])
  expect(modelFacetValues(m, "unknown").inference).toEqual([])
  expect(modelFacetValues(m).inference).toEqual([])
})
