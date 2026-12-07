import { expect, test } from "vitest"

import { inferenceFieldsGapDetail } from "@/lib/aas/ai-submodel"
import { parseReference } from "@/lib/register/bundle/reference"
import { answerFill, classValuesFromAnswer } from "./class-values-from-answer"

const read = (text: string, name = "output.csv") => {
  const r = parseReference(text, name)
  if (!r.ok) throw new Error(r.reason)
  return r.file
}
const json = (rows: unknown[]) => read(JSON.stringify(rows), "output.json")

test("csv: 타깃 열의 고유값 · 빈 칸은 건너뜀 · 글 그대로 · 수는 크기 순, 글은 글자 순", () => {
  expect(classValuesFromAnswer(read("id,label\n1,10\n2,2\n3,\n4,10\n"), "label")).toEqual({ ok: true, values: ["2", "10"] })
  expect(classValuesFromAnswer(read("label,p\nP,1\n O ,2\nP,3\n"), " label ")).toEqual({ ok: true, values: ["O", "P"] })
  expect(classValuesFromAnswer(read("label\n010\n"), "label")).toEqual({ ok: true, values: ["010"] })
})

test("json: 수는 글로 · 묶음 값은 거절 · 타깃 열이 없거나 값이 없으면 채우지 않는다", () => {
  expect(classValuesFromAnswer(json([{ y: 1 }, { y: 0 }, { y: null }]), "y")).toEqual({ ok: true, values: ["0", "1"] })
  expect(classValuesFromAnswer(json([{ y: [1] }]), "y")).toEqual({ ok: false, why: "bad_value" })
  expect(classValuesFromAnswer(json([{ y: 1 }]), "label")).toEqual({ ok: false, why: "no_column" })
  expect(classValuesFromAnswer(json([{ y: 1 }]), "")).toEqual({ ok: false, why: "no_column" })
  expect(classValuesFromAnswer(read("label\n"), "label")).toEqual({ ok: false, why: "empty" })
})

test("규칙에 안 맞는 값이 하나라도 있으면 통째로 비우고, 채운 값은 등록 문을 지난다", () => {
  const rows = (n: number) => json(Array.from({ length: n }, (_, i) => ({ y: `c${i}` })))
  expect(classValuesFromAnswer(json([{ y: "O" }, { y: "a;b" }]), "y")).toEqual({ ok: false, why: "bad_value" })
  expect(classValuesFromAnswer(json([{ y: "x".repeat(65) }]), "y")).toEqual({ ok: false, why: "bad_value" })
  expect(classValuesFromAnswer(rows(257), "y")).toEqual({ ok: false, why: "too_many" })
  const full = classValuesFromAnswer(rows(256), "y")
  expect(full.ok).toBe(true)
  const gate = { modality: "tabular", outputTarget: "y", outputNames: ["y"], problem: "classification" }
  expect(inferenceFieldsGapDetail({ ...gate, classValues: full.ok ? full.values : [] })).toBeNull()
})

test("AAS 라벨이 먼저 · 사람이 적은 글은 덮지 않음 · 우리가 채운 글만 새 파일을 따른다", () => {
  expect(answerFill({ current: "0;1", aas: "0;1", filled: "", answer: "0" })).toBeNull()
  expect(answerFill({ current: "", aas: "", filled: "", answer: "O;P" })).toBe("O;P")
  expect(answerFill({ current: "A;B", aas: "", filled: "", answer: "O;P" })).toBeNull()
  expect(answerFill({ current: "O;P", aas: "", filled: "O;P", answer: "O" })).toBe("O")
  expect(answerFill({ current: "O;P", aas: "", filled: "O;P", answer: "" })).toBe("")
  expect(answerFill({ current: "", aas: "", filled: "", answer: "" })).toBeNull()
})
