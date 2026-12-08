import { describe, expect, it } from "vitest"

import { referenceMatch } from "./reference-match"

const ref = [{ a: "1.5", b: "x" }]

describe("등록 때 기준 답과 같음(0255)", () => {
  it("같은 입력이고 답이 허용 오차 안이면 same", () => {
    expect(referenceMatch({ sentRows: [{ a: 1.5, b: "x" }], predictions: [1.2002618975338082], referenceRows: ref, expected: [1.2002618975338] })).toBe("same")
  })

  it("값 하나짜리 사전 답과 맨 값 답은 같은 것으로 본다", () => {
    expect(referenceMatch({ sentRows: [{ a: "1.5", b: "x" }], predictions: [{ y: 0.25 }], referenceRows: ref, expected: [0.25] })).toBe("same")
  })

  it("같은 입력인데 답이 다르면 differs", () => {
    expect(referenceMatch({ sentRows: [{ a: "1.5", b: "x" }], predictions: [0.3], referenceRows: ref, expected: [0.25] })).toBe("differs")
    expect(referenceMatch({ sentRows: [{ a: "1.5", b: "x" }], predictions: [2], referenceRows: ref, expected: [3] })).toBe("differs")
  })

  it("입력이 다르거나 줄 수가 다르거나 기준 답이 없으면 말하지 않는다(null)", () => {
    expect(referenceMatch({ sentRows: [{ a: "2", b: "x" }], predictions: [0.25], referenceRows: ref, expected: [0.25] })).toBeNull()
    expect(referenceMatch({ sentRows: [{ a: "1.5", b: "x" }, { a: "1", b: "y" }], predictions: [0.25, 1], referenceRows: ref, expected: [0.25] })).toBeNull()
    expect(referenceMatch({ sentRows: [{ a: "1.5", b: "x" }], predictions: [0.25], referenceRows: ref, expected: null })).toBeNull()
    expect(referenceMatch({ sentRows: null, predictions: [0.25], referenceRows: ref, expected: [0.25] })).toBeNull()
  })
})
