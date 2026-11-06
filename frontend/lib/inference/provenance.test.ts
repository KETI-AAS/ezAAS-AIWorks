import { describe, expect, it } from "vitest"

import { provenanceView, successSuffix, weakestProvenance } from "./provenance"

describe("provenance", () => {
  it("real 만 완료 제목이고 경고가 없다", () => {
    expect(provenanceView("real")).toEqual({ kind: "real", title: "추론 실행 완료", note: null })
  })
  it("simulated 는 대역 결과와 경고", () => {
    const v = provenanceView("simulated")
    expect(v.title).toBe("대역 결과")
    expect(v.note).toBe("실제 모델이 낸 값이 아닙니다. 시뮬레이션이나 가짜 모델의 결과입니다.")
  })
  it("unknown · 없음 · null · 모르는 값은 모두 출처를 모르는 결과", () => {
    for (const v of ["unknown", undefined, null, "", "REAL", 1, "fake"]) {
      const x = provenanceView(v)
      expect(x.kind).toBe("unknown")
      expect(x.title).toBe("출처를 모르는 결과")
      expect(x.note).toBe("실제 모델이 낸 값인지 확인되지 않았습니다.")
    }
  })
  it("조각을 합치면 real 이 아닌 쪽이 이기고 simulated 가 unknown 을 이긴다", () => {
    expect(weakestProvenance(["real", "real"])).toBe("real")
    expect(weakestProvenance(["real", undefined])).toBe("unknown")
    expect(weakestProvenance(["unknown", "simulated", "real"])).toBe("simulated")
    expect(weakestProvenance([])).toBe("unknown")
  })
  it("성공 뒤 말은 real 이 아닐 때만", () => {
    expect([successSuffix("real"), successSuffix("simulated"), successSuffix(null)]).toEqual([null, "대역", "출처 모름"])
  })
})
