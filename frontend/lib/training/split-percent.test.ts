import { describe, expect, it } from "vitest"

import { EMPTY_FORM } from "./form-defaults"
import { fromHandles, toHandles } from "./split-percent"

// 비율 글자 ↔ 손잡이 둘. 못 보는 것: 막대를 끄는 화면 동작.
const withRatios = (ratioTrain: string, ratioValid: string, ratioTest: string) => ({ ...EMPTY_FORM, ratioTrain, ratioValid, ratioTest })

describe("나눔 손잡이", () => {
  it("처음 값 0.7 · 0.1 · 0.2 는 손잡이 70 · 80", () => {
    expect(toHandles(EMPTY_FORM)).toEqual([70, 80])
    expect(fromHandles(70, 80)).toEqual({ ratioTrain: "0.7", ratioValid: "0.1", ratioTest: "0.2" })
  })

  it("5 단위로 반올림하고 글자가 입력이 이상해도 깨지지 않는다", () => {
    expect(toHandles(withRatios("0.72", "0.11", "0.17"))).toEqual([70, 85])
    expect(toHandles(withRatios("abc", "", ""))).toEqual([0, 0])
    expect(fromHandles(72, 78)).toEqual({ ratioTrain: "0.7", ratioValid: "0.1", ratioTest: "0.2" })
  })

  it("떠돌이 소수가 없다 — 5 의 배수 어디서도 글자가 짧다", () => {
    for (let a = 5; a <= 95; a += 5) {
      for (let b = a; b <= 95; b += 5) {
        const r = fromHandles(a, b)
        for (const t of [r.ratioTrain, r.ratioValid, r.ratioTest]) expect(t).toMatch(/^(0|0\.\d{1,2})$/)
        const sum = Math.round((Number(r.ratioTrain) + Number(r.ratioValid) + Number(r.ratioTest)) * 100)
        expect(sum).toBe(100)
      }
    }
    expect(fromHandles(65, 95)).toEqual({ ratioTrain: "0.65", ratioValid: "0.3", ratioTest: "0.05" })
  })

  it("학습 ≥ 5 · 시험 ≥ 5 · 검증 ≥ 0 이 되게 손잡이를 묶는다", () => {
    expect(fromHandles(0, 50)).toEqual({ ratioTrain: "0.05", ratioValid: "0.45", ratioTest: "0.5" })
    expect(fromHandles(100, 100)).toEqual({ ratioTrain: "0.95", ratioValid: "0", ratioTest: "0.05" })
    expect(fromHandles(60, 40)).toEqual({ ratioTrain: "0.6", ratioValid: "0", ratioTest: "0.4" })
    expect(fromHandles(-10, 200)).toEqual({ ratioTrain: "0.05", ratioValid: "0.9", ratioTest: "0.05" })
  })
})
