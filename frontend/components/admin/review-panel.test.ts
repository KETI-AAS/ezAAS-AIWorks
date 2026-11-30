import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test, vi } from "vitest"

import { ReviewPanel, type ReviewDecide } from "@/components/admin/review-panel"
import type { PendingReview } from "@/lib/review/review-text"

// 가짜로 본 것: 서버 렌더 한 번의 모양(노랑 띠 · 접힘). 눌러 열고 승인하는 동작은 e2e/admin-review.spec.ts 가 본다.
const decide: ReviewDecide = { approve: vi.fn(), reject: vi.fn(), refresh: vi.fn() }
const pendingRow = { key: "prep-9", versionId: 22, userId: 1, at: "2026-11-30T01:00:00Z", suspect: "executable_name reference/run.sh" } as unknown as PendingReview

const render = (pending: PendingReview[], loaded: boolean) =>
  renderToStaticMarkup(createElement(ReviewPanel, { pending, loaded, names: { 22: "등록 모델" }, decide }))

test("승인 기다리는 판이 1 이상이면 노랑 띠(기존 경고 색)로 줄이 펼쳐져 보인다", () => {
  const html = render([pendingRow], true)
  expect(html).toContain('data-mode="alert"')
  expect(html).toContain("확인 필요 (1)")
  expect(html).toContain("var(--reg-warn-bg)")
  expect(html).toContain('data-testid="review-row-prep-9"')
  expect(html).not.toContain("<details")
})

test("0 이면 한 줄로 접힌다(열 수 있는 details · open 없음) · 줄은 없다", () => {
  const html = render([], true)
  expect(html).toContain("<details")
  expect(html).not.toMatch(/<details[^>]* open/)
  expect(html).toContain('data-mode="quiet"')
  expect(html).toContain("확인 필요 (0)")
  expect(html).toContain('data-testid="review-empty"')
  expect(html).not.toContain("var(--reg-warn-bg)")
})

test("아직 읽지 못했으면 접힌 채 읽는 중", () => {
  const html = render([], false)
  expect(html).toContain('data-mode="loading"')
  expect(html).toContain("읽는 중입니다")
  expect(html).not.toContain('data-testid="review-empty"')
})
