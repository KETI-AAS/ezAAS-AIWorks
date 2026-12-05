import { expect as baseExpect, test, type Page, type Route } from "@playwright/test"

// 0164: 관리 화면 작업 큐의 「확인 필요」 자리 — 승인 · 거절 · 409 글, 등록한 사람에게 보이는 글(결과 · 종).
// 엔진 쪽은 모두 page.route 로 흉내 낸다(가짜 응답). 관리 화면의 모델 이름은 서버가 가짜 엔진(e2e/fixtures/fake-engine.mjs)의 등록 목록에서 읽는다.
// 엔진 계약의 핵심: 승인 · 거절 뒤에도 잡은 failed · prep.needs_review 로 남고 모델 판 GET 의 review 가 결정을 말한다(거절은 readiness null).
const expect = baseExpect.configure({ timeout: 20_000 })
const SHOTS = process.env.E2E_SHOT_DIR?.trim() || "test-results"

const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })

const MESSAGE = "모든 관문을 지났으나 검사가 의심으로 남아 사람이 본다 — 의심: executable_name reference/run.sh"
const JOB = {
  job_id: 9, kind: "prep", status: "failed", processed: null, total: null, cancel_requested: false,
  error: { code: "prep.needs_review", message: MESSAGE },
  created_at: new Date(Date.now() - 120_000).toISOString(), started_at: null, finished_at: new Date(Date.now() - 60_000).toISOString(),
  queue_position: null, user_id: 1, ai_model_version_id: 22,
}

type Review = { decision: "approved" | "rejected"; by: number; at: string; reason: string | null } | null
type Engine = { review: Review; readiness: unknown; approve: "ok" | "bundle_changed"; rejectBody: unknown }

const version = (e: Engine) => ({
  ai_model_version_id: 22,
  // 승인 · 거절 뒤에도 prepare 는 failed · prep.needs_review 그대로다
  prepare: { job_id: 9, status: "failed", error: { code: "prep.needs_review", message: MESSAGE }, provenance: "real", scan_verdict: "suspicious" },
  readiness: e.readiness,
  serving: { state: "off", desired_state: "off", changed_at: null },
  review: e.review,
})

async function fakeEngine(page: Page, init: Partial<Engine> = {}): Promise<Engine> {
  const e: Engine = { review: null, readiness: { state: "degraded", missing: [], conflicts: {} }, approve: "ok", rejectBody: null, ...init }
  await page.route("**/api/admin/jobs*", (r) => json(r, 200, { items: [JOB], next_before: null }))
  await page.route("**/api/de/model-versions/22", (r) => json(r, 200, version(e)))
  await page.route("**/api/de/model-versions/22/review/approve", (r) => {
    if (e.approve === "bundle_changed") {
      return json(r, 409, { error: { code: "prep.review_refused", message: "이 판의 확인 필요 결정을 할 수 없다 (reason=bundle_changed)", retryable: false } })
    }
    e.review = { decision: "approved", by: 42, at: new Date().toISOString(), reason: null }
    e.readiness = { state: "ready", missing: null, conflicts: null }
    return json(r, 200, { ai_model_version_id: 22, review: e.review })
  })
  await page.route("**/api/de/model-versions/22/review/reject", (r) => {
    e.rejectBody = r.request().postDataJSON()
    e.review = { decision: "rejected", by: 42, at: new Date().toISOString(), reason: (e.rejectBody as { reason: string }).reason }
    e.readiness = null
    return json(r, 200, { ai_model_version_id: 22, review: e.review })
  })
  await page.route("**/api/de/prep-jobs/9", (r) => json(r, 200, { job_id: 9, kind: "prep", status: "failed", error: JOB.error }))
  await page.route("**/api/de/prep-jobs/9/events", (r) => r.abort())
  await page.route("**/api/model-registrations/22/train-contract", (r) => json(r, 200, { ai_model_version_id: 22, status: "skipped", notice: null }))
  return e
}

const row = (page: Page) => page.getByTestId("review-row-prep-9")
// 검토 대기 칸은 AAS 표의 「확인 필요」 탭 안에 있다
const openAttention = (page: Page) => page.getByRole("tab", { name: /^확인 필요/ }).click()

test("관리 큐: 확인 필요 줄(모델 · 버전 · 등록한 사람 · 때 · 의심 항목) → 승인 → 줄이 사라지고 종에 「관리자가 승인했습니다」 (가짜 응답)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await fakeEngine(page)
  await page.goto("/admin")
  await openAttention(page)
  await expect(row(page)).toBeVisible()
  await expect(row(page).getByTestId("review-model")).toHaveText("e2e 등록 모델")
  await expect(row(page)).toContainText("22")
  await expect(row(page)).toContainText("사용자 1")
  await expect(row(page).getByTestId("review-suspect")).toHaveText("executable_name reference/run.sh")
  await expect(page.getByTestId("review-panel")).toContainText("검토 대기 (1)")
  await page.getByTestId("review-panel").scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${SHOTS}/0164-관리-큐-확인-필요.png`, fullPage: true })

  await row(page).getByRole("button", { name: "승인" }).click()
  await expect(row(page)).toHaveCount(0)
  await expect(page.getByTestId("review-empty")).toBeVisible()
  // 작업 표의 같은 줄도 「확인 필요」 가 아니라 「승인됨」
  await expect(page.getByTestId("job-row-prep-9")).toContainText("승인됨")
  await expect(page.getByTestId("job-row-prep-9")).toHaveAttribute("data-status", "approved")

  // 종: 다음 읽기에서 「관리자가 승인했습니다 — 추론 가능」(끝 알림 토스트도 한 번)
  await page.getByRole("button", { name: "알림" }).click()
  await expect(page.locator('[data-job-id="prep-9"]')).toContainText("관리자가 승인했습니다 — 추론 가능", { timeout: 30_000 })
})

test("관리 큐: 거절은 까닭 없이 못 누르고, 까닭을 넣으면 거절되어 결과 화면에 「관리자가 거절했습니다 — 까닭」(빨강) (가짜 응답)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  const engine = await fakeEngine(page)
  await page.goto("/admin")
  await openAttention(page)
  await row(page).getByRole("button", { name: "거절" }).click()
  const dialog = page.getByTestId("reject-dialog")
  await expect(dialog).toBeVisible()
  await expect(dialog.getByTestId("reject-warning")).toHaveText("거절은 되돌릴 수 없습니다.")
  await expect(dialog.getByTestId("reject-submit")).toBeDisabled()
  await dialog.getByTestId("reject-reason").fill("   ")
  await expect(dialog.getByTestId("reject-submit")).toBeDisabled()
  await dialog.getByTestId("reject-reason").fill("의심 파일을 못 믿는다")
  await expect(dialog.getByTestId("reject-submit")).toBeEnabled()
  await page.screenshot({ path: `${SHOTS}/0164-거절-대화.png` })
  await dialog.getByTestId("reject-submit").click()
  await expect(row(page)).toHaveCount(0)
  expect(engine.rejectBody).toEqual({ reason: "의심 파일을 못 믿는다" })
  await expect(page.getByTestId("job-row-prep-9")).toContainText("거절됨")

  // 등록한 사람이 보는 결과: 잡은 failed 그대로 · readiness null 인데 글은 거절됨, 추론 단추는 켜지지 않는다
  await page.goto("/register/result/22")
  const text = page.getByTestId("prep-job-text")
  await expect(text).toHaveText("관리자가 거절했습니다 — 의심 파일을 못 믿는다")
  await expect(text).toHaveAttribute("data-tone", "err")
  await expect(page.getByTestId("result-infer-link")).toHaveAttribute("data-ready", "false")
  await expect(page.getByTestId("validation-line-model-job")).toContainText("거절됨")
})

test("관리 큐: 승인이 409(bundle_changed)면 쉬운 말 + 코드 괄호를 보이고 줄은 남는다 (가짜 응답)", async ({ page }) => {
  await fakeEngine(page, { approve: "bundle_changed" })
  await page.goto("/admin")
  await openAttention(page)
  await row(page).getByRole("button", { name: "승인" }).click()
  const err = row(page).getByTestId("review-error")
  await expect(err).toContainText("등록 뒤 모델 파일이 바뀌어 승인할 수 없습니다")
  await expect(err).toContainText("(prep.review_refused · bundle_changed)")
  await expect(row(page)).toBeVisible()
})

test("등록 결과: 결정 전 「확인 필요 — 관리자 승인이 필요한 파일이 있습니다 (reference/run.sh)」 · 추론 단추 꺼짐, 모델 상세 목록 줄도 같은 글 (가짜 응답)", async ({ page }) => {
  await fakeEngine(page)
  await page.goto("/register/result/22")
  const text = page.getByTestId("prep-job-text")
  await expect(text).toHaveText("확인 필요 — 관리자 승인이 필요한 파일이 있습니다 (reference/run.sh)")
  await expect(text).toHaveAttribute("data-tone", "warn")
  await expect(page.getByTestId("result-infer-link")).toHaveAttribute("data-ready", "false")
  await page.goto("/models")
  await expect(page.getByTestId("engine-verdict").filter({ hasText: "확인 필요 — 관리자 승인이 필요한 파일이 있습니다 (reference/run.sh)" })).toHaveCount(1)
})

test("등록 결과: 승인 + ready 는 「관리자가 승인했습니다 — 추론 가능」 · 추론 단추 켜짐(어두운 모드), 승인 + degraded 는 「승인됨 — 빠진 정보가 있어 아직 추론 못 함」 (가짜 응답)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 })
  await page.addInitScript(() => window.localStorage.setItem("theme", "dark")) // 어두운 모드로 캡처
  const approved: Review = { decision: "approved", by: 42, at: "2026-11-26T07:00:00Z", reason: null }
  const e = await fakeEngine(page, { review: approved, readiness: { state: "ready", missing: null, conflicts: null } })
  await page.goto("/register/result/22")
  const text = page.getByTestId("prep-job-text")
  await expect(text).toHaveText("관리자가 승인했습니다 — 추론 가능")
  await expect(text).toHaveAttribute("data-tone", "ok")
  await expect(page.getByTestId("result-infer-link")).toHaveAttribute("data-ready", "true")
  await page.screenshot({ path: `${SHOTS}/0164-결과-승인됨-어두운.png`, fullPage: true })

  e.readiness = { state: "degraded", missing: [{ what: "framework_version", fill: "engine" }], conflicts: {} }
  await page.reload()
  await expect(page.getByTestId("prep-job-text")).toHaveText("승인됨 — 빠진 정보가 있어 아직 추론 못 함")
  await expect(page.getByTestId("result-infer-link")).toHaveAttribute("data-ready", "false")
})
