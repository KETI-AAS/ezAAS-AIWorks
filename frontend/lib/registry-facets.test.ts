import { expect, test } from "vitest"

import { assetPairs, models } from "./registry-data"
import { modelFacetValues, pairFacetValues, pairFilterGroups } from "./registry-facets"

const m = models[0]

test("추론 필터: 준비됨은 가능, 안 됨은 불가능, 모름은 어느 쪽도 아니다", () => {
  expect(modelFacetValues(m, "ready").inference).toEqual(["추론 가능"])
  expect(modelFacetValues(m, "not_ready").inference).toEqual(["추론 불가능"])
  expect(modelFacetValues(m, "unknown").inference).toEqual([])
  expect(modelFacetValues(m).inference).toEqual([])
})

// 짝 목록의 왼쪽 필터(0143): 예전 드롭다운 셋과 같은 칸 · 같은 선택지, 값은 짝의 모델 · 과제에서 온다.
test("짝 필터: 산업 분야 · 데이터 유형 · AI Task 셋이고 모든 견본 짝이 각 칸에 선택지 안의 값을 하나씩 낸다", () => {
  expect(pairFilterGroups.map((g) => g.id)).toEqual(["industry", "dataType", "task"])
  expect(assetPairs.length).toBeGreaterThan(0)
  for (const p of assetPairs) {
    const v = pairFacetValues(p)
    for (const g of pairFilterGroups) {
      expect(v[g.id], `${p.id} ${g.id}`).toHaveLength(1)
      expect(g.options as readonly string[], `${p.id} ${g.id}`).toContain(v[g.id][0])
    }
  }
})
