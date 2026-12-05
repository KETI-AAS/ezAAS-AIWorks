import { expect as baseExpect, test, type Page, type Route } from "@playwright/test"

// 0164 잔수정: 확인 필요로 이미 알던 탭에서 결정이 나면 끝 알림(토스트)이 한 번 뜬다.
//  (a) 다른 쪽에서 승인됐을 때: 다음 엔진 읽기에서 뜬다(읽기는 탭이 다시 보일 때 바로 한 번 읽으므로 visibilitychange 로 간격을 줄인다).
//  (b) 같은 탭 관리 큐에서 승인 · 거절했을 때: 다음 읽기를 기다리지 않고 곧바로 뜬다(10초 간격을 기다리지 않는 짧은 한도로 본다).
// 엔진은 모두 page.route 로 흉내 낸다(가짜 응답). 모델 이름은 서버가 가짜 엔진(e2e/fixtures/fake-engine.mjs)에서 읽는다.
const expect = baseExpect.configure({ timeout: 15_000 })
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })

const MESSAGE = "모든 관문을 지났으나 검사가 의심으로 남아 사람이 본다 — 의심: executable_name reference/run.sh"
const JOB = {
  job_id: 9, kind: "prep", status: "failed", processed: null, total: null, cancel_requested: false,
  error: { code: "prep.needs_review", message: MESSAGE },
  created_at: new Date(Date.now() - 120_000).toISOString(), started_at: null, finished_at: new Date(Date.now() - 60_000).toISOString(),
  queue_position: null, user_id: 1, ai_model_version_id: 22,
}

type Review = { decision: "approved" | "rejected"; by: number; at: string; reason: string | null } | null
type Engine = { review: Review; readiness: unknown }

async function fakeEngine(page: Page): Promise<Engine> {
  const e: Engine = { review: null, readiness: { state: "degraded", missing: [], conflicts: {} } }
  const version = () => ({
    ai_model_version_id: 22,
    prepare: { job_id: 9, status: "failed", error: { code: "prep.needs_review", message: MESSAGE }, provenance: "real", scan_verdict: "suspicious" },
    readiness: e.readiness,
    serving: { state: "off", desired_state: "off", changed_at: null },
    review: e.review,
  })
  await page.route("**/api/admin/jobs*", (r) => json(r, 200, { items: [JOB], next_before: null }))
  await page.route("**/api/de/model-versions/22", (r) => json(r, 200, version()))
  await page.route("**/api/de/model-versions/22/review/approve", (r) => {
    e.review = { decision: "approved", by: 42, at: new Date().toISOString(), reason: null }
    e.readiness = { state: "ready", missing: null, conflicts: null }
    return json(r, 200, { ai_model_version_id: 22, review: e.review })
  })
  await page.route("**/api/de/model-versions/22/review/reject", (r) => {
    const reason = (r.request().postDataJSON() as { reason: string }).reason
    e.review = { decision: "rejected", by: 42, at: new Date().toISOString(), reason }
    e.readiness = null
    return json(r, 200, { ai_model_version_id: 22, review: e.review })
  })
  return e
}

const toasts = (page: Page) => page.locator("[data-sonner-toast]")
// 간격(10초)을 기다리지 않고 지금 한 번 읽게 한다: 탭이 다시 보일 때의 읽기와 같은 길이다.
const readNow = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")))

async function bellKnowsPending(page: Page) {
  await page.getByRole("button", { name: "알림" }).click()
  await expect(page.locator('[data-job-id="prep-9"]')).toContainText("확인 필요 — 관리자 승인이 필요한 파일이 있습니다 (reference/run.sh)")
  await page.keyboard.press("Escape")
}

test("(a) 다른 쪽에서 승인되면 다음 읽기에서 토스트 「관리자가 승인했습니다 — 추론 가능」 이 한 번 뜬다 (가짜 응답)", async ({ page }) => {
  const e = await fakeEngine(page)
  await page.goto("/models")
  await bellKnowsPending(page)
  await expect(toasts(page)).toHaveCount(0)

  e.review = { decision: "approved", by: 42, at: new Date().toISOString(), reason: null }
  e.readiness = { state: "ready", missing: null, conflicts: null }
  await readNow(page)
  await expect(toasts(page).filter({ hasText: "관리자가 승인했습니다 — 추론 가능" })).toHaveCount(1)
  // 같은 상태를 다시 읽어도 또 뜨지 않는다
  await readNow(page)
  await readNow(page)
  await page.waitForTimeout(1500)
  await expect(toasts(page).filter({ hasText: "관리자가 승인했습니다" })).toHaveCount(1)
})

test("(b) 같은 탭 관리 큐에서 승인하면 다음 읽기를 기다리지 않고 곧바로 토스트 · 종 줄이 바뀌고, 다음 읽기가 와도 다시 뜨지 않는다 (가짜 응답)", async ({ page }) => {
  await fakeEngine(page)
  await page.goto("/admin")
  await bellKnowsPending(page)
  await page.getByRole("tab", { name: /^확인 필요/ }).click()
  await page.getByTestId("review-row-prep-9").getByRole("button", { name: "승인" }).click()
  await expect(page.getByTestId("review-row-prep-9")).toHaveCount(0)
  // 읽기 간격(10초)보다 훨씬 짧은 한도 안에 떠야 한다
  await expect(toasts(page).filter({ hasText: "관리자가 승인했습니다 — 추론 가능" })).toHaveCount(1, { timeout: 3_000 })
  await page.getByRole("button", { name: "알림" }).click()
  await expect(page.locator('[data-job-id="prep-9"]')).toContainText("관리자가 승인했습니다 — 추론 가능", { timeout: 3_000 })
  await page.keyboard.press("Escape")

  await readNow(page)
  await readNow(page)
  await page.waitForTimeout(1500)
  await expect(toasts(page).filter({ hasText: "관리자가 승인했습니다" })).toHaveCount(1)
})

test("(b) 같은 탭 관리 큐에서 거절해도 곧바로 「관리자가 거절했습니다 — 까닭」 토스트가 한 번 뜬다 (가짜 응답)", async ({ page }) => {
  await fakeEngine(page)
  await page.goto("/admin")
  await bellKnowsPending(page)
  await page.getByRole("tab", { name: /^확인 필요/ }).click()
  await page.getByTestId("review-row-prep-9").getByRole("button", { name: "거절" }).click()
  await page.getByTestId("reject-reason").fill("의심 파일을 못 믿는다")
  await page.getByTestId("reject-submit").click()
  await expect(toasts(page).filter({ hasText: "관리자가 거절했습니다 — 의심 파일을 못 믿는다" })).toHaveCount(1, { timeout: 3_000 })
  await readNow(page)
  await page.waitForTimeout(1500)
  await expect(toasts(page).filter({ hasText: "관리자가 거절했습니다" })).toHaveCount(1)
})
