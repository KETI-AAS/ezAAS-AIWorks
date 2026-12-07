import { describe, expect, it } from "vitest"

import { firstErrorSub, SUB_STEPS } from "./run-steps"

describe("6단계 설정 차례", () => {
  it("데이터셋 → 하이퍼파라미터 → 데이터 분할 → 평가 지표 → 요약이고 차례마다 「왜」 한 줄이 있다", () => {
    expect(SUB_STEPS.map((s) => s.key)).toEqual(["data", "params", "split", "criterion", "summary"])
    for (const s of SUB_STEPS) expect(s.why.startsWith("왜: ")).toBe(true)
  })

  it.each([
    [["dataset"], "data"],
    [["param:iterations"], "params"],
    [["time_column"], "split"],
    [["ratio_sum"], "split"],
    [["seed"], "split"],
    [["threshold"], "criterion"],
    [["contract"], "summary"],
    [["threshold", "dataset"], "data"],
  ])("칸 오류 %j 는 %s 차례로 데려간다", (fields, want) => {
    expect(firstErrorSub(Object.fromEntries(fields.map((f) => [f, "x"])))).toBe(want)
  })

  it("오류가 없으면 옮기지 않는다", () => {
    expect(firstErrorSub({})).toBeNull()
  })
})
