// 못 보는 것: 화면에 어떻게 그려지는지(그림은 e2e 가 본다). 여기서는 계산만 맞댄다.
import { expect, test } from "vitest"

import { NO_LIMITS } from "./checks"
import type { InputField } from "./contract"
import { decideRun, gateOf, inputProgress, remainingRequired, stepOf, switchEffect, type GateArgs } from "./run-gate"

const num = (name: string): InputField => ({ name, dtype: "float", required: true })
const inputs = [num("회전수"), num("공급 전류")]
const base: GateArgs = { connected: true, tab: "table", inputs, limits: NO_LIMITS, rows: [{ 회전수: "1480", "공급 전류": "12.6" }], files: {}, csv: null, checkErrorCount: 0, hintBytes: 10 }

test("걸음: 실행 단계로 1 · 2 · 3 을 세고, 결과를 접으면 걸음 1 이다", () => {
  expect(["idle", "error", "canceled"].map((p) => stepOf(p as never, false))).toEqual([1, 1, 1])
  expect(["uploading", "sending", "waiting", "job"].map((p) => stepOf(p as never, false))).toEqual([2, 2, 2, 2])
  expect(stepOf("done", false)).toBe(3)
  expect(stepOf("done", true)).toBe(1)
})

test("실행 꺼짐 까닭은 지금 순서 그대로: 연결 없음 > CSV 필수 칸 없음 > 파일 형식 > 크기", () => {
  expect(gateOf({ ...base, connected: false }).reason).toBe("AI 엔진에 연결되지 않은 모델입니다.")
  const csv = { file: { size: 100 }, missingRequired: ["회전수"], extraColumns: [] }
  expect(gateOf({ ...base, tab: "csv", csv }).reason).toContain("없는 칸: 회전수")
  // JSON 탭에서는 읽어 둔 CSV 의 필수 칸 없음이 까닭이 되지 않는다.
  expect(gateOf({ ...base, tab: "json", csv }).reason).toBeNull()
  const big = { ...NO_LIMITS, jobInput: 1000 }
  expect(gateOf({ ...base, limits: big, hintBytes: 5000 }).reason).toContain("상한")
  expect(gateOf(base).reason).toBeNull()
})

test("보내기: 까닭이 있으면 막히고, 파일 길이 크면 파일 그대로 · 정답 열 글이 같이 간다", () => {
  const rows = [{ 회전수: 1, "공급 전류": 2 }]
  const checked = { rows, errors: [], notices: [{ row: 0, field: "회전수", reason: "out_of_range" as const, message: "" }] }
  const blockedGate = gateOf({ ...base, connected: false })
  expect(decideRun({ gate: blockedGate, busy: false, tab: "table", jsonText: "[]", csv: null, checked }).kind).toBe("blocked")
  const file = new File(["x"], "a.csv")
  const csv = { file, missingRequired: [], extraColumns: [], answers: { column: "load_ratio", values: ["72.1"] } }
  const gate = gateOf({ ...base, tab: "csv", csv: { file: { size: 5_000_000 }, missingRequired: [], extraColumns: [] } })
  const d = decideRun({ gate, busy: false, tab: "csv", jsonText: "[]", csv, checked })
  expect(d).toMatchObject({ kind: "table-file", outOfRange: [0], answers: { column: "load_ratio" } })
  const bad = decideRun({ gate: gateOf(base), busy: false, tab: "json", jsonText: "{", csv: null, checked })
  expect(bad.kind).toBe("json-error")
})

test("입력 완료: 직접 입력은 채운 칸 / 줄×칸, CSV 와 JSON 은 읽은 줄 수", () => {
  const rows = [{ 회전수: "1480", "공급 전류": "" }, { 회전수: "", "공급 전류": "12.6" }, { 회전수: "1", "공급 전류": "2" }]
  const p = { tab: "table" as const, inputs, rows, files: {}, csvLoaded: false, jsonRows: null }
  expect(inputProgress(p)).toEqual({ kind: "cells", done: 4, total: 6, percent: 67 })
  expect(inputProgress({ ...p, tab: "csv", csvLoaded: true })).toEqual({ kind: "lines", lines: 3 })
  expect(inputProgress({ ...p, tab: "json", jsonRows: 199 })).toEqual({ kind: "lines", lines: 199 })
})

test("탭 오가기: 줄 → JSON 글 · JSON 글 → 줄, 글을 읽을 수 없으면 줄은 그대로, 표 ↔ CSV 는 옮길 것이 없다", () => {
  const rows = [{ 회전수: "1480", "공급 전류": "12.6" }]
  const toJson = switchEffect(inputs, "table", "json", rows, "[]")
  expect(JSON.parse(toJson.jsonText ?? "null")).toEqual([{ 회전수: 1480, "공급 전류": 12.6 }])
  expect(switchEffect(inputs, "json", "csv", rows, '[{"회전수": 7}]').rows?.[0]).toMatchObject({ 회전수: "7", "공급 전류": "" })
  expect(switchEffect(inputs, "json", "table", rows, "{")).toEqual({})
  expect(switchEffect(inputs, "table", "csv", rows, "[]")).toEqual({})
})

test("직접 입력은 필수 칸이 줄마다 다 차야 켜지고, 비어 있으면 남은 칸 수를 까닭으로 말한다(CSV · JSON 탭은 영향 없음)", () => {
  const empty = [{ 회전수: "", "공급 전류": "" }, { 회전수: "1", "공급 전류": " " }]
  expect(remainingRequired(inputs, empty)).toBe(3)
  expect(gateOf({ ...base, rows: empty }).reason).toBe("입력 칸을 모두 채우면 추론할 수 있습니다 — 남은 칸 3")
  // 필수가 아닌 칸은 세지 않는다.
  const optional: InputField[] = [num("회전수"), { name: "비고", dtype: "string", required: false }]
  expect(remainingRequired(optional, [{ 회전수: "1", 비고: "" }])).toBe(0)
  expect(gateOf({ ...base, tab: "json", rows: empty }).reason).toBeNull()
  expect(gateOf({ ...base, tab: "csv", rows: empty }).reason).toBeNull()
  // 칸을 쌓은 모델(값 칸이 아닌 칸이 섞임)은 첫 줄만 센다.
  const stacked: InputField[] = [num("회전수"), { name: "구조", dtype: "json", required: true }]
  expect(remainingRequired(stacked, [{ 회전수: "1", 구조: "" }, { 회전수: "", 구조: "" }])).toBe(1)
})
