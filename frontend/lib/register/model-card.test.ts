import { afterEach, describe, expect, it, vi } from "vitest"

import { registerModel } from "@/lib/register/client"
import { registerChecklist } from "@/lib/register/completion"
import { KEYWORD_MAX_CHARS, KEYWORDS_MAX, SUMMARY_MAX_CHARS, keywordsGap, modelCardHeaders, summaryGap } from "@/lib/register/model-card"
import { registerGate, toRegisterInput, type GateInput } from "@/lib/register/old-flow"
import { parseModelDetail } from "@/lib/registry/catalog-parse"

afterEach(() => vi.unstubAllGlobals())

const card = { summary: "  진동을 읽어\r\n불량을 가린다 100% ", keywords: "제조, 불량 예측, 제조", visibility: "비공개" }

describe("모델 개요 · 키워드 · 공개 범위 머리글", () => {
  it("한글은 퍼센트 인코딩 · 키워드는 JSON 배열 · 공개 범위는 영어 낱말", () => {
    const h = modelCardHeaders(card)
    for (const value of Object.values(h)) expect(value).toMatch(/^[ -~]+$/)
    expect(decodeURIComponent(h["X-Model-Summary"])).toBe("진동을 읽어\n불량을 가린다 100%")
    expect(JSON.parse(decodeURIComponent(h["X-Model-Keywords"]))).toEqual(["제조", "불량 예측"])
    expect(h["X-Visibility"]).toBe("private")
    expect(modelCardHeaders({ ...card, visibility: "공개" })["X-Visibility"]).toBe("public")
  })

  it("빈 칸 · 모르는 낱말은 머리글이 없다", () => {
    expect(modelCardHeaders({ summary: "  ", keywords: " , ", visibility: "" })).toEqual({})
  })

  it("상한은 코드 포인트로 세고 넘으면 한글 한 줄", () => {
    expect(summaryGap("😀".repeat(SUMMARY_MAX_CHARS))).toBeNull()
    expect(summaryGap("가".repeat(SUMMARY_MAX_CHARS + 1))).toBe("개요는 500자까지 저장합니다 — 지금 501자입니다.")
    const many = Array.from({ length: KEYWORDS_MAX + 1 }, (_, i) => `k${i}`)
    expect(keywordsGap(many.slice(0, KEYWORDS_MAX).join(", "))).toBeNull()
    expect(keywordsGap(many.join(", "))).toBe("키워드는 10개까지 저장합니다 — 지금 11개입니다.")
    expect(keywordsGap("나".repeat(KEYWORD_MAX_CHARS + 1))).toContain("30자까지")
  })

  it("상한을 넘으면 「등록」 판정과 필수 패널이 같이 막는다 · 안 넘으면 칸 수가 늘지 않는다", () => {
    const ok: GateInput = {
      source: "hub", hubKey: "501", assetType: "package", assetLabel: "모델 패키지", fileName: "m.zip", datasetFileName: "data.csv", title: "이름", task: "Regression",
      inference: { modality: "tabular", outputTarget: "y", outputNames: ["y"], problem: "regression", classValues: [] },
    }
    const base = registerChecklist(ok)
    expect(base.ready).toBe(true)
    expect(registerChecklist({ ...ok, summary: "짧음", keywords: "a" }).total).toBe(base.total)
    const over: GateInput = { ...ok, summary: "가".repeat(SUMMARY_MAX_CHARS + 1) }
    expect(registerGate(over)).toEqual({ ok: false, reason: summaryGap(over.summary!) })
    expect(registerChecklist(over).missing.map((m) => m.key)).toEqual(["summary"])
    expect(registerChecklist({ ...ok, keywords: "나".repeat(KEYWORD_MAX_CHARS + 1) }).missing.map((m) => m.key)).toEqual(["keywords"])
  })

  it("옛 칸의 값이 등록 요청 머리글까지 간다 · 몸통은 모델 묶음 그대로", async () => {
    const calls: { headers: Record<string, string>; body: unknown }[] = []
    vi.stubGlobal("fetch", async (_url: string, init: { headers: Record<string, string>; body: unknown }) => {
      calls.push(init)
      return new Response("{}", { status: 201 })
    })
    const bundle = new File(["x"], "m.zip")
    const inferenceFields = {
      modality: { value: "tabular", source: "aas" as const },
      output_target: { value: "y", source: "aas" as const },
      output_dimensions: { value: ["y"], source: "aas" as const },
      problem: { value: "regression", source: "aas" as const },
      class_values: { value: [], source: "screen" as const },
    }
    await registerModel(toRegisterInput({ hubInstanceKey: "501", title: "이름", task: "Regression", pythonVersion: "", bundle, inferenceFields, slots: { modelSummary: card.summary, modelKeywords: card.keywords, modelVisibility: card.visibility } }))
    expect(calls[0].headers).toMatchObject(modelCardHeaders(card))
    expect(calls[0].body).toBe(bundle)
  })
})

describe("상세 응답의 공개 범위", () => {
  const detail = { ai_model_id: 1, first_version_id: 2, version_count: 1, name: "모델", versions: [], pairs: [] }

  it("public · private 만 읽고 그 밖은 null", () => {
    expect(parseModelDetail({ ...detail, visibility: "private" })?.visibility).toBe("private")
    expect(parseModelDetail({ ...detail, visibility: "public" })?.visibility).toBe("public")
    expect(parseModelDetail({ ...detail, visibility: "all" })?.visibility).toBeNull()
    expect(parseModelDetail(detail)?.visibility).toBeNull()
  })
})
