import { expect, test } from "vitest"

import { parseCsv } from "./csv"
import type { InputField } from "./contract"
import { csvTemplateFileName, csvTemplateText } from "./csv-template"

const num = (name: string): InputField => ({ name, dtype: "float", required: true })
const table = [num("Air temperature [K]"), num("Torque, Nm"), { name: "type", dtype: "category", required: false }]

test("CSV 양식의 머리줄은 계약 입력 이름과 순서 그대로이고 값 줄은 없다", () => {
  const text = csvTemplateText(table)
  const parsed = parseCsv(text)
  expect(parsed.headers).toEqual(table.map((f) => f.name))
  expect(parsed.rows).toEqual([])
  expect(text.split("\r\n").filter((l) => l !== "")).toHaveLength(1)
})

test("CSV 양식: 파일 칸은 머리줄에 넣지 않고, 칸 이름은 따옴표 말고는 바꾸지 않는다", () => {
  expect(csvTemplateText([{ name: "image", dtype: "image", required: true }, { name: "=a", dtype: "float", required: true }])).toBe("=a\r\n")
  expect(csvTemplateText([{ name: 'a"b', dtype: "string", required: true }])).toBe('"a""b"\r\n')
})

test("양식 파일 이름은 모델 번호에서 길 문자를 뺀다", () => {
  expect(csvTemplateFileName("predictive-maintenance")).toBe("predictive-maintenance-입력-양식.csv")
  expect(csvTemplateFileName("reg-3/../x")).not.toContain("/")
})
