import { expect, test } from "vitest"

import { toDataset, toModel } from "@/lib/registry/catalog-adapter"
import { datasetItem, modelItem } from "@/lib/registry/catalog-fixtures"
import { HOME_QUERY_MAX, homeFacetValues, matchesSelected, readHomeQuery } from "@/lib/registry/home-search"

test("주소의 q: 앞뒤 빈칸 · 제어 글자를 떼고 서비스 상한에서 자른다", () => {
  expect(readHomeQuery(undefined)).toBe("")
  expect(readHomeQuery("   ")).toBe("")
  expect(readHomeQuery("  진동 분류 ")).toBe("진동 분류")
  expect(readHomeQuery("a\nb\u0000")).toBe("a b")
  expect(readHomeQuery(["첫", "둘"])).toBe("첫")
  expect(readHomeQuery("가".repeat(HOME_QUERY_MAX + 5))).toHaveLength(HOME_QUERY_MAX)
})

test("필터 값: 과제는 한글 · 모르는 데이터 유형과 없는 산업 칸은 어느 선택지에도 넣지 않는다", () => {
  const known = toModel(modelItem({ task_type: "regression", serving: { readiness_state: "ready", modality: "tabular", problem_type: null } }))
  expect(homeFacetValues(known)).toEqual({ industry: [], dataType: ["정형 데이터"], task: ["회귀"] })
  const unknown = toDataset(datasetItem({ task_type: "classification", file_format: null }))
  expect(homeFacetValues(unknown)).toEqual({ industry: [], dataType: [], task: ["분류"] })
})

test("고른 칸마다 하나라도 맞아야 남고, 아무것도 안 고르면 모두 남는다", () => {
  const values = { dataType: ["정형 데이터"], task: ["회귀"] }
  expect(matchesSelected(values, {})).toBe(true)
  expect(matchesSelected(values, { task: [] })).toBe(true)
  expect(matchesSelected(values, { task: ["분류", "회귀"] })).toBe(true)
  expect(matchesSelected(values, { task: ["회귀"], dataType: ["이미지"] })).toBe(false)
})
