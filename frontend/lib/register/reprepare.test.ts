// 「다시 준비」 를 보일지의 판정과 글. 순수 함수만 본다.
import { expect, test } from "vitest"

import type { ModelVersionStatus } from "@/lib/de/client"
import { canReprepare, isScanRejection, prepareFailureText, prepareStartFailText, REPREPARE_LABEL, reprepareActivity } from "./reprepare"

const view = (prepare: ModelVersionStatus["prepare"], over: Partial<ModelVersionStatus> = {}): ModelVersionStatus => ({
  ai_model_version_id: 7,
  prepare,
  serving: { state: "off", desired_state: "off", changed_at: null },
  ...over,
})
const failed = (code?: string, message?: string, extra: object = {}) =>
  view({ job_id: 11, status: "failed", error: code ? { code, message } : null, ...extra })

test("단추 이름은 「다시 준비」 다", () => {
  expect(REPREPARE_LABEL).toBe("다시 준비")
})

test("실패한 올리기 검사(시험 띄우기 실패 · 환경 탓 시간 초과 · 코드 모름)는 단추가 난다", () => {
  expect(canReprepare(failed("prep.trial_failed", "시험 띄우기가 실패했다"))).toBe(true)
  expect(canReprepare(failed("prep.agent_lost"))).toBe(true)
  expect(canReprepare(failed("prep.build_failed"))).toBe(true)
  expect(canReprepare(failed())).toBe(true)
})

test("확인 필요(prep.needs_review)는 단추가 없다 — 관리자 승인 · 거절 길이 따로 있다", () => {
  expect(canReprepare(failed("prep.needs_review", "사람이 본다"))).toBe(false)
})

test("관리자가 정한 확인 필요(review 가 있음)는 거절된 판이어도 단추가 없다", () => {
  const rejected = failed("prep.needs_review", "…", {})
  rejected.review = { decision: "rejected", by: 1, at: null, reason: "악성" }
  expect(canReprepare(rejected)).toBe(false)
  const odd = failed("prep.trial_failed")
  odd.review = { decision: "approved", by: 1, at: null, reason: null }
  expect(canReprepare(odd)).toBe(false)
})

test("검사가 거절한 실패(악성 · 끝까지 검사할 수 없음)는 단추가 없다", () => {
  expect(canReprepare(failed("prep.scan_malicious"))).toBe(false)
  expect(canReprepare(failed("prep.scan_unreadable"))).toBe(false)
  expect(canReprepare(failed("prep.trial_failed", undefined, { scan_verdict: "malicious" }))).toBe(false)
  expect(isScanRejection("prep.scan_malicious")).toBe(true)
  expect(isScanRejection("prep.scan_unreadable")).toBe(true)
  expect(isScanRejection("prep.trial_failed")).toBe(false)
  expect(isScanRejection(null)).toBe(false)
})

test("끝나지 않았거나 성공했거나 잡이 없으면 단추가 없다", () => {
  for (const status of ["queued", "running", "succeeded"]) expect(canReprepare(view({ job_id: 1, status, error: null }))).toBe(false)
  expect(canReprepare(view(null))).toBe(false)
  expect(canReprepare(null)).toBe(false)
  expect(canReprepare(undefined)).toBe(false)
})

test("까닭 글은 아는 코드면 쉬운 말 + 코드, 모르는 코드는 엔진 코드 · 글 그대로, 없으면 한 줄만 남는다", () => {
  expect(prepareFailureText(failed("prep.trial_failed", "시험 띄우기가 실패했다"))).toBe("업로드 검사가 실패했습니다 — 시험으로 띄워 보지 못했습니다")
  expect(prepareFailureText(failed("prep.agent_lost"))).toBe("업로드 검사가 실패했습니다 — 검사를 맡은 실행기가 답하지 않았습니다")
  expect(prepareFailureText(failed("prep.something_new", "새 글"))).toBe("업로드 검사가 실패했습니다. 새 글") // 모르는 코드는 엔진 글만(코드는 안 보인다)
  expect(prepareFailureText(failed())).toBe("업로드 검사가 실패했습니다.")
  expect(prepareFailureText(null)).toBe("업로드 검사가 실패했습니다.")
})

test("활동 줄은 등록 때의 올리기 검사 줄(엔진 잡 목록)과 같은 열쇠 · 제목 · 링크다", () => {
  expect(reprepareActivity(7, 12)).toEqual({
    id: "prep-12",
    type: "prep",
    status: "running",
    title: "업로드 검사 · 버전 7 · 작업 12",
    href: "/register/result/7",
  })
})

test("다시 준비를 시작 못 할 때: 엔진이 잠깐 못 받으면 다음 할 일, 그 밖은 서버 글 — 내부 코드는 안 보인다", () => {
  for (const code of ["engine.db_unavailable", "registration.de_unreachable", "relay.de_unreachable"]) {
    const text = prepareStartFailText({ code, message: "DB 에 닿지 않는다" }, "「다시 준비만」 을")
    expect(text).toBe("엔진이 지금 요청을 받지 못합니다(다시 띄우는 중일 수 있습니다). 잠시 뒤 「다시 준비만」 을 눌러 주세요.")
  }
  expect(prepareStartFailText({ code: "registration.not_found", message: "없는 판입니다." }, "「다시 준비만」 을")).toBe("없는 판입니다.")
})
