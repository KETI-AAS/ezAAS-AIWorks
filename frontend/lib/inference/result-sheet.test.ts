import { expect, test } from "vitest"

import type { OutputField } from "@/lib/inference/contract"
import { sheetOf } from "@/lib/inference/result-sheet"

const outputs: OutputField[] = [
  { name: "state", kind: "label" },
  { name: "score", kind: "probability", unit: "%" },
  { name: "extra", kind: "value" },
]

test("첫 줄의 결과 칸별 값을 명세 차례대로 담고 없는 칸은 뺀다", () => {
  const s = sheetOf([{ score: 0.931, state: "정상" }, { state: "이상", score: 0.1 }], outputs, null)
  expect(s.verdict).toEqual([
    { name: "state", text: "정상" },
    { name: "score", text: "93.1%", unit: "%" },
  ])
  expect(s.more).toBe(1)
})

test("보낸 입력값은 받은 그대로 글로 옮기고 단위는 명세에서 붙인다", () => {
  const s = sheetOf([{ state: "정상" }], outputs, { temp: 36.5, mode: "A", note: "", x: null }, { temp: "℃" })
  expect(s.inputs).toEqual([
    { name: "temp", text: "36.5", unit: "℃" },
    { name: "mode", text: "A" },
    { name: "note", text: "-" },
    { name: "x", text: "-" },
  ])
})

test("첫 줄이 객체가 아니거나 맞는 칸이 없으면 판정 장은 없다", () => {
  expect(sheetOf([3, 4], outputs, null).verdict).toBeNull()
  expect(sheetOf([{ other: 1 }], outputs, null).verdict).toBeNull()
  expect(sheetOf([], outputs, null)).toEqual({ verdict: null, more: 0, inputs: [] })
  expect(sheetOf([{ state: "a" }], [], null).verdict).toBeNull()
})

test("입력 줄을 모르면(이력 · 파일) 입력 목록은 비어 있다", () => {
  expect(sheetOf([{ state: "정상" }], outputs, undefined).inputs).toEqual([])
})
