import { expect, test } from "vitest"

import { lineOf, logLines } from "@/lib/training/log-lines"
import type { TrainRunReport } from "@/lib/training/report-body"

const report = (events: Record<string, unknown>[]): TrainRunReport => ({
  run: {}, recipe: {}, result: null, model_file: null, events, container: null, log: null,
})

test("줄은 「이전 → 이후 · 이유 · 세부」 이고 값이 없는 조각은 뺀다", () => {
  expect(lineOf({ from_status: "queued", to_status: "starting", reason: null, detail: null, created_at: "2026-11-23T01:00:00Z" }).text).toBe("대기 중 → 시작하는 중")
  expect(lineOf({ from_status: "running", to_status: "failed", reason: "train.oom", detail: "메모리 부족" }).text).toBe("실행 중 → 실패 · train.oom · 메모리 부족")
  expect(lineOf({ to_status: "queued" }).text).toBe("대기 중")
})

test("모르는 상태는 받은 글 그대로, 아무것도 없으면 내용 없음이라고 적는다", () => {
  expect(lineOf({ from_status: "queued", to_status: "weird" }).text).toBe("대기 중 → weird")
  expect(lineOf({}).text).toBe("상태 바뀜(내용 없음)")
})

test("세부가 객체여도 한 줄로 이어 붙인다", () => {
  expect(lineOf({ to_status: "failed", detail: { code: "x" } }).text).toBe('실패 · { "code": "x" }')
})

test("시각 순으로 놓고, 시각이 같거나 없으면 받은 차례를 지킨다", () => {
  const lines = logLines(
    report([
      { to_status: "running", created_at: "2026-11-23T01:00:05Z" },
      { to_status: "queued", created_at: "2026-11-23T01:00:00Z" },
      { to_status: "starting" },
    ]),
  )
  expect(lines.map((l) => l.text)).toEqual(["대기 중", "실행 중", "시작하는 중"])
})

test("기록이 없으면 빈 목록이다", () => {
  expect(logLines(report([]))).toEqual([])
})
