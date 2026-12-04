import { expect, test } from "vitest"

import { errorStats, histogram, significant, summarize } from "./regression-summary"

test("요약: number 만 센다 — 숫자로 읽히는 글 · 빈 값 · NaN 은 숫자가 아닌 답", () => {
  expect(summarize([1, 2, 6])).toEqual({ count: 3, mean: 3, min: 1, max: 6, nonNumeric: 0 })
  expect(summarize([2, "4", null, NaN, 4])).toEqual({ count: 2, mean: 3, min: 2, max: 4, nonNumeric: 3 })
})

test("요약: 빈 배열이면 개수 0 · 나머지는 null", () => {
  expect(summarize([])).toEqual({ count: 0, mean: null, min: null, max: null, nonNumeric: 0 })
  expect(summarize(["a"])).toMatchObject({ count: 0, mean: null, nonNumeric: 1 })
})

test("유효 숫자 여섯 — 긴 소수는 줄이고 끝 0 은 떼고 큰 수는 자릿수를 지킨다", () => {
  expect(significant(71.90234567)).toBe("71.9023")
  expect(significant(72.1)).toBe("72.1")
  expect(significant(1234567.89)).toBe("1234570")
  expect(significant(0.000123456789)).toBe("0.000123457")
  expect(significant(0)).toBe("0")
})

test("분포: 열 칸에 나누고 최댓값은 마지막 칸 · 모두 같으면 칸 하나 · 비면 칸 없음", () => {
  const bins = histogram([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  expect(bins).toHaveLength(10)
  expect(bins.reduce((s, b) => s + b.count, 0)).toBe(11)
  expect(bins[9]).toMatchObject({ to: 10, count: 2 })
  expect(histogram([5, 5, 5])).toEqual([{ from: 5, to: 5, count: 3 }])
  expect(histogram([])).toEqual([])
})

test("오차: 평균 절대 · 평균 제곱근 · 가장 큰 오차 값", () => {
  // 오차 +1, −3 → 절대 1, 3 · 제곱 1, 9
  const s = errorStats([{ predicted: 11, actual: 10 }, { predicted: 7, actual: "10" }])
  expect(s.withAnswer).toBe(2)
  expect(s.mae).toBe(2)
  expect(s.rmse).toBeCloseTo(Math.sqrt(5), 12)
  expect(s.maxAbs).toBe(3)
})

test("오차: 정답이 비었거나 읽히지 않는 줄은 뺀다 · 정답이 하나도 없으면 null", () => {
  const pairs = [
    { predicted: 5, actual: "" }, { predicted: 5, actual: "  " }, { predicted: 5, actual: null },
    { predicted: 5, actual: undefined }, { predicted: 5, actual: "높음" }, { predicted: 6, actual: "4" },
  ]
  expect(errorStats(pairs)).toMatchObject({ withAnswer: 1, mae: 2, maxAbs: 2 })
  expect(errorStats(pairs.slice(0, 5))).toEqual({ withAnswer: 0, mae: null, rmse: null, maxAbs: null })
})

test("오차: 예측이 숫자가 아닌 줄은 뺀다", () => {
  expect(errorStats([{ predicted: "5", actual: 4 }, { predicted: null, actual: 4 }, { predicted: 6, actual: 4 }]))
    .toMatchObject({ withAnswer: 1, mae: 2 })
})
