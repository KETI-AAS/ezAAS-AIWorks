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

  it("요약은 횟수 · 몫 · 문턱 세 줄 — 횟수는 칸에 적힌 값 그대로", () => {
    const f = { ...EMPTY_FORM, params: { iterations: "800" } }
    expect(summaryLines(f, "catboost", 0)).toEqual(["반복 횟수 (Iterations) 800 회", "학습 70 / 검증 10 / 테스트 20 %", "합격 임계값 없음 — 숫자만 냅니다"])
    expect(summaryLines({ ...f, threshold: "0.5" }, "catboost", 2)).toEqual([
      "반복 횟수 (Iterations) 800 회 · 세부 설정 2개 바꿈",
      "학습 70 / 검증 10 / 테스트 20 %",
      "합격 임계값 0.5",
    ])
    expect(summaryLines(EMPTY_FORM, "xgboost", 0)[0]).toBe("트리 개수 (Estimators) 비어 있음")
  })
})
