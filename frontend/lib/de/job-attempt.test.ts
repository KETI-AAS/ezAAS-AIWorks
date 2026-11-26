import { expect, test } from "vitest"

import { attemptWord, silentWord } from "./job-attempt"

test("소식 없음: 쥔 상태에서 60초부터만 말하고 대기 중이거나 값이 없으면 말하지 않는다", () => {
  expect(silentWord("running", 50)).toBeNull()
  expect(silentWord("running", 60)).toBe("60초 동안 소식 없음 — AI 엔진을 기다리는 중")
  expect(silentWord("starting", 70)).toBe("70초 동안 소식 없음 — AI 엔진을 기다리는 중")
  expect(silentWord("queued", 70)).toBeNull()
  expect(silentWord("running", null)).toBeNull()
  expect(silentWord("running", Number.NaN)).toBeNull()
})

test("시도 문구: 둘째 시도부터 다시 시작 · 다시 붙음을 가르고 그 밖에는 말하지 않는다", () => {
  expect(attemptWord(1, true)).toBeNull()
  expect(attemptWord(0, false)).toBeNull()
  expect(attemptWord(undefined, true)).toBeNull()
  expect(attemptWord(Number.NaN, true)).toBeNull()
  expect(attemptWord(2, true)).toBe("다시 시작(시도 2) — 처음부터 다시 셉니다")
  expect(attemptWord(2, false)).toBe("다시 붙음(시도 2) — AI 엔진이 바뀌어 이어 셉니다")
})
