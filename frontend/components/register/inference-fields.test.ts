import { createElement, isValidElement, type ReactElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

import { inferenceFieldsGap, type InferencePrefill } from "@/lib/aas/ai-submodel"
import { formFromPrefill, lockedFields, parseOutputNames, toInferenceBody, type InferenceForm } from "@/lib/register/inference-fields"

import { InferenceFields } from "./inference-fields"

// 가짜로 본 것: 서버 쪽 그리기(renderToStaticMarkup)와 화면 부품 트리. 브라우저에서 실제로 막히는지는 e2e(register-old-flow.spec.ts).
const FROM_AAS: InferencePrefill = {
  modality: { value: "tabular", source: "aas", from: "Inputs / KindOfInput", raw: "tabular" },
  outputTarget: { value: "label", source: "aas", from: "Metadata / TargetVariable", raw: "label" },
  outputNames: { value: ["label", "prob_P"], source: "aas", from: "Outputs / Dimension1 / Result", raw: "label;prob_P" },
  problem: { value: "classification", source: "aas", from: "Labeled / Classification", raw: null, note: null },
}
const EMPTY: InferencePrefill = {
  modality: { value: "", source: null, from: null, raw: null },
  outputTarget: { value: "", source: null, from: null, raw: null },
  outputNames: { value: [], source: null, from: null, raw: null },
  problem: { value: "", source: null, from: null, raw: null, note: "not_found" },
}
const UNREADABLE: InferencePrefill = {
  ...EMPTY,
  modality: { value: "", source: null, from: "Inputs / KindOfInput", raw: "텍스트" },
  outputNames: { value: [], source: null, from: null, raw: "분류 결과 설명" },
}

const render = (prefill: InferencePrefill, form: InferenceForm = formFromPrefill(prefill), onChange: (f: InferenceForm) => void = () => {}) =>
  createElement(InferenceFields, { form, prefill, gap: null, classNameHints: [], onChange })

/** 칸 하나의 그려진 태그(여는 태그 한 줄). data-testid 가 같은 첫 태그. */
function tagOf(html: string, testId: string): string {
  const m = new RegExp(`<[a-z]+[^>]*data-testid="${testId}"[^>]*>`).exec(html)
  if (!m) throw new Error(`${testId} 를 못 찾음`)
  return m[0]
}
const isDisabled = (html: string, testId: string) => /\sdisabled(=|\s|>)/.test(tagOf(html, testId))

describe("잠글 칸 정하기(lockedFields)", () => {
  it("AAS 가 엔진이 읽는 꼴로 준 입력 종류 · 출력 이름만 잠근다", () => {
    expect(lockedFields(FROM_AAS)).toEqual({ modality: true, outputNames: true })
  })
  it("비었거나 엔진이 읽을 수 없는 AAS 글이면 잠그지 않는다", () => {
    expect(lockedFields(EMPTY)).toEqual({ modality: false, outputNames: false })
    expect(lockedFields(UNREADABLE)).toEqual({ modality: false, outputNames: false })
    expect(lockedFields({ ...FROM_AAS, modality: { value: "", source: null, from: null, raw: "x" } }).modality).toBe(false)
  })
  it("한 칸만 AAS 값이면 그 칸만 잠근다", () => {
    expect(lockedFields({ ...EMPTY, modality: FROM_AAS.modality })).toEqual({ modality: true, outputNames: false })
    expect(lockedFields({ ...EMPTY, outputNames: FROM_AAS.outputNames })).toEqual({ modality: false, outputNames: true })
  })
})

describe("추론 칸 그리기: AAS 에서 가져온 입력 종류 · 출력 이름은 읽기만", () => {
  it("(a) 입력 종류를 AAS 에서 가져왔으면 꺼져 있고 출처 줄은 그대로", () => {
    const html = renderToStaticMarkup(render(FROM_AAS))
    expect(isDisabled(html, "inference-modality")).toBe(true)
    expect(html).toContain("AAS 에서 가져옴 · Inputs / KindOfInput")
    expect(html).toContain('data-testid="inference-modality-locked"')
  })

  it("(b) 출력 이름을 AAS 에서 가져왔으면 꺼져 있고 값 · 출처 줄은 그대로", () => {
    const html = renderToStaticMarkup(render(FROM_AAS))
    expect(isDisabled(html, "inference-names")).toBe(true)
    expect(tagOf(html, "inference-names")).toContain('value="label;prob_P"')
    expect(html).toContain("AAS 에서 가져옴 · Outputs / Dimension1 / Result")
    expect(html).toContain('data-testid="inference-names-locked"')
  })

  it("(c) 둘 다 비었거나 읽을 수 없는 AAS 글이면 켜져 있고 안내 줄도 없다", () => {
    for (const p of [EMPTY, UNREADABLE]) {
      const html = renderToStaticMarkup(render(p))
      expect(isDisabled(html, "inference-modality")).toBe(false)
      expect(isDisabled(html, "inference-names")).toBe(false)
      expect(html).not.toContain("inference-modality-locked")
      expect(html).not.toContain("inference-names-locked")
    }
    expect(renderToStaticMarkup(render(UNREADABLE))).toContain("엔진이 읽을 수 없는 꼴이라 직접 고르세요")
  })

  it("(c) 빈 칸에 적으면 입력 칸의 onChange 가 그 값을 form 에 실어 부른다", () => {
    const onChange = vi.fn()
    const form = formFromPrefill(EMPTY)
    const input = findByTestId(InferenceFields({ form, prefill: EMPTY, gap: null, classNameHints: [], onChange }), "inference-names")
    expect(input).not.toBeNull()
    ;(input!.props as { onChange: (e: unknown) => void }).onChange({ target: { value: "label;prob_P" } })
    expect(onChange).toHaveBeenCalledWith({ ...form, outputNames: "label;prob_P" })
    const body = toInferenceBody({ ...form, outputNames: "label;prob_P" }, EMPTY)
    expect(body.output_dimensions).toEqual({ value: ["label", "prob_P"], source: "screen" })
  })

  it("(d) 출력 대상 · 문제 종류 · 클래스 값은 AAS 에서 가져와도 꺼지지 않는다", () => {
    const html = renderToStaticMarkup(render(FROM_AAS, { ...formFromPrefill(FROM_AAS), classValues: "O;P" }))
    expect(isDisabled(html, "inference-target")).toBe(false)
    expect(isDisabled(html, "inference-problem")).toBe(false)
    expect(isDisabled(html, "inference-class-values")).toBe(false)
    expect(html).not.toContain("inference-target-locked")
    expect(html).not.toContain("inference-problem-locked")
    expect(html).not.toContain("inference-class-values-locked")
  })

  it("(d) 클래스 값 칸은 회귀일 때만 꺼진다(잠금과 무관한 기존 규칙)", () => {
    const html = renderToStaticMarkup(render(FROM_AAS, { ...formFromPrefill(FROM_AAS), problem: "regression" }))
    expect(isDisabled(html, "inference-class-values")).toBe(true)
  })
})

describe("잠긴 칸의 값은 요청 몸통에 그대로 간다", () => {
  it("(e) 잠긴 입력 종류 · 출력 이름은 AAS 값 · source aas 로, 켜 둔 칸은 화면 값 그대로 실린다", () => {
    const form: InferenceForm = { ...formFromPrefill(FROM_AAS), outputTarget: "y", classValues: "O;P" }
    expect(toInferenceBody(form, FROM_AAS)).toEqual({
      modality: { value: "tabular", source: "aas" },
      output_target: { value: "y", source: "screen" },
      output_dimensions: { value: ["label", "prob_P"], source: "aas" },
      problem: { value: "classification", source: "aas" },
      class_values: { value: ["O", "P"], source: "screen" },
    })
  })

  it("(e) 잠긴 칸은 값이 차 있어 「칸이 비었다」 막힘에 걸리지 않는다", () => {
    const form: InferenceForm = { ...formFromPrefill(FROM_AAS), classValues: "O;P" }
    const gap = inferenceFieldsGap({
      modality: form.modality,
      outputTarget: form.outputTarget,
      outputNames: parseOutputNames(form.outputNames),
      problem: form.problem,
      classValues: parseOutputNames(form.classValues),
    })
    expect(gap).toBeNull()
  })
})

// 화면 부품 트리를 펴서 data-testid 가 같은 칸(입력 · 선택 부품)을 찾는다. 이 파일 안의 작은 부품(함수, hook 없음)만 펴고 라이브러리 부품은 펴지 않는다.
const LOCAL = new Set(["InferenceFields", "FieldBox", "SelectBox", "TextBox", "ClassValuesBox"])
function findByTestId(node: ReactNode, testId: string): ReactElement | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = findByTestId(n, testId)
      if (hit) return hit
    }
    return null
  }
  if (!isValidElement(node)) return null
  const props = node.props as { children?: ReactNode; [k: string]: unknown }
  if (props["data-testid"] === testId && "onChange" in props) return node
  if (typeof node.type === "function" && LOCAL.has(node.type.name)) {
    const out = (node.type as (p: unknown) => ReactNode)(props)
    return findByTestId(out, testId)
  }
  return findByTestId(props.children, testId)
}
