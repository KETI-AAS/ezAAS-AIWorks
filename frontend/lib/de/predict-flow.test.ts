import { expect, test } from "vitest"

import { buildRows, describeInputError, nextWait, ONLINE_MAX_ROWS } from "./predict-flow"

const cols = [
  { name: "a", label: "온도", type: "number", required: true },
  { name: "b", label: "메모", type: "string", required: false },
]

test("number 칸은 숫자로, 필수 아닌 빈 칸은 뺀다", () => {
  const r = buildRows(cols, [{ a: " 42.5 ", b: "" }, { a: "0", b: "x" }])
  expect(r).toEqual({ ok: true, rows: [{ a: 42.5 }, { a: 0, b: "x" }] })
})

test("숫자가 아니면 어느 줄 어느 칸인지 담는다", () => {
  const r = buildRows(cols, [{ a: "1" }, { a: "abc" }])
  expect(r).toEqual({ ok: false, error: { reason: "not_number", row: 1, column: "a" } })
  if (!r.ok) expect(describeInputError(r.error, cols)).toBe("2번째 줄 온도: 숫자로 입력한다.")
})

test("필수 칸이 비면 입력 오류", () => {
  expect(buildRows(cols, [{ a: "" }])).toEqual({
    ok: false,
    error: { reason: "required", row: 0, column: "a" },
  })
})

test("줄 수 상한 9 를 넘으면 오류, 9줄은 통과", () => {
  const mk = (n: number) => Array.from({ length: n }, () => ({ a: "1" }))
  expect(buildRows(cols, mk(ONLINE_MAX_ROWS)).ok).toBe(true)
  expect(buildRows(cols, mk(ONLINE_MAX_ROWS + 1))).toEqual({ ok: false, error: { reason: "too_many_rows" } })
})

test("대기는 Retry-After 초 뒤에 다시 보낸다", () => {
  expect(nextWait(0, 5)).toEqual({ retry: true, delayMs: 5000 })
})

test("총 대기 600초(DE 깨우기 상한)를 넘기면 멈추고, 마지막 대기는 남은 시간까지만", () => {
  expect(nextWait(598_000, 5)).toEqual({ retry: true, delayMs: 2000 })
  expect(nextWait(600_000, 5)).toEqual({ retry: false })
})
