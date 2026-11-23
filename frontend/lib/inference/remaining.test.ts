import { expect, test } from "vitest"

import { remainingSeconds, remainingWord } from "@/lib/inference/remaining"

test("경과 ÷ 처리한 줄 × 남은 줄로 센다", () => {
  expect(remainingSeconds(25, 100, 50)).toBe(150)
  expect(remainingSeconds(50, 100, 30)).toBe(30)
})

test("처리한 줄이 없거나 다 끝났거나 경과를 모르면 값이 없다", () => {
  expect(remainingSeconds(0, 100, 50)).toBeNull()
  expect(remainingSeconds(100, 100, 50)).toBeNull()
  expect(remainingSeconds(120, 100, 50)).toBeNull()
  expect(remainingSeconds(10, 100, 0)).toBeNull()
  expect(remainingSeconds(Number.NaN, 100, 5)).toBeNull()
})

test("아주 짧아도 0 초가 아니라 1 초로 센다", () => {
  expect(remainingSeconds(999, 1000, 1)).toBe(1)
})

test("글은 초 · 분 · 시간으로 거칠어진다", () => {
  expect(remainingWord(45)).toBe("약 45초")
  expect(remainingWord(60)).toBe("약 1분")
  expect(remainingWord(150)).toBe("약 2분 30초")
  expect(remainingWord(3600)).toBe("약 1시간")
  expect(remainingWord(5400)).toBe("약 1시간 30분")
})
