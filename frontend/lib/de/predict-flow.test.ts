import { expect, test } from "vitest"

import { nextWait } from "./predict-flow"

test("대기는 Retry-After 초 뒤에 다시 보낸다", () => {
  expect(nextWait(0, 5)).toEqual({ retry: true, delayMs: 5000 })
})

test("총 대기 600초(DE 깨우기 상한)를 넘기면 멈추고, 마지막 대기는 남은 시간까지만", () => {
  expect(nextWait(598_000, 5)).toEqual({ retry: true, delayMs: 2000 })
  expect(nextWait(600_000, 5)).toEqual({ retry: false })
})
