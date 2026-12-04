import { expect, test } from "vitest"

import type { OutputField } from "./contract"
import { answerValues, findAnswerColumn } from "./answer-column"

const out = (name: string, isTarget?: boolean): OutputField => ({ name, kind: "value", ...(isTarget ? { isTarget } : {}) })

test("정답 출력(isTarget)의 이름을 먼저 찾는다", () => {
  const outputs = [out("score"), out("load_ratio", true)]
  expect(findAnswerColumn(["회전수", "score", "load_ratio"], ["회전수"], outputs)).toBe("load_ratio")
  expect(findAnswerColumn(["회전수", "score"], ["회전수"], outputs)).toBe("score")
})

test("입력 칸과 이름이 같은 열은 정답 열이 아니다", () => {
  expect(findAnswerColumn(["회전수", "공급 전류"], ["회전수", "공급 전류"], [out("회전수", true)])).toBeNull()
})

test("출력 이름과 같은 열이 없으면 null · 열 값은 줄 순서대로", () => {
  expect(findAnswerColumn(["회전수", "메모"], ["회전수"], [out("load_ratio", true)])).toBeNull()
  expect(findAnswerColumn([], [], [])).toBeNull()
  expect(answerValues([{ a: 1 }, { a: "" }, {}], "a")).toEqual([1, "", undefined])
})
