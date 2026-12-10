// registry 0299 — 엔진 입력 명세의 output_contract.answer_check 를 계약에 싣는가. 칸 이름은 지어낸 것만 쓴다.
import { describe, expect, it } from "vitest"

import type { InputContractView } from "@/lib/de/client"
import { answerCheckWord } from "@/lib/register/code-words"

import { readContractFromDe } from "./read-contract"

const view = (answerCheck?: string): InputContractView => ({
  ai_model_version_id: 7,
  prepared: true,
  modality: "tabular",
  problem_type: "classification",
  features: [{ name: "alpha", dtype: "float" }],
  output_contract: { element: "number", outputs: [{ name: "label" }], ...(answerCheck !== undefined ? { answer_check: answerCheck } : {}) },
  provenance: "real",
})

describe("답 대조 안 함(answer_check)", () => {
  it("기준 답 없이 준비한 판은 계약에 코드가 실리고, 낱말 표가 한글 배지 · 설명을 준다", () => {
    const r = readContractFromDe(view("answers_not_compared"), null, 7)
    expect(r.ok && r.contract.answerCheck).toBe("answers_not_compared")
    const word = answerCheckWord("answers_not_compared")
    expect(word?.label).toBe("답 대조 안 함")
    expect(word?.note).toContain("기준 답이 없어")
  })

  it("맞댄 판(열쇠 없음)은 계약에 아무것도 싣지 않는다", () => {
    const r = readContractFromDe(view(), null, 7)
    expect(r.ok).toBe(true)
    expect(r.ok && "answerCheck" in r.contract).toBe(false)
  })

  it("낱말 표에 없는 코드는 싣지 않는다 — 화면에 엔진 낱말을 그대로 내지 않는다", () => {
    const r = readContractFromDe(view("some_new_code"), null, 7)
    expect(r.ok).toBe(true)
    expect(r.ok && "answerCheck" in r.contract).toBe(false)
    expect(answerCheckWord("some_new_code")).toBeNull()
  })
})
