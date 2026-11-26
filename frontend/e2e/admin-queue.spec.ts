import { expect, test, type Page } from "@playwright/test"

// 개발 서버(3000)만 필요하다. DE 의 답은 모두 page.route 로 흉내 낸다.
const job = (o: Record<string, unknown>) => ({
  kind: "inference", status: "queued", processed: 0, total: 0, cancel_requested: false, error: null,
  created_at: "2026-11-05T01:00:00Z", started_at: null, finished_at: null, queue_position: null,
  user_id: 1, ai_model_version_id: 3, ...o,
})

async function mockJobs(page: Page, body: unknown, status = 200) {
  await page.route("**/api/admin/jobs*", (r) =>
    r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }),
  )
}

test("대기 순번과 실패 줄이 보인다 (가짜 응답)", async ({ page }) => {
  await mockJobs(page, {
    items: [
      job({ job_id: 11, status: "queued", queue_position: 2 }),
      job({ job_id: 12, kind: "train", status: "running", processed: 3, total: 10 }),
      job({ job_id: 13, kind: "prep", status: "failed", error: { code: "prep.boom", message: "올리기 실패" } }),
    ],
    next_before: null,
  })
  await page.goto("/admin")
  const q = page.getByTestId("job-queue")
  await expect(q.getByRole("heading", { name: "작업 큐" })).toBeVisible()
  await expect(q.getByTestId("job-row-inference-11")).toContainText("대기 약 2번째")
  await expect(q.getByTestId("job-row-train-12")).toContainText("3 / 10")
  await expect(q.getByTestId("job-row-prep-13")).toContainText("prep.boom")
  await expect(q.getByTestId("job-row-prep-13")).toContainText("모델 등록 검사")
  await expect(q.getByTestId("job-row-prep-13")).toHaveAttribute("data-status", "failed")
  await expect(q.getByTestId("job-row-prep-13").getByRole("button", { name: "취소" })).toHaveCount(0)
})

test("번호가 같아도 종류가 다르면 다른 줄이다: 더 보기와 취소가 섞이지 않는다 (가짜 응답)", async ({ page }) => {
  await page.route("**/api/admin/jobs*", (r) => {
    const before = new URL(r.request().url()).searchParams.get("before")
    const body = before
      ? { items: [job({ job_id: 7, kind: "inference", status: "running" })], next_before: null }
      : { items: [job({ job_id: 7, kind: "train", status: "running" })], next_before: "next" }
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) })
  })
  let hit = ""
  await page.route("**/api/de/train-runs/7/cancel", (r) => {
    hit = r.request().method()
    return r.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ job_id: 7, status: "running" }) })
  })
  await page.goto("/admin")
  // 같은 화면의 AAS 표에도 「더 보기」 메뉴가 있어 작업 큐 안으로 좁힌다.
  await page.getByTestId("job-queue").getByRole("button", { name: "더 보기" }).click()
  const train = page.getByTestId("job-row-train-7")
  const inference = page.getByTestId("job-row-inference-7")
  await expect(train).toBeVisible()
  await expect(inference).toBeVisible()
  await train.getByRole("button", { name: "취소" }).click()
  await expect(train).toContainText("취소 요청을 보냈습니다")
  expect(hit).toBe("POST")
  await expect(inference).not.toContainText("취소 요청을 보냈습니다")
  await expect(inference.getByRole("button", { name: "취소" })).toBeVisible()
})

test("DE 가 경로를 안 주면 한 줄로 알린다 (가짜 응답)", async ({ page }) => {
  await mockJobs(page, { error: { code: "http.404", message: "Not Found" } }, 404)
  await page.goto("/admin")
  await expect(page.getByTestId("job-queue-missing")).toHaveText("AI 엔진이 아직 작업 목록 경로를 주지 않습니다.")
})
