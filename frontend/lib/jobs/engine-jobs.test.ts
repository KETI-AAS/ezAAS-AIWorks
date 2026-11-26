import { expect, test } from "vitest"

import type { JobListItem } from "@/lib/de/client"
import { formatRelativeTime, stampOf } from "@/lib/background-jobs"
import { engineJobKey, engineTimeOf, hrefOfEngineJob, isUnregisteredJob, statusOfEngine, titleOfEngineJob, toEngineJobInput } from "@/lib/jobs/engine-jobs"
import { registeredVersionsFromBody, UNKNOWN_REGISTERED } from "@/lib/registry/registered-versions"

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

test("링크: 추론은 그 판의 추론 화면에 잡을 달고, 학습은 학습 잡 화면, 올리기 검사는 그 버전의 등록 결과 화면", () => {
  expect(hrefOfEngineJob({ kind: "inference", job_id: 12, ai_model_version_id: 3 })).toBe("/models/reg-3/deploy?job=12")
  expect(hrefOfEngineJob({ kind: "train", job_id: 5, ai_model_version_id: 3 })).toBe("/training/runs/5")
  expect(hrefOfEngineJob({ kind: "prep", job_id: 9, ai_model_version_id: 4 })).toBe("/register/result/4")
})

test("링크: 버전 번호가 없으면 지어내지 않는다(추론은 없음, 올리기 검사는 목록)", () => {
  expect(hrefOfEngineJob({ kind: "inference", job_id: 12, ai_model_version_id: null })).toBeNull()
  expect(hrefOfEngineJob({ kind: "prep", job_id: 9, ai_model_version_id: null })).toBe("/models")
  expect(hrefOfEngineJob({ kind: "other", job_id: 9, ai_model_version_id: 1 })).toBeNull()
})

test("제목은 엔진이 준 값만 쓴다: 대기 순번 · 처리한 줄", () => {
  expect(titleOfEngineJob(job({ job_id: 11, status: "queued", queue_position: 2 }))).toBe("추론 · 버전 3 · 작업 11 · 대기 약 2번째")
  expect(titleOfEngineJob(job({ job_id: 12, kind: "train", status: "running", processed: 3, total: 10 }))).toBe("학습 · 버전 3 · 작업 12 · 3 / 10")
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

// 종 줄이 찍는 글 — 올릴 때 stampOf(at, 받은 때) 로 정한 시각을 formatRelativeTime 에 준다(provider · bell 과 같은 길).
const labelOf = (item: JobListItem, now: number, received: number) => {
  const input = toEngineJobInput(item, true, now)
  return formatRelativeTime(stampOf(input?.at, received), now)
}

test("종 시각: 50분 전에 끝난 학습은 받은 때가 지금이어도 「50분 전」 이다", () => {
  const item = job({ kind: "train", status: "succeeded", finished_at: "2026-11-23T11:10:00Z", started_at: "2026-11-23T10:00:00Z" })
  expect(toEngineJobInput(item, false, NOW)?.at).toBe(Date.parse("2026-11-23T11:10:00Z"))
  expect(labelOf(item, NOW, NOW)).toBe("50분 전")
})

test("종 시각: 진행 중이면 시작한 때, 시작 전이면 만든 때, 끝난 잡은 끝난 때 → 시작 → 만든 때 순", () => {
  const running = job({ status: "running", started_at: "2026-11-23T11:20:00Z", created_at: "2026-11-23T11:00:00Z" })
  expect(engineTimeOf(running)).toBe(Date.parse("2026-11-23T11:20:00Z"))
  expect(labelOf(running, NOW, NOW)).toBe("40분 전")
  expect(engineTimeOf(job({ status: "queued", started_at: null, created_at: "2026-11-23T11:00:00Z" }))).toBe(Date.parse("2026-11-23T11:00:00Z"))
  expect(engineTimeOf(job({ status: "failed", finished_at: null, started_at: "2026-11-23T11:30:00Z" }))).toBe(Date.parse("2026-11-23T11:30:00Z"))
  expect(engineTimeOf(job({ status: "failed", finished_at: null, started_at: null, created_at: "2026-11-23T11:40:00Z" }))).toBe(Date.parse("2026-11-23T11:40:00Z"))
})

test("종 시각: 시각이 없거나 날짜가 아니면 죽지 않고 받은 때로 돌아간다(NaN 글 없음)", () => {
  const none = job({ status: "running", created_at: null, started_at: null })
  expect(engineTimeOf(none)).toBeUndefined()
  expect(toEngineJobInput(none, false, NOW)).not.toHaveProperty("at")
  expect(labelOf(none, NOW, NOW)).toBe("방금 전")
  const bad = job({ status: "succeeded", finished_at: "not-a-date", started_at: "", created_at: "2026-11-23T11:40:00Z" })
  expect(engineTimeOf(bad)).toBe(Date.parse("2026-11-23T11:40:00Z"))
  expect(engineTimeOf(job({ status: "succeeded", finished_at: "x", started_at: "y", created_at: "z" }))).toBeUndefined()
  expect(stampOf(Number.NaN, 123)).toBe(123)
  expect(stampOf(undefined, 123)).toBe(123)
  expect(labelOf(job({ status: "succeeded", finished_at: "x", started_at: "y", created_at: "z" }), NOW, NOW)).not.toContain("NaN")
})

test("종 시각: 같은 줄이 주기마다 다시 와도 시각은 그대로다(받는 때가 달라져도)", () => {
  const item = job({ kind: "train", status: "succeeded", finished_at: "2026-11-23T11:10:00Z" })
  const first = toEngineJobInput(item, true, NOW)
  const later = toEngineJobInput(item, true, NOW + 5000)
  const muchLater = toEngineJobInput(item, true, NOW + 60_000)
  expect(later?.at).toBe(first?.at)
  expect(muchLater?.at).toBe(first?.at)
  expect(stampOf(first?.at, NOW)).toBe(stampOf(muchLater?.at, NOW + 60_000))
})

// ── 등록 행 없는 판(엔진에만 있는 판)의 작업은 404 로 보내지 않는다 ───────────────────────
const reg = (...v: number[]) => registeredVersionsFromBody({ items: v.map((n) => ({ ai_model_version_id: n })) }, 200)

test("링크(등록 행 있음): 있는 판의 추론 · 올리기 검사는 지금 주소", () => {
  expect(hrefOfEngineJob({ kind: "inference", job_id: 12, ai_model_version_id: 3 }, reg(3))).toBe("/models/reg-3/deploy?job=12")
  expect(hrefOfEngineJob({ kind: "prep", job_id: 9, ai_model_version_id: 4 }, reg(4))).toBe("/register/result/4")
})

test("링크(등록 행 없음): 목록에 없는 판의 추론 · 올리기 검사는 링크하지 않는다 · 학습은 등록 행과 상관없이 그대로", () => {
  expect(hrefOfEngineJob({ kind: "inference", job_id: 12, ai_model_version_id: 3 }, reg(5))).toBeNull()
  expect(hrefOfEngineJob({ kind: "prep", job_id: 9, ai_model_version_id: 4 }, reg(5))).toBeNull()
  expect(hrefOfEngineJob({ kind: "train", job_id: 5, ai_model_version_id: 3 }, reg(5))).toBe("/training/runs/5")
  // 판 번호가 없는 올리기 검사는 모델 목록(등록 행과 무관)
  expect(hrefOfEngineJob({ kind: "prep", job_id: 9, ai_model_version_id: null }, reg(5))).toBe("/models")
})

test("링크(모름): 등록 목록을 못 읽었거나 목록이 잘렸으면 지금처럼 링크한다(작업대 · 결과 화면이 안내)", () => {
  expect(hrefOfEngineJob({ kind: "inference", job_id: 12, ai_model_version_id: 3 }, UNKNOWN_REGISTERED)).toBe("/models/reg-3/deploy?job=12")
  const cut = registeredVersionsFromBody({ items: [{ ai_model_version_id: 5 }] }, 1)
  expect(hrefOfEngineJob({ kind: "prep", job_id: 9, ai_model_version_id: 4 }, cut)).toBe("/register/result/4")
})

test("종 항목: 등록 행 없는 판은 href 없이 unregistered 표시, 있음 · 모름은 링크", () => {
  const finished = job({ kind: "prep", job_id: 9, status: "succeeded", ai_model_version_id: 4, finished_at: "2026-11-23T11:55:00Z" })
  const none = toEngineJobInput(finished, false, NOW, null, reg(5))
  expect(none).toMatchObject({ id: "prep-9", status: "completed", unregistered: true })
  expect(none).not.toHaveProperty("href")
  const yes = toEngineJobInput(finished, false, NOW, null, reg(4))
  expect(yes).toMatchObject({ href: "/register/result/4" })
  expect(yes).not.toHaveProperty("unregistered")
  const unknown = toEngineJobInput(finished, false, NOW)
  expect(unknown).toMatchObject({ href: "/register/result/4" })
  expect(unknown).not.toHaveProperty("unregistered")
})

test("등록 행 없음 판정은 추론 · 올리기 검사 줄에만, 링크 규칙과 같은 판정이다", () => {
  expect(isUnregisteredJob({ kind: "inference", ai_model_version_id: 3 }, reg(5))).toBe(true)
  expect(isUnregisteredJob({ kind: "prep", ai_model_version_id: 3 }, reg(5))).toBe(true)
  expect(isUnregisteredJob({ kind: "train", ai_model_version_id: 3 }, reg(5))).toBe(false)
  expect(isUnregisteredJob({ kind: "inference", ai_model_version_id: 3 }, reg(3))).toBe(false)
  expect(isUnregisteredJob({ kind: "inference", ai_model_version_id: 3 }, UNKNOWN_REGISTERED)).toBe(false)
  expect(isUnregisteredJob({ kind: "inference", ai_model_version_id: null }, reg(3))).toBe(false)
})
