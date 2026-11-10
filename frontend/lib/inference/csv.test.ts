import { readFileSync } from "node:fs"
import path from "node:path"

import { expect, test } from "vitest"

import { checkRows } from "./checks"
import type { InputField } from "./contract"
import { csvToInputRows, parseCsv, toCsv } from "./csv"
import { judgeSample } from "./sample-judge"

const inputs: InputField[] = [
  { name: "a", dtype: "float", required: true },
  { name: "b", dtype: "string", required: false },
  { name: "c", dtype: "string", required: true },
]

test("따옴표 · 따옴표 두 개 · 따옴표 안의 쉼표와 줄바꿈", () => {
  const p = parseCsv('a,b\n"x,1","he said ""hi"""\n"줄1\n줄2",z\n')
  expect(p.problems).toEqual([])
  expect(p.rows).toEqual([
    ["x,1", 'he said "hi"'],
    ["줄1\n줄2", "z"],
  ])
})

test("CRLF · BOM · 빈 줄 · 끝 줄바꿈 없음", () => {
  const p = parseCsv("﻿a,b\r\n1,2\r\n\r\n   \r\n3,4")
  expect(p.headers).toEqual(["a", "b"])
  expect(p.rows).toEqual([
    ["1", "2"],
    ["3", "4"],
  ])
  expect(p.problems).toEqual([])
})

test("끝의 빈 칸은 빈 글자로 남는다", () => {
  expect(parseCsv("a,b\n1,\n").rows).toEqual([["1", ""]])
})

test("깨진 CSV 는 problems 로 알린다", () => {
  const open = parseCsv('a,b\n"1,2\n')
  expect(open.problems.some((m) => m.includes("따옴표"))).toBe(true)
  const short = parseCsv("a,b\n1\n1,2\n")
  expect(short.problems[0]).toContain("칸 수")
  expect(parseCsv("a,a\n1,2\n").problems[0]).toContain("겹칩니다")
  expect(parseCsv("").problems.length).toBeGreaterThan(0)
})

test("csvToInputRows · 견본 판정: 이름이 정확히 같은 칸만 쓰고 나머지는 알리며, 필수가 빠진 견본은 행을 만들지 않는다", () => {
  const p = parseCsv("a,extra,A\n1,x,9\n")
  const r = csvToInputRows(inputs, p)
  expect(r.rows).toEqual([{ a: "1", b: "", c: "" }])
  expect(r.ignoredColumns).toEqual(["extra", "A"])
  expect(r.missingRequired).toEqual(["c"])
  expect(r.missingOptional).toEqual(["b"])

  // 견본 판정(judgeSample): 단위 붙은 명세 이름은 단위 없는 열에 맞추지 않고, 빠진 열만 알리며 행을 만들지 않는다.
  const spec: InputField[] = [
    { name: "Air temperature [K]", dtype: "float", required: true },
    { name: "Torque [Nm]", dtype: "float", required: true },
  ]
  expect(judgeSample(spec, { headers: ["Air temperature [K]", "Torque"], rows: [["300", "40"]] })).toEqual({ missing: ["Torque [Nm]"] })
  expect(judgeSample(spec, { headers: ["Air temperature [K]", "Torque [Nm]"], rows: [["300", "40"]] })).toEqual({
    rows: [{ "Air temperature [K]": "300", "Torque [Nm]": "40" }],
  })
})

test("toCsv: 쉼표 · 따옴표 · 줄바꿈은 따옴표로 감싼다", () => {
  const text = toCsv(["h1", "h2"], [["a,b", 'q"q'], ["l1\nl2", 5]])
  expect(text).toBe('h1,h2\r\n"a,b","q""q"\r\n"l1\nl2",5\r\n')
  expect(parseCsv(text).rows).toEqual([
    ["a,b", 'q"q'],
    ["l1\nl2", "5"],
  ])
})

test("toCsv: 수식으로 읽힐 글자 앞에 ' 를 붙이고 숫자는 둔다", () => {
  const text = toCsv(["x"], [["=1+1"], ["+cmd"], ["-x"], ["@sum"], ["-5.5"], ["1e3"], [-3], ["ok"]])
  expect(text.split("\r\n").slice(1, 9)).toEqual(["'=1+1", "'+cmd", "'-x", "'@sum", "-5.5", "1e3", "-3", "ok"])
})

const ai4i: InputField[] = [
  { name: "air_temperature_k", dtype: "float", required: true },
  { name: "process_temperature_k", dtype: "float", required: true },
  { name: "rotational_speed_rpm", dtype: "int", required: true },
  { name: "torque_nm", dtype: "float", required: true },
  { name: "tool_wear_min", dtype: "int", required: true },
  { name: "product_type", dtype: "category", required: true, allowedValues: ["L", "M", "H"] },
]

test("실제 시험 파일: 20줄 모두 오류 없이 통과하고 정답 칸은 빠진다", () => {
  const text = readFileSync(path.join(process.cwd(), "dev-data", "samples", "predictive-maintenance.csv"), "utf8")
  const parsed = parseCsv(text)
  expect(parsed.problems).toEqual([])
  const r = csvToInputRows(ai4i, parsed)
  expect(r.rows).toHaveLength(20)
  expect(r.ignoredColumns).toEqual(["udi_source_row", "actual_machine_failure"])
  expect(r.missingRequired).toEqual([])
  expect(Object.keys(r.rows[0])).not.toContain("actual_machine_failure")
  const c = checkRows(ai4i, r.rows)
  expect(c.errors).toEqual([])
  expect(c.rows[0]).toMatchObject({ air_temperature_k: 298.9, rotational_speed_rpm: 1529, product_type: "L" })
})

test("고장 난 값이 있으면 checkRows 가 오류를 낸다 (시험이 통과만 하는 시험이 아님)", () => {
  const r = csvToInputRows(ai4i, parseCsv("air_temperature_k,product_type\nabc,Z\n"))
  expect(checkRows(ai4i, r.rows).errors.length).toBeGreaterThan(0)
})

test("10,000줄 검사가 느리지 않다", () => {
  const rows = Array.from({ length: 10_000 }, (_, i) => ({
    air_temperature_k: String(290 + (i % 20)),
    process_temperature_k: "308.8",
    rotational_speed_rpm: String(1400 + (i % 300)),
    torque_nm: "32.7",
    tool_wear_min: String(i % 250),
    product_type: "LMH"[i % 3],
  }))
  const t0 = performance.now()
  const c = checkRows(ai4i, rows)
  const ms = performance.now() - t0
  console.log(`checkRows 10000줄: ${ms.toFixed(1)} ms`)
  expect(c.rows).toHaveLength(10_000)
  expect(c.errors).toEqual([])
  expect(ms).toBeLessThan(500)
})
