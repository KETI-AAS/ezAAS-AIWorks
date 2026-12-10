// registry 0291 — 등록된 모델이 하나도 없을 때 1단계는 예시 줄로 가리지 않고 「등록된 모델이 없습니다」 와 안내 글을 보인다.
// v1 에는 화면 시험 틀(jsdom)이 없어 서버 그리기(renderToStaticMarkup)로 부품이 낸 글자를 본다.
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }))

import { toModel } from "@/lib/registry/catalog-adapter"
import { parseModel } from "@/lib/registry/catalog-parse"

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

// registry 0284 — 고르기 카드의 프레임워크 줄: 모델 파일 값(화면 이름) · AAS 와 다르면 짧은 표시
describe("1단계 모델 고르기 — 프레임워크 줄", () => {
  const card = (extra: Record<string, unknown>) => {
    const parsed = parseModel({ ai_model_id: 9, first_version_id: 90, name: "지어낸 모델", version_count: 1, ...extra })!
    return renderToStaticMarkup(
      createElement(ModelSelectionStep, { selectedModelId: null, onSelect: () => undefined, onNext: () => undefined, onlyModels: [toModel(parsed)] }),
    )
  }
  const frameworkRow = (html: string) => html.slice(html.indexOf('data-testid="select-card-framework"'))

  it("파일 값이 AAS 와 다르면 화면 이름과 「AAS 와 다름」 이 함께 보인다", () => {
    const html = card({ framework: "catboost", framework_file: "catboost", framework_file_checked: true,
      framework_declared: "scikit-learn 1.7", framework_declared_source: "aas" })
    expect(html).toContain('data-testid="select-card-framework"')
    const row = frameworkRow(html)
    expect(row).toContain(">프레임워크<")
    expect(row).toContain("CatBoost")
    expect(row).toContain("AAS 와 다름")
    expect(row).not.toMatch(/>catboost</)
  })

  it("같으면 표시가 없다", () => {
    const html = card({ framework: "catboost", framework_file: "catboost", framework_file_checked: true,
      framework_declared: "CatBoost 1.2.5", framework_declared_source: "aas" })
    expect(frameworkRow(html)).toContain("CatBoost")
    expect(html).not.toContain("AAS 와 다름")
  })
})
