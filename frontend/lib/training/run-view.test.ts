import { expect, it } from "vitest"

import { jobFailureMessage } from "@/lib/de/messages"

import { failureView, isTerminal, provenanceView, statusText } from "./run-view"

// 잡 본문 → 낱말 변환만 본다. 못 보는 것: 실제 엔진이 주는 잡 본문 모양(끝 시험이 본다).
it("문턱 미달 실패는 messages 문구 · 코드 그대로 · 엔진 문구를 내고, 출처는 real / 대역 / 모름으로 가른다", () => {
  const failed = { job_id: 1, status: "failed", error: { code: "training.below_threshold", message: "f1 0.31 < 0.4" } }
  expect(failureView(failed)).toEqual({
    message: jobFailureMessage("training.below_threshold"),
    code: "training.below_threshold",
    deMessage: "f1 0.31 < 0.4",
  })
  expect(statusText(failed)).toBe("실패")
  expect(statusText({ job_id: 1, status: "queued", queue_position: 2 })).toBe("대기 중 — 대략 2번째")
  expect(statusText({ job_id: 1, status: "starting" })).toBe("시작하는 중")
  expect(statusText({ job_id: 1, status: "running", processed: 3, total: 100 })).toBe("실행 중 — 학습 3 / 100 회")
  expect(statusText({ job_id: 1, status: "weird" })).toBe("weird")
  expect(isTerminal("canceled") && !isTerminal("running")).toBe(true)
  const ok = (provenance?: string | null) => provenanceView({ job_id: 1, status: "succeeded", provenance })
  expect(ok("real")?.text).toBe("실제 학습 결과")
  expect(ok("simulated")?.text).toBe("예시 결과(실제 모델 값 아님)")
  expect(ok(undefined)?.text).toBe("실제 값인지 모름")
})
