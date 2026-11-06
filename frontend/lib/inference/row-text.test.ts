import { expect, test } from "vitest"

import { checkRows } from "./checks"
import type { InputField } from "./contract"
import { jsonBodyStats, jsonToRows, parseJsonRows, rowsToJsonText } from "./row-text"

const inputs: InputField[] = [
  { name: "product_type", dtype: "category", required: true, allowedValues: ["L", "M", "H"], valueMapping: { L: 0, M: 1, H: 2 } },
  { name: "torque_nm", dtype: "float", required: true },
]

test("같은 입력은 표 탭과 JSON 탭에서 같은 요청이 된다", () => {
  const typed = [{ product_type: "L", torque_nm: "40" }]
  const fromTable = checkRows(inputs, typed).rows
  const parsed = parseJsonRows(rowsToJsonText(inputs, typed))
  expect(parsed.ok && parsed.rows).toEqual(fromTable)
  expect(fromTable).toEqual([{ product_type: 0, torque_nm: 40 }])
})

test("보낸 값을 JSON 에서 표로 돌리면 범주 글자로 돌아오고 검사를 통과한다", () => {
  const back = jsonToRows(inputs, JSON.stringify([{ product_type: 2, torque_nm: 40 }])) ?? []
  expect(back).toEqual([{ product_type: "H", torque_nm: "40" }])
  expect(checkRows(inputs, back).errors).toEqual([])
})

test("범주 글자를 JSON 에 직접 적어도 표로 돌아오고, 없는 값은 표 검사에서 걸린다", () => {
  expect(jsonToRows(inputs, JSON.stringify([{ product_type: "M", torque_nm: 1 }]))?.[0].product_type).toBe("M")
  const unknown = jsonToRows(inputs, JSON.stringify([{ product_type: 9, torque_nm: 1 }])) ?? []
  expect(checkRows(inputs, unknown).errors.map((e) => e.reason)).toEqual(["not_allowed"])
})

test("JSON 탭 크기: 줄 수와 보낼 바이트 수를 주고, 읽을 수 없으면 null", () => {
  const text = '[{"가":1},{"a":2}]'
  expect(jsonBodyStats(text)).toEqual({ rows: 2, bytes: new TextEncoder().encode(text).length })
  expect(jsonBodyStats("[]")).toBeNull()
  expect(jsonBodyStats("{")).toBeNull()
})
