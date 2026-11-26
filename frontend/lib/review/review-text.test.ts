import { describe, expect, it } from "vitest"

import type { JobListItem, ModelVersionStatus, ReviewInfo } from "@/lib/de/client"
import { readDeContract } from "@/lib/de/contract-doc"

import {
  REFUSED_REASON_TEXT,
  pendingReviews,
  rejectReasonProblem,
  reviewFailText,
  reviewNotice,
  reviewNoticeOfVersion,
  suspectLabel,
  suspectsOf,
} from "./review-text"

const FIXED = "모든 관문을 지났으나 검사가 의심으로 남아 사람이 본다"
const msg = (tail: string) => `${FIXED} — 의심: ${tail}`
const APPROVED: ReviewInfo = { decision: "approved", by: 42, at: "2026-11-26T07:00:00Z", reason: null }
const REJECTED: ReviewInfo = { decision: "rejected", by: 42, at: "2026-11-26T07:05:00Z", reason: "의심 파일을 못 믿는다" }

describe("의심 항목 이름", () => {
  it("엔진 까닭 글의 「— 의심: <kind> <file>」 에서 이름 하나를 읽는다", () => {
    expect(suspectLabel(msg("executable_name reference/run.sh"))).toBe("reference/run.sh")
    expect(suspectsOf(msg("executable_name reference/run.sh")).items).toEqual([{ kind: "executable_name", file: "reference/run.sh" }])
  })

  it("여럿이면 앞 하나 + 외 n(엔진이 줄인 「외 n」 까지 센다)", () => {
    expect(suspectLabel(msg("executable_name a/run.sh, shared_library lib/x.so"))).toBe("a/run.sh 외 1")
    expect(suspectLabel(msg("k a.sh, k b.sh, k c.sh 외 4"))).toBe("a.sh 외 6")
  })

  it.each([".exe", ".dll", ".com", ".bat", ".cmd", ".ps1", ".sh", ".so", ".dylib"])("0150 확장자 %s 이름도 그대로 읽는다", (ext) => {
    expect(suspectLabel(msg(`executable_name bin/tool${ext}`))).toBe(`bin/tool${ext}`)
    // 표지가 없는 옛 글에서도 아홉 확장자를 찾는다
    expect(suspectLabel(`묶음에 bin/tool${ext} 가 있다`)).toBe(`bin/tool${ext}`)
  })

  it("이름이 없으면 「검사에서 의심으로 남은 항목」", () => {
    expect(suspectLabel(FIXED)).toBe("검사에서 의심으로 남은 항목")
    expect(suspectLabel(undefined)).toBe("검사에서 의심으로 남은 항목")
    expect(suspectLabel(msg(""))).toBe("검사에서 의심으로 남은 항목")
  })
})

describe("등록한 사람에게 보이는 글 한 함수", () => {
  it("결정 전: 확인 필요 — 관리자 승인이 필요한 파일이 있습니다 (이름)", () => {
    expect(reviewNotice({ message: msg("executable_name reference/run.sh") })).toEqual({
      phase: "pending",
      tone: "warn",
      text: "확인 필요 — 관리자 승인이 필요한 파일이 있습니다 (reference/run.sh)",
    })
  })

  it("승인 + 판정 ready: 관리자가 승인했습니다 — 추론 가능", () => {
    expect(reviewNotice({ review: APPROVED, readinessState: "ready" })).toEqual({ phase: "approved", tone: "ok", text: "관리자가 승인했습니다 — 추론 가능" })
  })

  it("승인 + 판정 ready 아님(degraded · 판정 모름): 승인됨 — 빠진 정보가 있어 아직 추론 못 함", () => {
    for (const state of ["degraded", "blocked", null, undefined]) {
      expect(reviewNotice({ review: APPROVED, readinessState: state })).toEqual({
        phase: "approved_not_ready",
        tone: "warn",
        text: "승인됨 — 빠진 정보가 있어 아직 추론 못 함",
      })
    }
  })

  it("승인 + 판정 risk(엇갈림): 승인됨 — 엇갈린 정보가 있어 아직 추론 못 함(관제 11-26)", () => {
    expect(reviewNotice({ review: APPROVED, readinessState: "risk" })).toEqual({
      phase: "approved_not_ready",
      tone: "warn",
      text: "승인됨 — 엇갈린 정보가 있어 아직 추론 못 함",
    })
  })

  it("거절: 관리자가 거절했습니다 — <까닭> · 빨강", () => {
    expect(reviewNotice({ review: REJECTED })).toEqual({ phase: "rejected", tone: "err", text: "관리자가 거절했습니다 — 의심 파일을 못 믿는다" })
  })
})

const version = (o: Partial<ModelVersionStatus>): ModelVersionStatus => ({
  ai_model_version_id: 17,
  prepare: { job_id: 5, status: "failed", error: { code: "prep.needs_review", message: msg("executable_name reference/run.sh") }, provenance: "real" },
  serving: { state: "off", desired_state: "off", changed_at: null },
  readiness: null,
  review: null,
  ...o,
})

describe("모델 판 GET 의 review 를 먼저 본다", () => {
  it("승인 뒤 prepare 는 needs_review 그대로인데 글은 승인됨", () => {
    const v = version({ review: APPROVED, readiness: { state: "ready", missing: null, conflicts: null } })
    expect((v.prepare?.error as { code: string }).code).toBe("prep.needs_review")
    expect(reviewNoticeOfVersion(v)).toMatchObject({ phase: "approved", text: "관리자가 승인했습니다 — 추론 가능" })
    // 판정이 degraded 면 승인돼도 추론 못 한다
    expect(reviewNoticeOfVersion(version({ review: APPROVED, readiness: { state: "degraded", missing: [{ what: "x", fill: "screen" }], conflicts: null } }))?.text).toBe(
      "승인됨 — 빠진 정보가 있어 아직 추론 못 함",
    )
  })

  it("거절 뒤 readiness 가 null 인데 글은 거절됨(까닭은 review.reason)", () => {
    const v = version({ review: REJECTED, readiness: null })
    expect(reviewNoticeOfVersion(v)).toMatchObject({ phase: "rejected", tone: "err", text: "관리자가 거절했습니다 — 의심 파일을 못 믿는다" })
  })

  it("결정 전이면 확인 필요, 마지막 올리기 잡이 확인 필요가 아니면 null", () => {
    expect(reviewNoticeOfVersion(version({}))?.text).toBe("확인 필요 — 관리자 승인이 필요한 파일이 있습니다 (reference/run.sh)")
    expect(reviewNoticeOfVersion(version({ prepare: { job_id: 6, status: "succeeded", error: null } }))).toBeNull()
    expect(reviewNoticeOfVersion(version({ prepare: { job_id: 6, status: "failed", error: { code: "prep.boom" } } }))).toBeNull()
    expect(reviewNoticeOfVersion(null)).toBeNull()
  })
})

const job = (o: Partial<JobListItem>): JobListItem => ({
  job_id: 5, kind: "prep", status: "failed", processed: null, total: null, cancel_requested: false,
  error: { code: "prep.needs_review", message: msg("executable_name reference/run.sh") },
  created_at: "2026-11-26T06:50:00Z", started_at: null, finished_at: "2026-11-26T06:55:00Z", queue_position: null, user_id: 3, ai_model_version_id: 17, ...o,
})

describe("관리자 「확인 필요」 목록 거르기", () => {
  const open = { prepare: { job_id: 5, status: "failed", error: null }, review: null }

  it("확인 필요로 끝났고 마지막 올리기 잡이며 아직 안 정한 판만 모은다 — 의심 항목은 엔진 글 그대로", () => {
    expect(pendingReviews([job({})], { 17: open })).toEqual([
      { key: "prep-5", jobId: 5, versionId: 17, userId: 3, at: "2026-11-26T06:55:00Z", suspect: "executable_name reference/run.sh" },
    ])
  })

  it("승인 · 거절한 판은 prepare 가 needs_review 그대로여도 빠진다", () => {
    expect(pendingReviews([job({})], { 17: { ...open, review: APPROVED } })).toEqual([])
    expect(pendingReviews([job({})], { 17: { ...open, review: REJECTED } })).toEqual([])
  })

  it("다른 잡 · 다른 실패 · 판을 못 읽은 줄 · 새로 다시 올려 마지막 잡이 바뀐 판은 뺀다", () => {
    expect(pendingReviews([job({ error: { code: "prep.boom" } })], { 17: open })).toEqual([])
    expect(pendingReviews([job({ kind: "train" })], { 17: open })).toEqual([])
    expect(pendingReviews([job({ status: "running", error: null })], { 17: open })).toEqual([])
    expect(pendingReviews([job({})], {})).toEqual([])
    expect(pendingReviews([job({})], { 17: { ...open, prepare: { job_id: 9, status: "running", error: null } } })).toEqual([])
    expect(pendingReviews([job({ ai_model_version_id: null })], { 17: open })).toEqual([])
  })

  it("끝난 때가 없으면 만든 때, 판 하나는 한 줄", () => {
    expect(pendingReviews([job({ finished_at: null }), job({ job_id: 5 })], { 17: open })).toHaveLength(1)
    expect(pendingReviews([job({ finished_at: null })], { 17: open })[0].at).toBe("2026-11-26T06:50:00Z")
  })
})

describe("거절 까닭 · 오류 글", () => {
  it("까닭은 앞뒤 공백을 뗀 뒤 1~500자여야 거절을 누를 수 있다", () => {
    expect(rejectReasonProblem("")).not.toBeNull()
    expect(rejectReasonProblem("   ")).not.toBeNull()
    expect(rejectReasonProblem(" 못 믿는다 ")).toBeNull()
    expect(rejectReasonProblem("가".repeat(500))).toBeNull()
    expect(rejectReasonProblem("가".repeat(501))).not.toBeNull()
  })

  const fail = (code: string, deMessage: string | null) => ({ status: 409, code, message: "지금 상태에서는 할 수 없습니다.", deMessage })

  it("409 prep.review_refused 는 reason 낱말을 쉬운 말로 + 코드 괄호", () => {
    expect(reviewFailText(fail("prep.review_refused", "이 판의 확인 필요 결정을 할 수 없다 (reason=bundle_changed)"))).toBe(
      "등록 뒤 모델 파일이 바뀌어 승인할 수 없습니다(거절은 할 수 있습니다) (prep.review_refused · bundle_changed)",
    )
    expect(reviewFailText(fail("prep.review_refused", "x (reason=already_decided)"))).toContain("이미 관리자가 승인하거나 거절한")
    expect(reviewFailText(fail("prep.review_refused", "x (reason=no_held_contract)"))).toContain("계약")
    expect(reviewFailText(fail("prep.review_refused", "x (reason=not_needs_review)"))).toContain("확인 필요 상태가 아닙니다")
    expect(reviewFailText(fail("prep.review_refused", "낱말 없음"))).toBe("지금은 승인 · 거절할 수 없습니다 (prep.review_refused)")
  })

  it("승인이 계약을 쓰다 막힌 409 도 코드 괄호와 함께", () => {
    expect(reviewFailText(fail("prep.spec_frozen", null))).toBe("이 판의 서빙 명세가 얼려 있어 승인할 수 없습니다 (prep.spec_frozen)")
    expect(reviewFailText({ status: 400, code: "request.invalid", message: "입력이 올바르지 않습니다.", deMessage: null })).toBe("입력이 올바르지 않습니다. (request.invalid)")
  })
})

describe("엔진 계약 문서(de-contract.ref 판)와 맞댄다", () => {
  const { text } = readDeContract()
  const doc = text.replace(/\r\n/g, "\n")

  it("새 경로 둘 · 응답 칸 · 오류 코드가 계약에 있다", () => {
    expect(doc).toContain("`POST /model-versions/{id}/review/approve`")
    expect(doc).toContain("`POST /model-versions/{id}/review/reject`")
    for (const field of ["review.decision", "review.by", "review.at", "review.reason"]) expect(doc).toContain(`\`${field}\``)
    expect(doc).toContain("`prep.review_refused`")
  })

  it("409 reason 낱말 넷이 계약과 우리 쉬운 말 표에서 같다", () => {
    const row = doc.split("\n").find((l) => l.startsWith("| `prep.review_refused` | `409`"))
    if (!row) throw new Error("계약 오류 표에 prep.review_refused 줄이 없다")
    const words = [...row.matchAll(/`([a-z_]+)`\(/g)].map((m) => m[1])
    expect(new Set(words)).toEqual(new Set(Object.keys(REFUSED_REASON_TEXT)))
  })
})
