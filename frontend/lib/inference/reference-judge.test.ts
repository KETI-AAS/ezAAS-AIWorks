// 가짜 입력으로 본 것: 판정 규칙(이름 · 형 · 줄 꼴). 못 보는 것: 실제 등록 서비스 응답 꼴(끝 시험이 본다).
import { expect, test } from "vitest"

import type { InputField } from "./contract"
import { judgeReference } from "./reference-judge"

const f = (name: string, dtype: string, required = true): InputField => ({ name, dtype, required })
const SPEC: InputField[] = [
  f("Air temperature [K]", "float"),
  f("Process temperature [K]", "float"),
  f("Rotational speed [rpm]", "int"),
  f("Torque [Nm]", "float"),
  f("Tool wear [min]", "float"),
  f("Worn", "bool"),
  f("Note", "string", false),
]
const row = (over: Record<string, unknown> = {}) => ({
  "Air temperature [K]": 298.1,
  "Process temperature [K]": 308.6,
  "Rotational speed [rpm]": 1551.0,
  "Torque [Nm]": 42.8,
  "Tool wear [min]": 0,
  Worn: true,
  Note: null,
  id: 3,
  ...over,
})

test("명세 칸 이름 그대로 채우고 명세에 없는 칸은 뺀 이름으로 알린다", () => {
  const v = judgeReference(SPEC, [row()])
  expect(v).toMatchObject({ ignored: ["id"] })
  const cells = (v as { rows: Record<string, string>[] }).rows[0]
  expect(cells["Rotational speed [rpm]"]).toBe("1551")
  expect(cells["Worn"]).toBe("true")
  expect(cells["Note"]).toBe("")
  expect(cells).not.toHaveProperty("id")
})

test("이름 · 형 · 줄 꼴이 다르면 채우지 않는다", () => {
  const { "Air temperature [K]": _a, ...rest } = row()
  expect(judgeReference(SPEC, [{ ...rest, "Air temperature": 298.1 }])).toEqual({ missing: ["Air temperature [K]"] })
  expect(judgeReference(SPEC, [row({ "Air temperature [K]": "298.1" })])).toEqual({ wrongType: ["Air temperature [K]"] })
  expect(judgeReference(SPEC, [row({ "Rotational speed [rpm]": 1.5 })])).toEqual({ wrongType: ["Rotational speed [rpm]"] })
  expect(judgeReference(SPEC, [[1, 2]])).toEqual({ notRows: true })
})
