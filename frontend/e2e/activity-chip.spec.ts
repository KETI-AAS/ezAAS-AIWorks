import { expect, test, type Page } from "@playwright/test"

// 위 띠 상태 칩 · 끝 알림 · 새로고침 복원 · 떠나기 경고. 서버는 next start 만 필요하다.
// 엔진 잡 목록(/api/admin/jobs)은 모두 page.route 로 흉내 낸다(가짜 응답).
const job = (o: Record<string, unknown>) => ({
  kind: "train", status: "running", processed: 1, total: 4, cancel_requested: false, error: null,
  created_at: new Date().toISOString(), started_at: new Date().toISOString(), finished_at: null, queue_position: null,
  user_id: 1, ai_model_version_id: 3, job_id: 5, ...o,
})

// 새로고침 · 닫기 경고(beforeunload)는 받아들여 다음 화면으로 간다.
function acceptDialogs(page: Page) {
  page.on("dialog", (d) => void d.accept())
}

test("새로고침 사이에 끝난 잡도 끝 알림이 한 번 뜨고 「결과 보기」 가 결과 화면으로 간다 (가짜 응답)", async ({ page }) => {
  acceptDialogs(page)
  let done = false
  await page.route("**/api/admin/jobs*", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [done ? job({ status: "succeeded", processed: 4, finished_at: new Date().toISOString() }) : job({})],
        next_before: null,
      }),
    }),
  )
  await page.route("**/api/de/train-runs/5*", (r) => r.fulfill({ status: 404, contentType: "application/json", body: "{}" }))
  await page.goto("/models")
  const chip = page.getByTestId("activity-chip")
  await expect(chip).toBeVisible()
  await expect(chip).toContainText("학습 중")
  await page.screenshot({ path: "test-results/activity-chip-진행.png" })

  // 사람이 새로고침하는 사이에 엔진에서 일이 끝난다.
  done = true
  await page.reload()
  const toast = page.locator("[data-sonner-toast]")
  await expect(toast).toContainText("AI Training 완료")
  await expect(page.getByTestId("activity-chip")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "알림" })).toContainText("1")
  await page.screenshot({ path: "test-results/activity-chip-끝-알림.png" })
  await toast.getByRole("button", { name: "결과 보기" }).click()
  await expect(page).toHaveURL(/\/training\/runs\/5$/)

  // 다시 새로고침해도 같은 일의 알림은 되풀이되지 않는다.
  await page.reload()
  await expect(page.getByRole("button", { name: "알림" })).toBeVisible()
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0)
})

test("진행 중인 일은 새로고침 뒤 응답을 기다리지 않고 되살아나고, 앱 안 이동은 확인 대화를 거친다 (가짜 응답)", async ({ page }) => {
  acceptDialogs(page)
  let gate: Promise<void> | null = null
  let release: () => void = () => {}
  await page.route("**/api/admin/jobs*", async (r) => {
    if (gate) await gate
    await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [job({})], next_before: null }), })
  })
  await page.route("**/api/de/train-runs/5*", (r) => r.fulfill({ status: 404, contentType: "application/json", body: "{}" }))
  await page.goto("/models")
  await expect(page.getByTestId("activity-chip")).toBeVisible()

  // 새로고침: 엔진 응답을 붙들어 두어도 저장해 둔 진행 중 일이 먼저 칩에 보인다.
  gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.reload()
  await expect(page.getByTestId("activity-chip")).toContainText("학습 중")
  release()
  gate = null

  // 새로고침 · 탭 닫기: 진행 중일 때 beforeunload 가 막는다.
  const blocked = await page.evaluate(() => {
    const e = new Event("beforeunload", { cancelable: true })
    window.dispatchEvent(e)
    return e.defaultPrevented
  })
  expect(blocked).toBe(true)

  // 앱 안 이동: 확인 대화(브라우저 confirm 이 아님) — 머무르면 그대로, 이동하면 가고 활동은 이어진다.
  const nav = page.getByTestId("main-nav")
  await nav.getByRole("link", { name: "내 데이터로 학습" }).click()
  const dialog = page.getByTestId("leave-dialog")
  await expect(dialog).toContainText("진행 중인 일 1 개 — 이동해도 계속 진행됩니다. 이동할까요?")
  await page.screenshot({ path: "test-results/activity-chip-떠나기-확인.png" })
  await dialog.getByRole("button", { name: "머무르기" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/\/models$/)
  await nav.getByRole("link", { name: "내 데이터로 학습" }).click()
  await dialog.getByRole("button", { name: "이동" }).click()
  await expect(page).toHaveURL(/\/training$/)
  await expect(page.getByTestId("activity-chip")).toBeVisible()

  // 칩의 일 링크는 그 일의 화면으로 확인 없이 간다.
  await page.getByTestId("activity-chip").click()
  await page.getByTestId("activity-chip-list").locator('[data-job-id="train-5"]').click()
  await expect(page).toHaveURL(/\/training\/runs\/5$/)
  await expect(page.getByTestId("leave-dialog")).toHaveCount(0)
})
