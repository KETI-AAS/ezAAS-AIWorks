// registry 0291 — 등록된 모델이 하나도 없을 때 1단계는 예시 줄로 가리지 않고 「등록된 모델이 없습니다」 와 안내 글을 보인다.
// v1 에는 화면 시험 틀(jsdom)이 없어 서버 그리기(renderToStaticMarkup)로 부품이 낸 글자를 본다.
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }))

import { ModelSelectionStep } from "./model-selection-step"

describe("1단계 모델 고르기 — 등록 모델 0 개", () => {
  it("onlyModels 가 비면 안내 글이 나온다", () => {
    const html = renderToStaticMarkup(
      createElement(ModelSelectionStep, {
        selectedModelId: null,
        onSelect: () => undefined,
        onNext: () => undefined,
        onlyModels: [],
        emptyText: "AI 자산 등록에서 모델을 등록하면 여기에서 고를 수 있습니다.",
      }),
    )
    expect(html).toContain("등록된 모델이 없습니다")
    expect(html).toContain("AI 자산 등록에서 모델을 등록하면")
  })
})
