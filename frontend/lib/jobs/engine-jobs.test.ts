import { expect, test } from "vitest"

import type { JobListItem } from "@/lib/de/client"
import { engineJobKey, hrefOfEngineJob, statusOfEngine, titleOfEngineJob, toEngineJobInput } from "@/lib/jobs/engine-jobs"

const NOW = Date.parse("2026-11-23T12:00:00Z")
const job = (o: Partial<JobListItem>): JobListItem => ({
  job_id: 1, kind: "inference", status: "running", processed: null, total: null, cancel_requested: false, error: null,
  created_at: "2026-11-23T11:50:00Z", started_at: null, finished_at: null, queue_position: null, user_id: 1, ai_model_version_id: 3,
  ...o,
})

test("엔진 상태는 진행 · 완료 · 실패 · 취소로 옮기고 모르는 값은 버린다", () => {
  expect(["queued", "starting", "running"].map(statusOfEngine)).toEqual(["running", "running", "running"])
  expect(statusOfEngine("succeeded")).toBe("completed")
  expect(statusOfEngine("failed")).toBe("failed")
  expect(statusOfEngine("canceled")).toBe("canceled")
  expect(statusOfEngine("weird")).toBeNull()
})

test("열쇠에 종류가 들어가 번호가 같아도 겹치지 않고, 추론은 큰 추론 추적의 열쇠와 같다", () => {
  expect(engineJobKey({ kind: "train", job_id: 7 })).toBe("train-7")
  expect(engineJobKey({ kind: "prep", job_id: 7 })).toBe("prep-7")
  expect(toEngineJobInput(job({ job_id: 7 }), false, NOW)?.id).toBe("inference-7")
  expect(toEngineJobInput(job({ job_id: 7, kind: "train" }), false, NOW)?.id).toBe("train-7")
})

test("링크: 추론은 그 판의 추론 화면에 잡을 달고, 학습은 학습 잡 화면, 올리기 검사는 그 판 화면", () => {
  expect(hrefOfEngineJob({ kind: "inference", job_id: 12, ai_model_version_id: 3 })).toBe("/models/reg-3/deploy?job=12")
  expect(hrefOfEngineJob({ kind: "train", job_id: 5, ai_model_version_id: 3 })).toBe("/training/runs/5")
  expect(hrefOfEngineJob({ kind: "prep", job_id: 9, ai_model_version_id: 4 })).toBe("/models/reg-4/deploy")
})

test("링크: 판 번호가 없으면 지어내지 않는다(추론은 없음, 올리기 검사는 목록)", () => {
  expect(hrefOfEngineJob({ kind: "inference", job_id: 12, ai_model_version_id: null })).toBeNull()
  expect(hrefOfEngineJob({ kind: "prep", job_id: 9, ai_model_version_id: null })).toBe("/models")
  expect(hrefOfEngineJob({ kind: "other", job_id: 9, ai_model_version_id: 1 })).toBeNull()
})

test("제목은 엔진이 준 값만 쓴다: 대기 순번 · 처리한 줄", () => {
  expect(titleOfEngineJob(job({ job_id: 11, status: "queued", queue_position: 2 }))).toBe("추론 · 판 3 · 작업 11 · 대기 약 2번째")
  expect(titleOfEngineJob(job({ job_id: 12, kind: "train", status: "running", processed: 3, total: 10 }))).toBe("학습 · 판 3 · 작업 12 · 3 / 10")
  expect(titleOfEngineJob(job({ job_id: 13, kind: "prep", status: "failed", ai_model_version_id: null }))).toBe("올리기 검사 · 작업 13")
})

test("종류 셋이 각자 종 항목이 된다", () => {
  const out = [job({ kind: "prep", job_id: 1 }), job({ kind: "train", job_id: 2 }), job({ kind: "inference", job_id: 3 })].map((j) =>
    toEngineJobInput(j, false, NOW),
  )
  expect(out.map((o) => o?.type)).toEqual(["prep", "training", "inference"])
  expect(out.every((o) => o?.status === "running" && o.href)).toBe(true)
})

test("끝난 잡은 최근 한 시간 안의 것만 처음부터 보이고, 이미 알던 잡은 오래돼도 남는다", () => {
  const recent = job({ status: "succeeded", finished_at: "2026-11-23T11:30:00Z" })
  const old = job({ status: "succeeded", finished_at: "2026-11-23T09:00:00Z" })
  expect(toEngineJobInput(recent, false, NOW)?.status).toBe("completed")
  expect(toEngineJobInput(old, false, NOW)).toBeNull()
  expect(toEngineJobInput(old, true, NOW)?.status).toBe("completed")
})

test("끝난 시각을 읽을 수 없으면 처음부터는 올리지 않고, 진행 중인 잡은 시각과 상관없이 올린다", () => {
  expect(toEngineJobInput(job({ status: "failed", finished_at: null, created_at: null }), false, NOW)).toBeNull()
  expect(toEngineJobInput(job({ status: "running", created_at: null }), false, NOW)?.status).toBe("running")
})

test("모르는 종류 · 모르는 상태는 올리지 않는다", () => {
  expect(toEngineJobInput(job({ kind: "other" }), false, NOW)).toBeNull()
  expect(toEngineJobInput(job({ status: "weird" }), false, NOW)).toBeNull()
})
