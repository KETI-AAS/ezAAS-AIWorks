import { expect, test } from "vitest"

import { allIndexes, pickedWithin, removeSelected } from "@/lib/inference/row-select"

test("고른 줄만 빠지고 나머지 차례는 그대로다", () => {
  expect(removeSelected(["a", "b", "c", "d"], new Set([1, 3]), () => "빈")).toEqual(["a", "c"])
})

test("전부 지우면 빈 줄 하나가 남는다", () => {
  expect(removeSelected(["a", "b"], new Set([0, 1]), () => "빈")).toEqual(["빈"])
})

test("아무것도 안 고르면 그대로다", () => {
  expect(removeSelected(["a", "b"], new Set(), () => "빈")).toEqual(["a", "b"])
})

test("고른 번호는 그린 줄 안의 것만, 중복 없이 오름차순", () => {
  expect(pickedWithin([3, 1, 1, 7, -1, 2.5], 5)).toEqual([1, 3])
  expect(allIndexes(3)).toEqual([0, 1, 2])
  expect(allIndexes(0)).toEqual([])
})
