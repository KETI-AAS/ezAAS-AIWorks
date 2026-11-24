import { describe, expect, it } from "vitest"

import type { InferencePrefill } from "@/lib/aas/ai-submodel"
import { formFromPrefill, originLine, parseOutputNames, toInferenceBody } from "@/lib/register/inference-fields"

const prefill: InferencePrefill = {
  modality: { value: "tabular", source: "aas", from: "Inputs / KindOfInput", raw: "tabular" },
  outputTarget: { value: "label", source: "aas", from: "Metadata / TargetVariable", raw: "label" },
  outputNames: { value: ["label", "prob_P"], source: "aas", from: "Outputs / Dimension1 / Result", raw: "label;prob_P" },
}

describe("추론 세 칸의 값 · 출처", () => {
  it("미리 채운 그대로면 aas, 바꾸거나 새로 적으면 screen", () => {
    const form = formFromPrefill(prefill)
    expect(form).toEqual({ modality: "tabular", outputTarget: "label", outputNames: "label;prob_P" })
    expect(toInferenceBody(form, prefill)).toEqual({
      modality: { value: "tabular", source: "aas" },
      output_target: { value: "label", source: "aas" },
      output_dimensions: { value: ["label", "prob_P"], source: "aas" },
    })
    const edited = toInferenceBody({ ...form, outputTarget: "y", outputNames: " label ; prob_P ;" }, prefill)
    expect(edited.output_target).toEqual({ value: "y", source: "screen" })
    expect(edited.output_dimensions).toEqual({ value: ["label", "prob_P"], source: "aas" }) // 공백 · 빈 조각만 다르면 같은 값
    const none: InferencePrefill = { ...prefill, modality: { value: "", source: null, from: null, raw: null } }
    expect(toInferenceBody({ ...formFromPrefill(none), modality: "image" }, none).modality).toEqual({ value: "image", source: "screen" })
  })

  it("이름 나누기는 빈 조각만 버리고 겹침은 남긴다(겹침은 문에서 막는다)", () => {
    expect(parseOutputNames("a; b;;a ")).toEqual(["a", "b", "a"])
  })

  it("출처 줄: 가져옴 · 직접 입력 · 읽을 수 없는 AAS 글(60자까지)", () => {
    expect(originLine({ current: "tabular", unchanged: true, from: "Inputs / KindOfInput", raw: "tabular" })).toBe("AAS 에서 가져옴 · Inputs / KindOfInput")
    expect(originLine({ current: "y", unchanged: false, from: null, raw: "긴 글" })).toBe("직접 입력")
    expect(originLine({ current: "", unchanged: false, from: null, raw: "가".repeat(70) })).toBe(`AAS 글: "${"가".repeat(60)}…" — 엔진이 읽을 수 없는 꼴이라 직접 고르세요`)
    expect(originLine({ current: "", unchanged: false, from: null, raw: null })).toBeNull()
  })
})
