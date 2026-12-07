import { describe, expect, it } from "vitest"

import type { BackgroundJob } from "@/lib/background-jobs"

import { keepsFinishedTrain, settledTrainRow } from "./settle-train"

const row = (over: Partial<BackgroundJob> = {}): BackgroundJob => ({
  id: "train-60",
  type: "training",
  status: "running",
  title: "학습 · 버전 3 · 작업 60",
  href: "/training/runs/60",
  updatedAt: 1,
  ...over,
})

describe("학습 화면이 끝을 알면 칩 줄을 맞춘다", () => {
  it.each([
    ["succeeded", "completed"],
    ["failed", "failed"],
    ["canceled", "canceled"],
  ])("엔진 상태 %s 는 %s", (engine, want) => {
    expect(settledTrainRow([row()], { job_id: 60, status: engine })).toEqual({
      id: "train-60",
      type: "training",
      status: want,
      title: "학습 · 버전 3 · 작업 60",
      href: "/training/runs/60",
    })
  })

  it.each(["학습 · 버전 3 · 작업 60 · 120 / 500", "학습 · 버전 3 · 작업 60 · 대기 약 2번째"])("진행 꼬리를 뗀다: %s", (title) => {
    expect(settledTrainRow([row({ title })], { job_id: 60, status: "succeeded" })?.title).toBe("학습 · 버전 3 · 작업 60")
  })

  it("아직 도는 작업 · 모르는 상태는 두지 않고 그대로", () => {
    expect(settledTrainRow([row()], { job_id: 60, status: "running" })).toBeNull()
    expect(settledTrainRow([row()], { job_id: 60, status: "queued" })).toBeNull()
    expect(settledTrainRow([row()], { job_id: 60, status: "mystery" })).toBeNull()
  })

  it("줄이 없거나 이미 끝난 줄이면 새 알림을 만들지 않는다", () => {
    expect(settledTrainRow([], { job_id: 60, status: "succeeded" })).toBeNull()
    expect(settledTrainRow([row({ status: "completed" })], { job_id: 60, status: "succeeded" })).toBeNull()
    expect(settledTrainRow([row({ id: "train-59" })], { job_id: 60, status: "succeeded" })).toBeNull()
  })

  it("늦게 온 「진행 중」 읽기는 끝난 학습 줄을 되돌리지 않는다", () => {
    expect(keepsFinishedTrain(row({ status: "completed" }), { status: "running" })).toBe(true)
    expect(keepsFinishedTrain(row(), { status: "running" })).toBe(false)
    expect(keepsFinishedTrain(row({ status: "completed" }), { status: "failed" })).toBe(false)
    expect(keepsFinishedTrain({ type: "prep", status: "failed" }, { status: "running" })).toBe(false)
  })
})
