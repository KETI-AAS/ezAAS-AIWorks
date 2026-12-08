import { createElement, isValidElement, type ReactElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

import { inferenceFieldsGap, type InferenceGapField, type InferencePrefill } from "@/lib/aas/ai-submodel"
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
    expect(lockedFields(FROM_AAS)).toEqual({ modality: true, outputNames: true, classValues: false })
  })
  it("비었거나 엔진이 읽을 수 없는 AAS 글이면 잠그지 않는다", () => {
    expect(lockedFields(EMPTY)).toEqual({ modality: false, outputNames: false, classValues: false })
    expect(lockedFields(UNREADABLE)).toEqual({ modality: false, outputNames: false, classValues: false })
    expect(lockedFields({ ...FROM_AAS, modality: { value: "", source: null, from: null, raw: "x" } }).modality).toBe(false)
  })
  it("한 칸만 AAS 값이면 그 칸만 잠근다", () => {
    expect(lockedFields({ ...EMPTY, modality: FROM_AAS.modality })).toEqual({ modality: true, outputNames: false, classValues: false })
    expect(lockedFields({ ...EMPTY, outputNames: FROM_AAS.outputNames })).toEqual({ modality: false, outputNames: true, classValues: false })
  })
  it("라벨은 AAS 에서 읽은 값이 두 개 이상일 때만 잠근다 — 하나뿐이면 라벨 두 개 이상 규칙에 막다른 길이 되므로 풀어 둔다(0256)", () => {
    expect(lockedFields(EMPTY, "O;P").classValues).toBe(true)
    expect(lockedFields(EMPTY, "a;b;c").classValues).toBe(true)
    expect(lockedFields(EMPTY, "O").classValues).toBe(false)
    expect(lockedFields(EMPTY, " ; ").classValues).toBe(false)
    expect(lockedFields(EMPTY, "").classValues).toBe(false)
  })
})

describe("추론 칸 그리기: AAS 에서 가져온 입력 종류 · 출력 이름은 읽기만", () => {
  it("(a) 입력 종류를 AAS 에서 가져왔으면 꺼져 있고 출처 줄은 그대로", () => {
    const html = renderToStaticMarkup(render(FROM_AAS))
    expect(isDisabled(html, "inference-modality")).toBe(true)
    expect(html).toContain("AAS 에서")
    expect(html).toContain('data-testid="inference-modality-locked"')
  })

  it("(b) 출력 이름을 AAS 에서 가져왔으면 꺼져 있고 값 · 출처 줄은 그대로", () => {
    const html = renderToStaticMarkup(render(FROM_AAS))
    expect(isDisabled(html, "inference-names")).toBe(true)
    expect(tagOf(html, "inference-names")).toContain('value="label;prob_P"')
    expect(html).toContain("AAS 에서")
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

  it("(d) 라벨을 AAS 에서 두 개 이상 읽었으면 라벨 칸은 꺼지고 안내 줄이 붙는다 — 하나뿐이면 켜져 있다(0256)", () => {
    const form = { ...formFromPrefill(FROM_AAS), classValues: "O;P" }
    const locked = renderToStaticMarkup(createElement(InferenceFields, { form, prefill: FROM_AAS, gap: null, classNameHints: [], classPrefill: "O;P", onChange: () => {} }))
    expect(isDisabled(locked, "inference-class-values")).toBe(true)
    expect(locked).toContain("inference-class-values-locked")
    const one = renderToStaticMarkup(createElement(InferenceFields, { form: { ...form, classValues: "O" }, prefill: FROM_AAS, gap: null, classNameHints: [], classPrefill: "O", onChange: () => {} }))
    expect(isDisabled(one, "inference-class-values")).toBe(false)
    expect(one).not.toContain("inference-class-values-locked")
  })

  it("(d) 클래스 값(라벨) 칸은 회귀면 그리지 않는다(0231 기준 3)", () => {
    const html = renderToStaticMarkup(render(FROM_AAS, { ...formFromPrefill(FROM_AAS), problem: "regression" }))
    expect(html).not.toContain('data-testid="inference-class-values"')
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

describe("칸 아래 까닭 · aria (이 단계 추가)", () => {
  const reason = "출력 이름은 ; 로 나눈 이름이어야 합니다(콜론 없이 · 이름마다 128자 이하 · 서로 다르게)."
  const form: InferenceForm = { ...formFromPrefill(EMPTY), modality: "tabular", outputTarget: "label", outputNames: "label_final;label_final", problem: "regression" }
  const withGap = (touched: InferenceGapField[]) =>
    renderToStaticMarkup(createElement(InferenceFields, { form, prefill: EMPTY, gap: reason, gapField: "outputNames", touched: new Set(touched), classNameHints: [], onChange: () => {} }))

  it("막힌 칸을 만졌으면 그 칸 아래에 까닭이 보이고 칸에 aria-invalid · aria-describedby 가 붙으며 아래 한 줄은 되풀이하지 않는다", () => {
    const html = withGap(["outputNames"])
    expect(html).toContain(`id="inference-names-error"`)
    expect(html).toContain(reason)
    const tag = tagOf(html, "inference-names")
    expect(tag).toContain('aria-invalid="true"')
    expect(tag).toContain('aria-describedby="inference-names-error"')
    expect(html).not.toContain('data-testid="inference-gap"')
    expect(html.split(reason).length - 1).toBe(1)
  })

  it("만지기 전에는 칸 아래 글 · aria 가 없고 아래 한 줄이 까닭을 보인다", () => {
    const html = withGap([])
    expect(html).not.toContain("inference-names-error")
    expect(tagOf(html, "inference-names")).not.toContain('aria-invalid="true"')
    expect(html).toContain('data-testid="inference-gap"')
  })

  it("막힌 칸이 아닌 칸은 만져도 까닭 · aria 가 없다", () => {
    const html = withGap(["modality", "outputNames"])
    expect(tagOf(html, "inference-modality")).not.toContain('aria-invalid="true"')
    expect(html).not.toContain("inference-modality-error")
  })

  it("칸을 바꾸면 onTouch 로 그 칸 이름이 간다", () => {
    const onTouch = vi.fn()
    const onChange = vi.fn()
    const input = findByTestId(InferenceFields({ form, prefill: EMPTY, gap: null, onTouch, classNameHints: [], onChange }), "inference-names")
    ;(input!.props as { onChange: (e: unknown) => void }).onChange({ target: { value: "a:b" } })
    expect(onTouch).toHaveBeenCalledWith("outputNames")
    expect(onChange).toHaveBeenCalledWith({ ...form, outputNames: "a:b" })
  })
})
