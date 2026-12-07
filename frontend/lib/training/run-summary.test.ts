import { describe, expect, it } from "vitest"

import { EMPTY_FORM } from "./form-defaults"
import { summaryLines, validMissing } from "./run-summary"

// 검증 몫 판단과 요약 글만 본다. 못 보는 것: 화면이 이 글을 어디에 놓는지.
describe("6단계 계산", () => {
  it("문턱이 있고 검증 몫이 0 이면 모자라다", () => {
    expect(validMissing({ ...EMPTY_FORM, threshold: "0.4" })).toBe(false)
    expect(validMissing({ ...EMPTY_FORM, threshold: "0.4", ratioValid: "0" })).toBe(true)
    expect(validMissing({ ...EMPTY_FORM, threshold: "  ", ratioValid: "0" })).toBe(false)
  })

  it("요약은 강도 · 몫 · 문턱 세 줄", () => {
    const f = { ...EMPTY_FORM, params: { iterations: "800" } }
    expect(summaryLines(f, "quick", "catboost", "iterations")).toEqual(["하이퍼파라미터 기본값 (Default)", "학습 70 / 검증 10 / 테스트 20 %", "합격 임계값 없음 — 숫자만 냅니다"])
    expect(summaryLines({ ...f, threshold: "0.5" }, "precise", "catboost", "iterations")).toEqual([
      "하이퍼파라미터 직접 설정 (Custom) · 반복 횟수 (Iterations) 800 회",
      "학습 70 / 검증 10 / 테스트 20 %",
      "합격 임계값 0.5",
    ])
  })
})
