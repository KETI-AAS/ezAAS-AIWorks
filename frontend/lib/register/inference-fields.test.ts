import { describe, expect, it } from "vitest"

import type { InferencePrefill } from "@/lib/aas/ai-submodel"
import { extraInferenceReason, fieldReason, formFromPrefill, originLine, parseOutputNames, toInferenceBody } from "@/lib/register/inference-fields"

const prefill: InferencePrefill = {
  modality: { value: "tabular", source: "aas", from: "Inputs / KindOfInput", raw: "tabular" },
  outputTarget: { value: "label", source: "aas", from: "Metadata / TargetVariable", raw: "label" },
  outputNames: { value: ["label", "prob_P"], source: "aas", from: "Outputs / Dimension1 / Result", raw: "label;prob_P" },
  problem: { value: "classification", source: "aas", from: "Labeled / Classification", raw: null, note: null },
}

describe("추론 세 칸의 값 · 출처", () => {
  it("미리 채운 그대로면 aas, 바꾸거나 새로 적으면 screen", () => {
    const form = formFromPrefill(prefill)
    expect(form).toEqual({ modality: "tabular", outputTarget: "label", outputNames: "label;prob_P", problem: "classification", classValues: "" })
    expect(toInferenceBody(form, prefill)).toEqual({
      modality: { value: "tabular", source: "aas" },
      output_target: { value: "label", source: "aas" },
      output_dimensions: { value: ["label", "prob_P"], source: "aas" },
      problem: { value: "classification", source: "aas" },
      class_values: { value: [], source: "screen" }, // 분류인데 값을 아직 안 적음(문에서 막힘)
    })
    const edited = toInferenceBody({ ...form, outputTarget: "y", outputNames: " label ; prob_P ;" }, prefill)
    expect(edited.output_target).toEqual({ value: "y", source: "screen" })
    expect(edited.output_dimensions).toEqual({ value: ["label", "prob_P"], source: "aas" }) // 공백 · 빈 조각만 다르면 같은 값
    const none: InferencePrefill = { ...prefill, modality: { value: "", source: null, from: null, raw: null } }
    expect(toInferenceBody({ ...formFromPrefill(none), modality: "image" }, none).modality).toEqual({ value: "image", source: "screen" })
  })

  it("문제 종류: 같으면 aas, 바꾸면 screen. 클래스 값은 분류일 때만 싣고 회귀면 빈 목록", () => {
    const form = { ...formFromPrefill(prefill), classValues: " O ; P ;;" }
    expect(toInferenceBody(form, prefill).class_values).toEqual({ value: ["O", "P"], source: "screen" })
    const reg = toInferenceBody({ ...form, problem: "regression" }, prefill)
    expect(reg.problem).toEqual({ value: "regression", source: "screen" })
    expect(reg.class_values.value).toEqual([])
  })

  it("출처 줄: AAS 가 문제 종류를 못 골랐을 때 까닭 글(비어 있을 때만)", () => {
    const note = "AAS 에서 문제 종류를 찾지 못했습니다 — 직접 고르세요"
    expect(originLine({ current: "", unchanged: false, from: null, raw: null, emptyNote: note })).toBe(note)
    expect(originLine({ current: "regression", unchanged: false, from: null, raw: null, emptyNote: note })).toBe("직접 입력")
  })

  it("이름 나누기는 빈 조각만 버리고 겹침은 남긴다(겹침은 문에서 막는다)", () => {
    expect(parseOutputNames("a; b;;a ")).toEqual(["a", "b", "a"])
  })

  it("출처 줄: 가져옴 · 직접 입력 · 읽을 수 없는 AAS 글(60자까지)", () => {
    expect(originLine({ current: "tabular", unchanged: true, from: "Inputs / KindOfInput", raw: "tabular" })).toBe("AAS 에서 가져옴 · Inputs / KindOfInput")
    expect(originLine({ current: "y", unchanged: false, from: null, raw: "긴 글" })).toBe("직접 입력")
    expect(originLine({ current: "", unchanged: false, from: null, raw: "가".repeat(70) })).toBe(`AAS 글: "${"가".repeat(60)}…" — AI 엔진이 읽을 수 없는 꼴이라 직접 고르세요`)
    expect(originLine({ current: "", unchanged: false, from: null, raw: null })).toBeNull()
  })
})

describe("칸 아래 까닭(fieldReason)", () => {
  const detail = { field: "outputNames", reason: "출력 이름 까닭" } as const
  it("막힌 칸을 사람이 만졌을 때만 그 칸 아래에 글이 나온다", () => {
    expect(fieldReason(detail, new Set(["outputNames"]), "outputNames")).toBe("출력 이름 까닭")
    expect(fieldReason(detail, new Set(), "outputNames")).toBeNull()
  })
  it("다른 칸 · 막힘 없음이면 null", () => {
    expect(fieldReason(detail, new Set(["outputNames", "modality"]), "modality")).toBeNull()
    expect(fieldReason(null, new Set(["outputNames"]), "outputNames")).toBeNull()
  })
})

describe("등록 까닭 줄 옆의 추론 까닭(extraInferenceReason)", () => {
  it("파일 까닭이 먼저 걸리고 추론 칸도 막혀 있으면 추론 까닭을 따로 돌려준다", () => {
    expect(extraInferenceReason({ ok: false, reason: "모델 파일은 .zip 만 등록할 수 있습니다." }, "출력 이름 까닭")).toBe("출력 이름 까닭")
  })
  it("까닭 줄이 이미 그 글이거나 · 추론 막힘이 없거나 · 문이 열려 있으면 null", () => {
    expect(extraInferenceReason({ ok: false, reason: "출력 이름 까닭" }, "출력 이름 까닭")).toBeNull()
    expect(extraInferenceReason({ ok: false, reason: "모델 파일은 .zip 만 등록할 수 있습니다." }, null)).toBeNull()
    expect(extraInferenceReason({ ok: true }, null)).toBeNull()
  })
})
