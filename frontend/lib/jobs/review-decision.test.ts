import { describe, expect, test, vi, afterEach } from "vitest"

import { jobMessage } from "@/lib/background-jobs"
import { approveReview, rejectReview, type JobListItem, type ModelVersionStatus } from "@/lib/de/client"
import { keepsDecision, parseSaved, shouldNotifySettle } from "@/lib/jobs/activity-store"
import { reviewSnapshotFinal, reviewVersionOf, toEngineJobInput } from "@/lib/jobs/engine-jobs"
import { rowStatusLabel, showsUnderStatusFilter } from "@/lib/jobs/queue-view"
import { prepJobView } from "@/lib/register/prep-job-view"
import { validationGroups } from "@/lib/register/validation-view"
import { readinessView } from "@/lib/register/readiness-view"

// 확인 필요 판은 관리자가 정해도 잡 상태가 failed · prep.needs_review 로 남는다(엔진 계약) — 종 · 토스트 · 작업 표 · 등록 결과 모두 모델 판 GET 의 review 를 먼저 본다.
const NOW = Date.parse("2026-11-26T12:00:00Z")
const MESSAGE = "모든 관문을 지났으나 검사가 의심으로 남아 사람이 본다 — 의심: executable_name reference/run.sh"
const prep = (o: Partial<JobListItem> = {}): JobListItem => ({
  job_id: 9, kind: "prep", status: "failed", processed: null, total: null, cancel_requested: false,
  error: { code: "prep.needs_review", message: MESSAGE },
  created_at: "2026-11-26T11:50:00Z", started_at: "2026-11-26T11:51:00Z", finished_at: "2026-11-26T11:55:00Z",
  queue_position: null, user_id: 1, ai_model_version_id: 10, ...o,
})
const snap = (o: Partial<ModelVersionStatus>): Pick<ModelVersionStatus, "prepare" | "readiness" | "review"> => ({
  // 승인 · 거절 뒤에도 prepare 는 failed · prep.needs_review 그대로다
  prepare: { job_id: 9, status: "failed", error: { code: "prep.needs_review", message: MESSAGE }, provenance: "real" },
  readiness: null,
  review: null,
  ...o,
})
const APPROVED = { decision: "approved" as const, by: 42, at: "2026-11-26T12:00:00Z", reason: null }
const REJECTED = { decision: "rejected" as const, by: 42, at: "2026-11-26T12:00:00Z", reason: "의심 파일을 못 믿는다" }
const READY = { state: "ready", missing: null, conflicts: null }
const DEGRADED = { state: "degraded", missing: [{ what: "framework_version", fill: "engine" }], conflicts: null }

describe("종 · 토스트(엔진 줄 → 종 항목)", () => {
  test("판을 못 읽었으면 확인 필요 그대로 — 글에 이름이 실린다", () => {
    const input = toEngineJobInput(prep(), true, NOW)
    expect(input).toMatchObject({ status: "needs_review", note: { tone: "warn", text: "확인 필요 — 관리자 승인이 필요한 파일이 있습니다 (reference/run.sh)" } })
    // 이 잡의 판이 아닌 읽기(그 뒤 다시 올림)는 쓰지 않는다
    expect(toEngineJobInput(prep(), true, NOW, snap({ prepare: { job_id: 12, status: "running", error: null }, review: APPROVED }))?.status).toBe("needs_review")
  })

  test("승인 뒤 prepare 는 needs_review 그대로인데 종은 「관리자가 승인했습니다 — 추론 가능」(끝남 · 초록)", () => {
    const input = toEngineJobInput(prep(), true, NOW, snap({ review: APPROVED, readiness: READY }))
    expect(input).toMatchObject({ status: "completed", note: { tone: "ok", text: "관리자가 승인했습니다 — 추론 가능" } })
    expect(jobMessage({ type: "prep", status: "completed", note: input?.note })).toBe("관리자가 승인했습니다 — 추론 가능")
  })

  test("승인했으나 판정이 ready 가 아니면 「승인됨 — 빠진 정보가 있어 아직 추론 못 함」(주의)", () => {
    const input = toEngineJobInput(prep(), true, NOW, snap({ review: APPROVED, readiness: DEGRADED }))
    expect(input).toMatchObject({ status: "completed", note: { tone: "warn", text: "승인됨 — 빠진 정보가 있어 아직 추론 못 함" } })
  })

  test("거절 뒤 readiness 가 null 인데 종은 「관리자가 거절했습니다 — 까닭」(실패 · 빨강)", () => {
    const input = toEngineJobInput(prep(), true, NOW, snap({ review: REJECTED, readiness: null }))
    expect(input).toMatchObject({ status: "failed", note: { tone: "err", text: "관리자가 거절했습니다 — 의심 파일을 못 믿는다" } })
  })

  test("확인 필요가 아닌 줄에는 글이 붙지 않는다", () => {
    expect(toEngineJobInput(prep({ error: { code: "prep.boom", message: "터짐" } }), true, NOW, snap({ review: APPROVED }))).not.toHaveProperty("note")
  })

  test("결정을 알리는 끝 알림: 확인 필요로 알던 판이 승인 → 끝남 · 거절 → 실패가 되면 한 번 나간다", () => {
    expect(shouldNotifySettle("needs_review", "completed")).toBe(true)
    expect(shouldNotifySettle("needs_review", "failed")).toBe(true)
    expect(shouldNotifySettle("needs_review", "needs_review")).toBe(false)
    expect(shouldNotifySettle("completed", "completed")).toBe(false)
    expect(shouldNotifySettle(undefined, "completed")).toBe(false)
  })

  test("새로고침 복원(sessionStorage)에 줄 글이 살아 돌아온다", () => {
    const note = { text: "관리자가 승인했습니다 — 추론 가능", tone: "ok" }
    const saved = JSON.stringify({ jobs: [{ id: "prep-9", type: "prep", status: "completed", title: "t", updatedAt: NOW, note }], unread: 1 })
    expect(parseSaved(saved)?.jobs[0].note).toEqual(note)
    const broken = JSON.stringify({ jobs: [{ id: "prep-9", type: "prep", status: "completed", title: "t", updatedAt: NOW, note: { text: 3, tone: "x" } }], unread: 0 })
    expect(parseSaved(broken)?.jobs[0]).not.toHaveProperty("note")
  })

  test("읽기 열쇠: 확인 필요 줄만 판을 읽고, 결정이 났거나 마지막 잡이 아니면 더 읽지 않는다", () => {
    expect(reviewVersionOf(prep())).toBe(10)
    expect(reviewVersionOf(prep({ error: { code: "prep.boom" } }))).toBeNull()
    expect(reviewVersionOf(prep({ ai_model_version_id: null }))).toBeNull()
    expect(reviewSnapshotFinal(prep(), snap({}))).toBe(false)
    expect(reviewSnapshotFinal(prep(), snap({ review: APPROVED }))).toBe(true)
    expect(reviewSnapshotFinal(prep(), snap({ prepare: { job_id: 30, status: "running", error: null } }))).toBe(true)
    expect(reviewSnapshotFinal(prep(), undefined)).toBe(false)
  })
})

describe("작업 표 · 등록 결과", () => {
  test("작업 표 상태 말: 정했으면 승인됨 · 거절됨, 모르면 확인 필요", () => {
    expect(rowStatusLabel(prep())).toBe("확인 필요")
    expect(rowStatusLabel(prep(), null)).toBe("확인 필요")
    expect(rowStatusLabel(prep(), APPROVED)).toBe("승인됨")
    expect(rowStatusLabel(prep(), REJECTED)).toBe("거절됨")
    expect(rowStatusLabel(prep({ error: { code: "prep.boom" } }), APPROVED)).toBe("실패")
  })

  test("작업 큐 「실패」 거르기: 승인된 확인 필요 줄은 빠지고 거절됨 · 확인 필요 · 진짜 실패는 남는다 / 다른 거르기는 그대로", () => {
    expect(showsUnderStatusFilter("failed", prep(), APPROVED)).toBe(false)
    expect(showsUnderStatusFilter("failed", prep(), REJECTED)).toBe(true)
    expect(showsUnderStatusFilter("failed", prep(), null)).toBe(false) // 결정 전 확인 필요는 실패가 아니다(관제 11-28 04:5x)
    expect(showsUnderStatusFilter("failed", prep({ error: { code: "prep.boom" } }), APPROVED)).toBe(true)
    expect(showsUnderStatusFilter("", prep(), APPROVED)).toBe(true)
    expect(showsUnderStatusFilter("succeeded", prep(), APPROVED)).toBe(true)
  })

  test("prepJobView: 승인 뒤 잡은 failed 인데 낱말 · 글은 승인됨 · 거절됨이고 확인 필요가 아니다", () => {
    const job = { status: "failed", error: { code: "prep.needs_review", message: MESSAGE } }
    expect(prepJobView(job)).toMatchObject({ word: "확인 필요", tone: "warn", needsReview: true, phase: "pending" })
    expect(prepJobView(job, { review: APPROVED, readinessState: "ready" })).toMatchObject({ word: "승인됨", tone: "ok", needsReview: false, phase: "approved", detail: "관리자가 승인했습니다 — 추론 가능" })
    expect(prepJobView(job, { review: APPROVED, readinessState: "degraded" })).toMatchObject({ word: "승인됨", tone: "warn", needsReview: false, phase: "approved_not_ready" })
    expect(prepJobView(job, { review: REJECTED, readinessState: null })).toMatchObject({ word: "거절됨", tone: "err", needsReview: false, detail: "관리자가 거절했습니다 — 의심 파일을 못 믿는다" })
  })

  test("검증 카드 잡 줄도 같은 글이다", () => {
    const job = { status: "failed", error: { code: "prep.needs_review", message: MESSAGE } }
    const v = snap({ review: APPROVED, readiness: READY })
    const view = readinessView(v)
    const input = (review: typeof APPROVED | typeof REJECTED | null) => ({
      result: {} as never, job, jobId: 9, prepareError: null, finished: true, scanVerdict: "suspicious", view, contract: null, review,
    })
    const line = (review: typeof APPROVED | typeof REJECTED | null) => {
      const g = validationGroups({ ...input(review), result: { ai_model_version_id: 10, dataset: { ai_dataset_id: 1, name: "d", aid_version_id: 0, version: "", reused: false } } as never })
      return g[0].lines.find((l) => l.key === "job")
    }
    expect(line(null)).toMatchObject({ tone: "warn", word: "확인 필요" })
    expect(line(APPROVED)).toMatchObject({ tone: "ok", word: "승인됨", text: "관리자가 승인했습니다 — 추론 가능" })
    expect(line(REJECTED)).toMatchObject({ tone: "err", word: "거절됨" })
  })
})

describe("승인 · 거절 클라이언트 함수", () => {
  afterEach(() => vi.unstubAllGlobals())

  test("승인은 본문 없이 POST, 거절은 {reason} 한 칸으로 /api/de 만 부른다", async () => {
    const fn = vi.fn(async () => Response.json({ ai_model_version_id: 17, review: APPROVED }))
    vi.stubGlobal("fetch", fn)
    expect(await approveReview(17)).toMatchObject({ kind: "ok", status: 200, data: { review: { decision: "approved" } } })
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("/api/de/model-versions/17/review/approve")
    expect(init.method).toBe("POST")
    expect(init.body).toBeUndefined()

    await rejectReview(17, "의심 파일을 못 믿는다")
    const [rurl, rinit] = fn.mock.calls[1] as unknown as [string, RequestInit]
    expect(rurl).toBe("/api/de/model-versions/17/review/reject")
    expect(rinit.method).toBe("POST")
    expect(JSON.parse(rinit.body as string)).toEqual({ reason: "의심 파일을 못 믿는다" })
  })

  test("409 는 코드 · 엔진 글(reason 낱말 포함)이 그대로 온다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: { code: "prep.review_refused", message: "x (reason=bundle_changed)", retryable: false } }, { status: 409 })),
    )
    expect(await approveReview(17)).toMatchObject({ kind: "error", status: 409, code: "prep.review_refused", deMessage: "x (reason=bundle_changed)" })
  })
})

describe("같은 탭 관리 큐가 줄을 바로 올릴 때(끝 알림 한 번)", () => {
  test("결정 뒤 모델 판으로 만든 줄 입력은 확인 필요 → 끝남(승인) · 실패(거절)이고, 이어서 오는 같은 상태의 엔진 읽기는 알림을 또 내지 않는다", () => {
    const approved = toEngineJobInput(prep(), true, NOW, snap({ review: APPROVED, readiness: READY }))
    expect(approved?.status).toBe("completed")
    expect(shouldNotifySettle("needs_review", approved!.status)).toBe(true) // 관리 큐가 올릴 때 한 번
    expect(shouldNotifySettle(approved!.status, toEngineJobInput(prep(), true, NOW, snap({ review: APPROVED, readiness: READY }))!.status)).toBe(false) // 다음 엔진 읽기
    const rejected = toEngineJobInput(prep(), true, NOW, snap({ review: REJECTED }))
    expect(shouldNotifySettle("needs_review", rejected!.status)).toBe(true)
    expect(shouldNotifySettle(rejected!.status, rejected!.status)).toBe(false)
  })

  test("결정 전에 시작한 엔진 읽기가 늦게 와도 이미 정한 줄을 「확인 필요」 로 되돌리지 않는다", () => {
    const decided = toEngineJobInput(prep(), true, NOW, snap({ review: APPROVED, readiness: READY }))!
    const stale = toEngineJobInput(prep(), true, NOW, snap({ review: null }))!
    expect(stale.status).toBe("needs_review")
    expect(keepsDecision({ status: decided.status, note: decided.note }, stale)).toBe(true)
    // 결정 전 줄 · 글 없는 줄 · 같은 결정 읽기는 그대로 반영한다
    expect(keepsDecision({ status: "needs_review", note: stale.note }, stale)).toBe(false)
    expect(keepsDecision({ status: "failed" }, stale)).toBe(false)
    expect(keepsDecision({ status: decided.status, note: decided.note }, decided)).toBe(false)
  })
})
