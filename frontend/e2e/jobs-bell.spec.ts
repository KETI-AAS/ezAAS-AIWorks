import { expect as baseExpect, test, type Page } from "@playwright/test"

// 기다림 한도만 넓힌다(기본 5초 → 15초). 엔진 · 학습을 띄운 무거운 화면에서는 종 안의 첫 그림이 5초를 가끔 넘겼다 —
// 코드가 느린 것이 아니라 화면 첫 그림이 늦은 것이라 단언은 그대로 두고 기다림 한도만 맞춘다.
const expect = baseExpect.configure({ timeout: 15_000 })

// 개발 서버(또는 next start)만 필요하다. 엔진 잡 목록(/api/admin/jobs)은 모두 page.route 로 흉내 낸다(가짜 응답).
const job = (o: Record<string, unknown>) => ({
  kind: "inference", status: "running", processed: 0, total: 0, cancel_requested: false, error: null,
  created_at: new Date().toISOString(), started_at: null, finished_at: null, queue_position: null,
  user_id: 1, ai_model_version_id: 3, ...o,
})

async function mockJobs(page: Page, body: unknown, status = 200) {
  await page.route("**/api/admin/jobs*", (r) =>
    r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }),
  )
}

const bell = (page: Page) => page.getByRole("button", { name: "알림" })

// 종을 열고 정말 열렸는지(aria-expanded) 본다. 무거운 화면은 수화 전에 누른 것이 사라져 메뉴가 안 열릴 때가 있다(리뷰 11-26 · 기다림 길이 탓 아님) —
// 안 열렸으면 다시 누른다. 단언 뜻은 그대로다(종이 열린 뒤 줄을 본다).
async function openBell(page: Page) {
  const b = bell(page)
  await expect(async () => {
    if ((await b.getAttribute("aria-expanded")) !== "true") await b.click()
    await baseExpect(b).toHaveAttribute("aria-expanded", "true", { timeout: 1_500 })
  }).toPass({ timeout: 15_000 })
}

test("종이 엔진 잡 셋(올리기 검사 · 학습 · 추론)을 함께 보이고 잡마다 진짜 화면 링크가 있다 (가짜 응답)", async ({ page }) => {
  await mockJobs(page, {
    items: [
      job({ kind: "inference", job_id: 12, status: "running", processed: 3, total: 10, ai_model_version_id: 3 }),
      job({ kind: "train", job_id: 5, status: "queued", queue_position: 2, ai_model_version_id: 3 }),
      job({ kind: "prep", job_id: 9, status: "running", ai_model_version_id: 4 }),
    ],
    next_before: null,
  })
  // 링크는 등록 행이 있는 판에만 달린다(0166) — 판 3 · 4 는 등록 서비스에 있는 판으로 흉내 낸다. 단언은 그대로다.
  await page.route(
    (url) => url.pathname === "/api/model-registrations",
    (r) => (r.request().method() === "GET" ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [{ ai_model_version_id: 3 }, { ai_model_version_id: 4 }] }) }) : r.fallback()),
  )
  await page.goto("/models")
  await openBell(page)
  const inference = page.locator('[data-job-id="inference-12"]')
  const train = page.locator('[data-job-id="train-5"]')
  const prep = page.locator('[data-job-id="prep-9"]')
  await expect(inference).toContainText("큰 추론 진행 중")
  await expect(inference).toContainText("3 / 10")
  await expect(train).toContainText("AI Training 진행 중")
  await expect(train).toContainText("대기 약 2번째")
  await expect(prep).toContainText("올리기 검사 진행 중")
  await expect(inference).toHaveAttribute("href", "/models/reg-3/deploy?job=12")
  await expect(train).toHaveAttribute("href", "/training/runs/5")
  await expect(prep).toHaveAttribute("href", "/register/result/4")
  await expect(page.getByTestId("engine-jobs-error")).toHaveCount(0)
  await page.screenshot({ path: "test-results/jobs-bell-셋.png" })
})

test("종의 학습 잡 링크를 누르면 학습 잡 화면으로 간다 (가짜 응답)", async ({ page }) => {
  await mockJobs(page, { items: [job({ kind: "train", job_id: 5, status: "running", processed: 1, total: 4 })], next_before: null })
  await page.route("**/api/de/train-runs/5*", (r) => r.fulfill({ status: 404, contentType: "application/json", body: "{}" }))
  await page.goto("/models")
  await openBell(page)
  await page.locator('[data-job-id="train-5"]').click()
  await expect(page).toHaveURL(/\/training\/runs\/5$/)
  await expect(page.getByRole("heading", { name: "학습 작업 5" })).toBeVisible()
})

test("지켜보던 잡이 끝나면 종 항목이 완료로 바뀌고 알림 수가 하나 오른다 (가짜 응답)", async ({ page }) => {
  let phase: "running" | "done" = "running"
  await page.route("**/api/admin/jobs*", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          phase === "running"
            ? job({ kind: "train", job_id: 5, status: "running", processed: 1, total: 4 })
            : job({ kind: "train", job_id: 5, status: "succeeded", processed: 4, total: 4, finished_at: new Date().toISOString() }),
        ],
        next_before: null,
      }),
    }),
  )
  await page.goto("/models")
  await openBell(page)
  await expect(page.locator('[data-job-id="train-5"]')).toContainText("진행 중")
  await page.keyboard.press("Escape")
  phase = "done"
  await expect(bell(page)).toContainText("1", { timeout: 15_000 })
  await openBell(page)
  await expect(page.locator('[data-job-id="train-5"]')).toContainText("AI Training 완료")
})

test("오래전에 끝난 잡은 처음부터는 종에 올리지 않는다 (가짜 응답)", async ({ page }) => {
  await mockJobs(page, {
    items: [
      job({ kind: "train", job_id: 1, status: "succeeded", finished_at: "2026-01-01T00:00:00Z", created_at: "2026-01-01T00:00:00Z" }),
      job({ kind: "train", job_id: 2, status: "running", processed: 0, total: 4 }),
    ],
    next_before: null,
  })
  await page.goto("/models")
  await openBell(page)
  await expect(page.locator('[data-job-id="train-2"]')).toBeVisible()
  await expect(page.locator('[data-job-id="train-1"]')).toHaveCount(0)
})

test("엔진 잡 목록을 읽지 못하면 종에 한 줄로 알린다 (가짜 응답)", async ({ page }) => {
  await mockJobs(page, { error: { code: "relay.de_unreachable", message: "DE 에 닿지 못했다", retryable: true } }, 503)
  await page.goto("/models")
  await openBell(page)
  await expect(page.getByTestId("engine-jobs-error")).toContainText("엔진 잡 목록을 읽지 못했습니다")
})

test("목록 경로가 아직 없으면(404) 오류 줄 없이 조용히 쉰다 (가짜 응답)", async ({ page }) => {
  await mockJobs(page, { error: { code: "not_found", message: "없음" } }, 404)
  await page.goto("/models")
  await openBell(page)
  await expect(page.getByText("진행 중인 작업이 없습니다")).toBeVisible()
  await expect(page.getByTestId("engine-jobs-error")).toHaveCount(0)
})
