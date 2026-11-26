import { describe, expect, test } from "vitest"

import { sampleMismatchText, type SampleRows } from "@/lib/inference/sample-notes"

const rows = (o: Partial<SampleRows>): SampleRows => ({ rows: [], note: "", origin: "sample", ...o })

describe("예시 자료와 모델 입력이 다르다는 글", () => {
  test("예시 자료를 보이는 판에서는 지금 글 그대로", () => {
    expect(sampleMismatchText(rows({ missing: ["a", "b"] }), true)).toBe("예시 자료의 열이 모델이 받는 입력과 다릅니다 — 없는 열: a, b")
    expect(sampleMismatchText(rows({ wrongType: ["c"] }), true)).toBe("예시 자료의 값 형식이 모델이 받는 입력과 다릅니다 — 칸: c")
  })

  test("예시 자료를 숨긴 판에서는 개발 견본과 비교한 글을 그리지 않는다", () => {
    expect(sampleMismatchText(rows({ missing: ["a"] }), false)).toBeNull()
    expect(sampleMismatchText(rows({ wrongType: ["c"] }), false)).toBeNull()
  })

  test("묶음 안 기준 입력(진짜 자료)과의 어긋남은 숨김과 상관없이 보인다", () => {
    expect(sampleMismatchText(rows({ origin: "reference", missing: ["a"] }), false)).toBe("예시 입력의 칸이 모델이 받는 입력과 다릅니다 — 없는 칸: a")
    expect(sampleMismatchText(rows({ origin: "reference", wrongType: ["c"] }), false)).toBe("예시 입력의 값 형식이 모델이 받는 입력과 다릅니다 — 칸: c")
  })

  test("다르지 않으면 어느 판에서도 null", () => {
    expect(sampleMismatchText(rows({}), true)).toBeNull()
    expect(sampleMismatchText(rows({}), false)).toBeNull()
  })
})
