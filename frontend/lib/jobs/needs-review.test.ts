import { describe, expect, test } from "vitest"

import { describeJob, type BackgroundJob } from "@/lib/background-jobs"
import type { JobListItem } from "@/lib/de/client"
import { parseSaved, runningOf, shouldNotifySettle, chipSummary } from "@/lib/jobs/activity-store"
import { statusOfItem, titleOfEngineJob, toEngineJobInput } from "@/lib/jobs/engine-jobs"
import { leavePrompt } from "@/lib/jobs/leave-guard"
import { isReviewRow, rowStatusLabel } from "@/lib/jobs/queue-view"
import { isNeedsReviewJob } from "@/lib/register/prep-job-view"

// 사람이 볼 차례(failed · prep.needs_review)는 등록 결과만이 아니라 끝 알림 · 알림 종 · 관리 작업 큐에서도 같은 말(「확인 필요」)이어야 한다.
const NOW = Date.parse("2026-11-26T12:00:00Z")
const prep = (o: Partial<JobListItem>): JobListItem => ({
  job_id: 9, kind: "prep", status: "failed", processed: null, total: null, cancel_requested: false,
  error: { code: "prep.needs_review", message: "모든 관문을 지났으나 검사가 의심으로 남아 사람이 본다" },
  created_at: "2026-11-26T11:50:00Z", started_at: "2026-11-26T11:51:00Z", finished_at: "2026-11-26T11:55:00Z",
  queue_position: null, user_id: 1, ai_model_version_id: 10, ...o,
})

describe("사람이 볼 차례를 가르는 한 곳", () => {
  test("failed 이고 코드가 prep.needs_review 일 때만 참이다", () => {
    expect(isNeedsReviewJob(prep({}))).toBe(true)
    expect(isNeedsReviewJob(prep({ error: { code: "prep.scan_malicious" } }))).toBe(false)
    expect(isNeedsReviewJob(prep({ error: null }))).toBe(false)
    expect(isNeedsReviewJob(prep({ status: "running" }))).toBe(false)
    expect(isNeedsReviewJob(null)).toBe(false)
  })

  test("엔진 줄 → 종 상태: 확인 필요는 needs_review, 다른 failed 는 failed, 진행 · 완료는 그대로", () => {
    expect(statusOfItem(prep({}))).toBe("needs_review")
    expect(statusOfItem(prep({ error: { code: "prep.boom" } }))).toBe("failed")
    expect(statusOfItem(prep({ status: "succeeded", error: null }))).toBe("completed")
    expect(statusOfItem(prep({ status: "running", error: null }))).toBe("running")
    expect(statusOfItem(prep({ status: "weird" }))).toBeNull()
    // 같은 코드라도 올리기 검사가 아닌 잡은 실패 그대로다.
    expect(statusOfItem(prep({ kind: "train" }))).toBe("failed")
  })
})

describe("알림 종 · 끝 알림", () => {
  test("종 항목은 needs_review 로 오르고 글은 「확인 필요」 다(실패가 아니다)", () => {
    const input = toEngineJobInput(prep({}), true, NOW)
    expect(input).toMatchObject({ id: "prep-9", type: "prep", status: "needs_review", title: "올리기 검사 · 버전 10 · 작업 9" })
    expect(describeJob({ type: "prep", status: "needs_review" })).toBe("올리기 검사 확인 필요")
    expect(describeJob({ type: "prep", status: "failed" })).toBe("올리기 검사 실패")
  })

  test("다른 failed 는 그대로 failed 로 오른다", () => {
    expect(toEngineJobInput(prep({ error: { code: "prep.boom", message: "터짐" } }), true, NOW)?.status).toBe("failed")
  })

  test("진행 중이던 일이 확인 필요로 끝나면 끝 알림이 한 번 나가고, 처음부터 끝난 일은 알리지 않는다", () => {
    expect(shouldNotifySettle("running", "needs_review")).toBe(true)
    expect(shouldNotifySettle(undefined, "needs_review")).toBe(false)
    expect(shouldNotifySettle("needs_review", "needs_review")).toBe(false)
  })

  test("끝난 일로 센다: 칩 · 떠나기 경고에 들지 않는다", () => {
    const jobs: BackgroundJob[] = [{ id: "prep-9", type: "prep", status: "needs_review", title: "올리기 검사 · 버전 10 · 작업 9", updatedAt: NOW }]
    expect(runningOf(jobs)).toEqual([])
    expect(chipSummary(jobs, NOW)).toBeNull()
    expect(leavePrompt(jobs)).toBeNull()
  })

  test("새로고침 복원(sessionStorage): needs_review 줄이 살아 돌아온다", () => {
    const saved = JSON.stringify({ jobs: [{ id: "prep-9", type: "prep", status: "needs_review", title: "올리기 검사 · 버전 10 · 작업 9", updatedAt: NOW, href: "/register/result/10" }], unread: 1 })
    expect(parseSaved(saved)?.jobs).toEqual([
      { id: "prep-9", type: "prep", status: "needs_review", title: "올리기 검사 · 버전 10 · 작업 9", updatedAt: NOW, href: "/register/result/10" },
    ])
    // 모르는 상태 낱말은 여전히 버린다.
    expect(parseSaved(JSON.stringify({ jobs: [{ id: "x", type: "prep", status: "weird", title: "t", updatedAt: 1 }], unread: 0 }))?.jobs).toEqual([])
  })
})

describe("결과 보기 가는 곳", () => {
  test("올리기 검사는 어떻게 끝났든 그 버전의 등록 결과 주소로 간다(추론 화면이 아니다)", () => {
    expect(toEngineJobInput(prep({}), true, NOW)?.href).toBe("/register/result/10")
    expect(toEngineJobInput(prep({ error: { code: "prep.boom" } }), true, NOW)?.href).toBe("/register/result/10")
    expect(toEngineJobInput(prep({ status: "succeeded", error: null }), true, NOW)?.href).toBe("/register/result/10")
  })

  test("버전 번호를 모르면 지금처럼 모델 목록이고 제목에 「버전」 이 없다", () => {
    const item = prep({ ai_model_version_id: null })
    expect(toEngineJobInput(item, true, NOW)?.href).toBe("/models")
    expect(titleOfEngineJob(item)).toBe("올리기 검사 · 작업 9")
  })

  test("제목은 「판」 이 아니라 「버전」 이다", () => {
    expect(titleOfEngineJob(prep({ status: "running", error: null }))).toBe("올리기 검사 · 버전 10 · 작업 9")
  })
})

describe("관리 작업 큐", () => {
  test("확인 필요 줄은 「확인 필요」, 다른 failed 는 「실패」 그대로", () => {
    expect(isReviewRow(prep({}))).toBe(true)
    expect(rowStatusLabel(prep({}))).toBe("확인 필요")
    expect(rowStatusLabel(prep({ error: { code: "prep.boom" } }))).toBe("실패")
    expect(rowStatusLabel(prep({ status: "succeeded", error: null }))).toBe("완료")
    expect(rowStatusLabel(prep({ kind: "inference" }))).toBe("실패")
    expect(rowStatusLabel(prep({ status: "starting", error: null }))).toBe("추론 준비 중")
    expect(rowStatusLabel(prep({ status: "weird", error: null }))).toBe("weird")
  })
})
