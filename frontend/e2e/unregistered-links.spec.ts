import { expect as baseExpect, test, type Page, type Route } from "@playwright/test"

// 0166: 등록 행이 없는 판(엔진에만 있는 판)의 작업은 404 로 보내지 않는다.
//  - 종 · 관리 작업 큐: 등록 목록(GET /api/model-registrations)에 없는 판의 추론 · 올리기 검사 줄은 링크 대신 「등록되지 않은 모델의 작업」 한 줄. 있는 판은 지금 주소.
//  - 등록 목록을 못 읽으면(모름) 지금처럼 링크한다.
//  - 추론 작업대를 주소로 직접 열었는데 등록 행이 없으면 404 가 아니라 안내 + 「모델 찾아보기로」.
// 엔진 잡 · 등록 목록은 page.route 로 흉내 낸다(가짜 응답). 작업대 주소 시험의 등록 행 읽기는 서버가 가짜 엔진(e2e/fixtures/fake-engine.mjs)에서 한다.
const expect = baseExpect.configure({ timeout: 15_000 })
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })

const job = (o: Record<string, unknown>) => ({
  kind: "prep", status: "succeeded", processed: null, total: null, cancel_requested: false, error: null,
  created_at: new Date(Date.now() - 120_000).toISOString(), started_at: null, finished_at: new Date(Date.now() - 60_000).toISOString(),
  queue_position: null, user_id: 1, ai_model_version_id: 4, ...o,
})
// 판 4 는 등록 행이 없고(엔진에만 있음), 판 22 는 등록 행이 있다.
const JOBS = [
  job({ kind: "prep", job_id: 9, ai_model_version_id: 4 }),
  job({ kind: "inference", job_id: 12, ai_model_version_id: 4 }),
  job({ kind: "prep", job_id: 10, ai_model_version_id: 22 }),
  job({ kind: "inference", job_id: 13, ai_model_version_id: 22 }),
  job({ kind: "train", job_id: 5, ai_model_version_id: 4 }),
]

async function mockJobs(page: Page) {
  await page.route("**/api/admin/jobs*", (r) => json(r, 200, { items: JOBS, next_before: null }))
}
// 등록 목록(브라우저가 읽는 중계). 목록 읽기(GET)만 가로챈다 — 등록 쓰기(POST) · 판 하나 읽기 경로는 그대로 둔다.
async function mockRegistrations(page: Page, respond: (r: Route) => Promise<void>) {
  await page.route(
    (url) => url.pathname === "/api/model-registrations",
    (r) => (r.request().method() === "GET" ? respond(r) : r.fallback()),
  )
}

const bell = (page: Page) => page.getByRole("button", { name: "알림" })
async function openBell(page: Page) {
  const b = bell(page)
  await expect(async () => {
    if ((await b.getAttribute("aria-expanded")) !== "true") await b.click()
    await baseExpect(b).toHaveAttribute("aria-expanded", "true", { timeout: 1_500 })
  }).toPass({ timeout: 15_000 })
}

test("종: 등록 행 없는 판의 올리기 검사 · 추론 줄은 링크 없이 「등록되지 않은 모델의 작업」, 있는 판 · 학습은 링크 (가짜 응답)", async ({ page }) => {
  await mockJobs(page)
  await mockRegistrations(page, (r) => json(r, 200, { items: [{ ai_model_version_id: 22 }] }))
  await page.goto("/models")
  await openBell(page)

  for (const key of ["prep-9", "inference-12"]) {
    const row = page.locator(`[data-job-id="${key}"]`)
    await expect(row).toContainText("등록되지 않은 모델의 작업")
    await expect(row).not.toHaveAttribute("href", /.+/)
    await expect(row.getByTestId("job-unregistered")).toHaveCount(1)
  }
  await expect(page.locator('[data-job-id="prep-10"]')).toHaveAttribute("href", "/register/result/22")
  await expect(page.locator('[data-job-id="inference-13"]')).toHaveAttribute("href", "/models/reg-22/deploy?job=13")
  await expect(page.locator('[data-job-id="prep-10"]')).not.toContainText("등록되지 않은 모델의 작업")
  // 학습 잡 화면은 등록 행과 상관없다.
  await expect(page.locator('[data-job-id="train-5"]')).toHaveAttribute("href", "/training/runs/5")
  await page.screenshot({ path: "test-results/unregistered-links-종.png" })
})

test("종: 등록 목록을 읽지 못하면(모름) 지금처럼 링크한다 — 안내 줄은 없다 (가짜 응답)", async ({ page }) => {
  await mockJobs(page)
  await mockRegistrations(page, (r) => json(r, 503, { error: { code: "registration.service_unreachable", message: "x", retryable: true } }))
  await page.goto("/models")
  await openBell(page)
  await expect(page.locator('[data-job-id="prep-9"]')).toHaveAttribute("href", "/register/result/4")
  await expect(page.locator('[data-job-id="inference-12"]')).toHaveAttribute("href", "/models/reg-4/deploy?job=12")
  await expect(page.getByTestId("job-unregistered")).toHaveCount(0)
})

test("관리 작업 큐: 등록 행 없는 판의 추론 · 올리기 검사 줄에 「등록되지 않은 모델의 작업」 한 줄, 있는 판 · 학습 줄에는 없다 (가짜 응답)", async ({ page }) => {
  await mockJobs(page)
  await mockRegistrations(page, (r) => json(r, 200, { items: [{ ai_model_version_id: 22 }] }))
  await page.goto("/admin")
  const q = page.getByTestId("job-queue")
  await expect(q.getByTestId("job-row-prep-9")).toContainText("등록되지 않은 모델의 작업")
  await expect(q.getByTestId("job-row-inference-12")).toContainText("등록되지 않은 모델의 작업")
  await expect(q.getByTestId("job-row-prep-10")).not.toContainText("등록되지 않은 모델의 작업")
  await expect(q.getByTestId("job-row-inference-13")).not.toContainText("등록되지 않은 모델의 작업")
  await expect(q.getByTestId("job-row-train-5")).not.toContainText("등록되지 않은 모델의 작업")
})

test("작업대를 주소로 직접 열었는데 등록 행이 없으면 404 가 아니라 안내와 돌아갈 길이 나온다", async ({ page }) => {
  const res = await page.goto("/models/reg-18/deploy")
  expect(res?.status()).toBe(200)
  const note = page.getByTestId("unregistered-model")
  await expect(note).toContainText("등록되지 않은 모델입니다")
  await expect(note).toContainText("엔진에만 있는 버전이라 이 화면에서 쓸 수 없습니다")
  const back = page.getByTestId("unregistered-model-back")
  await expect(back).toHaveText("모델 찾아보기로")
  await expect(back).toHaveAttribute("href", "/models")
  await page.screenshot({ path: "test-results/unregistered-links-작업대.png" })
  await back.click()
  await expect(page).toHaveURL(/\/models$/)
})

test("견본 id 가 아닌 모르는 주소는 그대로 404 다", async ({ page }) => {
  const res = await page.goto("/models/no-such-model/deploy")
  expect(res?.status()).toBe(404)
  await expect(page.getByTestId("unregistered-model")).toHaveCount(0)
})
