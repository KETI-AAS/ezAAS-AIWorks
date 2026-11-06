import { expect, test } from "vitest"

import { hrefOf, outcomeOf } from "./use-inference-tracker"

const ok = (status: string) => ({ kind: "ok", status: 200, data: { job_id: 1, status } }) as const

test("알림 종: 끝난 상태만 올리고, 읽기 실패는 다음에 다시 읽고, 404 는 실패로 끝낸다. 링크에 앞 조각 번호가 실린다", () => {
  expect(outcomeOf(ok("running"))).toBeNull()
  expect(outcomeOf(ok("queued"))).toBeNull()
  expect(outcomeOf(ok("succeeded"))).toBe("completed")
  expect(outcomeOf(ok("canceled"))).toBe("canceled")
  expect(outcomeOf(ok("failed"))).toBe("failed")
  expect(outcomeOf({ kind: "wait", retryAfterSeconds: 5, code: "x", message: "m" })).toBeNull()
  expect(outcomeOf({ kind: "error", status: 500, code: "x", message: "m", retryable: true, deMessage: null })).toBeNull()
  expect(outcomeOf({ kind: "error", status: 404, code: "job.not_found", message: "m", retryable: false, deMessage: null })).toBe("failed")
  expect(hrefOf({ modelId: 5, jobId: 12, doneResultId: 9 })).toBe("/models/5/deploy?job=12&done=9")
  expect(hrefOf({ modelId: 5, jobId: 12 })).toBe("/models/5/deploy?job=12")
})
