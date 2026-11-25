import { expect, test } from "vitest"

import { checkRows, fileVerdict, formatBytes, sizeRoute, sizeVerdict } from "./checks"
import type { InputField } from "./contract"

const inputs: InputField[] = [
  { name: "torque", dtype: "float", required: true, trainMin: 3.8, trainMax: 76.6 },
  { name: "count", dtype: "int", required: false },
  { name: "type", dtype: "category", required: true, allowedValues: ["L", "M", "H"], valueMapping: { L: 0, M: 1, H: 2 } },
]

test("값을 형에 맞게 바꾸고 범주는 변환표를 쓰며 빈 선택 칸은 키를 뺀다", () => {
  const r = checkRows(inputs, [{ torque: " 40.5 ", count: "", type: "M" }])
  expect(r.errors).toEqual([])
  expect(r.rows).toEqual([{ torque: 40.5, type: 1 }])
  expect(Object.keys(r.rows[0])).not.toContain("count")
})

test("오류는 줄 번호(1부터)와 칸 이름을 담는다", () => {
  const r = checkRows(inputs, [
    { torque: "1e1", type: "L" },
    { torque: "abc", count: "2.5", type: "Z" },
    { torque: "", type: "H" },
  ])
  expect(r.errors.map((e) => [e.row, e.field, e.reason])).toEqual([
    [1, "torque", "not_number"],
    [1, "count", "not_int"],
    [1, "type", "not_allowed"],
    [2, "torque", "required"],
  ])
  expect(r.errors[0].message).toBe("2번째 줄 torque: 숫자로 입력해 주세요.")
})

test("학습 범위 밖은 오류가 아니라 알림이고 값은 남는다", () => {
  const r = checkRows(inputs, [{ torque: "100", type: "L" }, { torque: "76.6", type: "L" }])
  expect(r.errors).toEqual([])
  expect(r.rows[0].torque).toBe(100)
  expect(r.notices).toHaveLength(1)
  expect(r.notices[0]).toMatchObject({ row: 0, field: "torque", reason: "out_of_range" })
  expect(r.notices[0].message).toContain("3.8")
  expect(r.notices[0].message).toContain("76.6")
})

test("bool · string · 모르는 타입(JSON) · 파일 칸을 다룬다", () => {
  const f: InputField[] = [
    { name: "b", dtype: "bool", required: true },
    { name: "s", dtype: "string", required: true },
    { name: "j", dtype: "tensor", required: true },
    { name: "img", dtype: "image", required: true },
  ]
  const ok = checkRows(f, [{ b: "true", s: " hi ", j: "[1,2]" }])
  expect(ok.errors).toEqual([])
  expect(ok.rows).toEqual([{ b: true, s: "hi", j: [1, 2] }])
  const bad = checkRows(f, [{ b: "yes", s: "x", j: "{" }])
  expect(bad.errors.map((e) => e.reason)).toEqual(["not_bool", "not_json"])
})

test("bytes 는 JSON 의 UTF-8 길이다 (한글은 3바이트)", () => {
  const f: InputField[] = [{ name: "s", dtype: "string", required: true }]
  const r = checkRows(f, [{ s: "가" }])
  expect(JSON.stringify(r.rows)).toBe('[{"s":"가"}]')
  expect(r.bytes).toBe(13) // 글자 11개 중 한글 하나가 3바이트
})

test("크기 표기와 길 고르기는 10진 단위, 경계는 1,000,000", () => {
  expect(formatBytes(137)).toBe("137 B")
  expect(formatBytes(1234)).toBe("1.2 KB")
  expect(formatBytes(1_310_000)).toBe("1.31 MB")
  expect(sizeRoute(1_000_000)).toBe("online")
  expect(sizeRoute(1_000_001)).toBe("job")
})

test("크기 판정: 큰 추론 상한을 알고 넘으면 막고, 모르면 막지 않으며 없는 상한을 지어내지 않는다", () => {
  const none = { onlineTable: null, jobInput: null, onlineFile: null, jobFile: null }
  expect(sizeVerdict(30_000_000, none)).toEqual({ route: "job" }) // 상한을 모르면 막지 않는다
  expect(sizeVerdict(1_000_000, none)).toEqual({ route: "online" })
  const known = { ...none, onlineTable: 2_000_000, jobInput: 20_000_000 }
  expect(sizeVerdict(2_000_000, known)).toEqual({ route: "online" })
  expect(sizeVerdict(2_000_001, known)).toEqual({ route: "job" })
  expect(sizeVerdict(20_000_000, known)).toEqual({ route: "job" })
  expect(sizeVerdict(20_000_001, known)).toEqual({ route: "blocked", limit: 20_000_000 })
  expect(fileVerdict(5, none)).toBeNull()
  expect(fileVerdict(5, { ...none, jobFile: 4 })).toEqual({ route: "blocked", limit: 4 })
  expect(fileVerdict(5, { ...none, onlineFile: 4 })).toEqual({ route: "job" })
})
