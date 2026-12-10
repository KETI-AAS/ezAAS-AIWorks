// 0305: /api/inference-readiness 한 줄이 답 대조 코드를 싣는다 — 추론 가능 · 낱말 표가 아는 코드일 때만(모르는 코드는 화면에 내지 않는다).
import { describe, expect, it } from "vitest"

import { readinessRow } from "./readiness-reason"

describe("추론 준비 한 줄", () => {
  it("추론 가능 + 아는 코드면 answerCheck 를 싣는다", () => {
    expect(readinessRow({ state: "ready", answerCheck: "answers_not_compared" })).toEqual({ ready: true, reason: null, answerCheck: "answers_not_compared" })
  })
  it("모르는 코드 · 코드 없음 · 준비 안 됨이면 칸이 없다", () => {
    for (const row of [
      readinessRow({ state: "ready", answerCheck: "new_engine_word" }),
      readinessRow({ state: "ready" }),
      readinessRow({ state: "no_binding" }),
    ]) {
      expect("answerCheck" in row).toBe(false)
    }
    expect(readinessRow({ state: "no_binding" })).toEqual({ ready: false, reason: "AI 엔진에 연결되지 않은 모델입니다" })
  })
})
