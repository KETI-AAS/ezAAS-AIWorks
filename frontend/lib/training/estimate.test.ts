import { describe, expect, it } from "vitest"

import type { JobListItem } from "@/lib/de/client"

import { elapsedText, lastElapsedSeconds } from "./estimate"

// 지난 학습 걸린 시간만 본다. 못 보는 것: 시계가 어긋난 서버 시각.
const job = (over: Partial<JobListItem>): JobListItem => ({
  job_id: 1, kind: "train", status: "succeeded", processed: null, total: null, cancel_requested: false, error: null,
  created_at: null, started_at: "2026-12-01T10:00:00Z", finished_at: "2026-12-01T10:03:00Z", queue_position: null,
  user_id: null, ai_model_version_id: 7, ...over,
})

describe("예상 시간", () => {
  it("같은 판 성공 학습 가운데 job_id 가 가장 큰 것의 초", () => {
    const jobs = [job({ job_id: 2 }), job({ job_id: 5, finished_at: "2026-12-01T10:10:00Z" }), job({ job_id: 3 })]
    expect(lastElapsedSeconds(jobs, 7)).toBe(600)
  })
  it("다른 판 · 실패 · 학습 아님 · 시작이나 끝이 빈 것은 건너뛴다", () => {
    const jobs = [
      job({ job_id: 9, ai_model_version_id: 8 }),
      job({ job_id: 8, status: "failed" }),
      job({ job_id: 7, kind: "inference" }),
      job({ job_id: 6, finished_at: null }),
      job({ job_id: 5, started_at: null }),
      job({ job_id: 4 }),
    ]
    expect(lastElapsedSeconds(jobs, 7)).toBe(180)
    expect(lastElapsedSeconds(jobs.slice(0, 5), 7)).toBeNull()
    expect(lastElapsedSeconds([], 7)).toBeNull()
  })
  it("한 분 아래는 「1분 안」, 그 위는 반올림한 분", () => {
    expect(elapsedText(0)).toBe("1분 안")
    expect(elapsedText(59)).toBe("1분 안")
    expect(elapsedText(60)).toBe("약 1분")
    expect(elapsedText(89)).toBe("약 1분")
    expect(elapsedText(90)).toBe("약 2분")
    expect(elapsedText(600)).toBe("약 10분")
  })
})
