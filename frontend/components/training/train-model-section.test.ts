import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"

import { ModelContract } from "@/components/training/train-model-section"
import type { TrainContractView } from "@/lib/de/client"

// 1단계 「고른 모델의 학습 정보」 의 피처 열 목록도 긴 목록 규칙을 따른다(0233): 20줄이 넘으면 앞 다섯 줄 + 「모두 보기」.
const html = (n: number) => {
  const view = {
    trainable: true, reason: null, algorithm: null, problem_type: null, target: null, provenance: "real",
    features: Array.from({ length: n }, (_, i) => ({ name: `열${i}`, dtype: "float" })),
  } as unknown as TrainContractView
  return renderToStaticMarkup(createElement(ModelContract, { state: { kind: "ok", view } }))
}
const rows = (s: string) => (s.match(/data-testid="train-contract-feature"/g) ?? []).length

test("피처 열 20개는 다 보이고 21개는 다섯 줄 + 모두 보기", () => {
  expect(rows(html(20))).toBe(20)
  expect(html(20)).not.toContain("모두 보기")
  expect(rows(html(21))).toBe(5)
  expect(html(21)).toContain("모두 보기(21줄)")
  expect(html(21)).toContain("피처 열 21개")
})
