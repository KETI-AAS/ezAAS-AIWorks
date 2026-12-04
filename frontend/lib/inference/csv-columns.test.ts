import { expect, test } from "vitest"

import type { OutputField } from "./contract"
import { answerCells, splitCsvColumns } from "./csv-columns"

const outputs: OutputField[] = [{ name: "load_ratio", kind: "number", isTarget: true }]

test("정답 열을 알아보면 쓰지 않는 열 목록에서 빠지고, 못 알아보면 목록이 그대로다", () => {
  const headers = ["회전수", "공급 전류", "load_ratio", "메모"]
  const ignored = ["load_ratio", "메모"]
  expect(splitCsvColumns(headers, ["회전수", "공급 전류"], outputs, ignored)).toEqual({ answer: "load_ratio", ignored: ["메모"] })
  expect(splitCsvColumns(["회전수", "메모"], ["회전수"], outputs, ["메모"])).toEqual({ answer: null, ignored: ["메모"] })
})

test("정답 열의 글은 CSV 줄 순서 그대로 · 칸이 모자란 줄은 빈 글", () => {
  const rows = [["1", "2", "72.1"], ["3", "4", ""], ["5", "6"]]
  expect(answerCells(["a", "b", "load_ratio"], rows, "load_ratio")).toEqual(["72.1", "", ""])
})
