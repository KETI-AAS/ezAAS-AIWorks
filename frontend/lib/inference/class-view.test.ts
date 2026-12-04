import { expect, test } from "vitest"

import type { OutputField } from "./contract"
import { labelCounts, labelText, probabilityBarsOf, verdictOf } from "./class-view"

const state: OutputField = { name: "state", kind: "label", labelNames: { "0": { ko: "정상" }, "1": { ko: "고장" } } }
const prob: OutputField = { name: "p_fail", kind: "probability", probabilityOf: "1" }
const outputs = [state, prob]

test("판정은 이름 표가 있으면 「정상 (0)」 꼴로, 없으면 받은 값 그대로 보인다", () => {
  expect(labelText(state, 0)).toBe("정상 (0)")
  expect(labelText(state, 7)).toBe("7")
  expect(verdictOf({ state: 1, p_fail: 0.9 }, outputs)).toEqual([{ name: "state", text: "고장 (1)" }])
})

test("확률 막대는 0~1 사이 수만 그리고, 어느 값일 확률인지 이름 표에서 찾는다", () => {
  expect(probabilityBarsOf({ state: 1, p_fail: 0.931 }, outputs)).toEqual([{ name: "p_fail", subject: "「고장」일 확률", value: 0.931 }])
  expect(probabilityBarsOf({ state: 1, p_fail: 1.4 }, outputs)).toEqual([])
  expect(probabilityBarsOf({ state: 1 }, outputs)).toEqual([])
})

test("라벨별 개수는 많은 쪽이 먼저이고 같으면 먼저 나온 쪽이 먼저다", () => {
  const rows = [{ state: 1 }, { state: 0 }, { state: 0 }, { state: 1 }, { state: 2 }]
  expect(labelCounts(rows, outputs)).toEqual([
    { text: "고장 (1)", count: 2 },
    { text: "정상 (0)", count: 2 },
    { text: "2", count: 1 },
  ])
  expect(labelCounts(rows, [prob])).toEqual([])
})
