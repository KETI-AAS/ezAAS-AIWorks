import { expect, test } from "vitest"

import { reviewBandMode, reviewBandSummary } from "@/lib/review/review-band"

test("승인 기다리는 판이 1 이상이면 노랑 띠 · 0 이면 접힘 · 못 읽었으면 읽는 중", () => {
  expect(reviewBandMode(true, 1)).toBe("alert")
  expect(reviewBandMode(true, 7)).toBe("alert")
  expect(reviewBandMode(true, 0)).toBe("quiet")
  expect(reviewBandMode(false, 0)).toBe("loading")
})

test("읽는 동안에도 이미 보이는 대기 줄이 있으면 띠는 노랑으로 남는다(다시 읽는 중에 깜박이지 않게)", () => {
  expect(reviewBandMode(false, 2)).toBe("alert")
})

test("접힌 한 줄 글", () => {
  expect(reviewBandSummary("quiet")).toBe("지금 확인할 판이 없습니다.")
  expect(reviewBandSummary("loading")).toBe("읽는 중입니다")
})
