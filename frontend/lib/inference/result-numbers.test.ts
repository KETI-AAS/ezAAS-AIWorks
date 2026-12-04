import { expect, test } from "vitest"

import { resultNumbers, resultTitle } from "./result-numbers"

const base = { executionMs: null, elapsedFromDe: false, elapsedMs: 1234, reattached: false, startedAt: 1000, endedAt: 2234, outOfRange: undefined }

test("제목은 과제별이고, 파일로만 남은 결과는 그냥 결과다", () => {
  expect(resultTitle("regression", "rows", 1)).toBe("예측값을 냈습니다")
  expect(resultTitle("regression", "rows", 199)).toBe("예측값 199개를 냈습니다")
  expect(resultTitle("classification", "rows", 3)).toBe("판정 결과")
  expect(resultTitle("regression", "file", 9000)).toBe("결과")
  expect(resultTitle("table", "rows", 3)).toBe("결과")
})

test("모델 처리 시간은 엔진이 준 값만 쓰고, 전체 걸린 시간은 화면이 잰 값이다", () => {
  expect(resultNumbers(base)).toEqual({ modelMs: null, totalSeconds: "1.2", outOfRange: null })
  expect(resultNumbers({ ...base, executionMs: 38 }).modelMs).toBe(38)
  // 다시 붙은 실행은 화면이 잰 시간이 없어 전체 시간 칸이 없고, 엔진 시간만 보인다
  expect(resultNumbers({ ...base, reattached: true, elapsedFromDe: true, elapsedMs: 40, executionMs: 40 })).toEqual({ modelMs: 40, totalSeconds: null, outOfRange: null })
})

test("범위 밖 줄 수는 줄 목록 길이이고, 목록이 없으면 칸을 숨긴다", () => {
  expect(resultNumbers({ ...base, outOfRange: [] }).outOfRange).toBe(0)
  expect(resultNumbers({ ...base, outOfRange: [2, 5, 9] }).outOfRange).toBe(3)
})
