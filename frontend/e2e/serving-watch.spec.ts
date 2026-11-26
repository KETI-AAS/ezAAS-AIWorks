import { expect, test, type Page } from "@playwright/test"

// 모델 깨우기(추론 준비 중) 지켜보기 · 작은 추론 다시 보내기를 공급자가 쥐는지. 엔진 응답은 모두 page.route 로 흉내 낸다(가짜 응답).
// 서버는 next start 와 가짜 엔진이 필요하다(추론 화면의 입력 명세는 서버가 읽는다): e2e/fixtures/fake-engine.mjs 머리말.
const PAGE = "/models/predictive-maintenance/deploy"
const none = { status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "http.404", message: "Not Found", retryable: false } }) }

function acceptDialogs(page: Page) {
  page.on("dialog", (d) => void d.accept())
}

test("깨우기 중 다른 화면으로 가도 칩에 남아 다시 보내기가 이어지고, on 이 되면 끝 알림 「결과 보기」 로 돌아와 결과가 보인다 (가짜 응답)", async ({ page }) => {
  acceptDialogs(page)
  let state = "waking"
  let predicts = 0
  await page.route("**/api/admin/jobs*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [], next_before: null }) }))
  await page.route(/\/api\/de\/model-versions\/\d+\/inference-results/, (r) => r.fulfill(none))
  await page.route(/\/api\/de\/model-versions\/\d+\/events$/, () => {}) // 열린 SSE 흉내: 답하지 않는다
  await page.route(/\/api\/de\/model-versions\/\d+$/, (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ai_model_version_id: 2, prepare: null, serving: { state, desired_state: "on", changed_at: null } }),
    }),
  )
  await page.route(/\/api\/de\/model-versions\/\d+\/predict$/, (r) => {
    predicts += 1
    if (state !== "on") {
      return r.fulfill({ status: 503, headers: { "Retry-After": "1" }, contentType: "application/json", body: JSON.stringify({ error: { code: "inference.model_waking", message: "모델이 준비 중입니다", retryable: true } }) })
    }
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ result_id: 901, predictions: [1], provenance: "real" }) })
  })

  await page.goto(PAGE)
  await page.getByLabel("1번째 줄 Air temperature [K]").fill("300")
  await page.getByRole("button", { name: "추론해 보기" }).click()
  await expect(page.getByTestId("preparing")).toBeVisible()
  await expect(page.getByTestId("activity-chip")).toContainText("추론 준비 중")

  // 다른 화면으로 간다(떠나기 확인 → 이동). 칩은 그대로이고 보내기는 화면 없이 이어진다.
  await page.getByTestId("main-nav").getByRole("link", { name: "내 데이터로 학습" }).click()
  await page.getByTestId("leave-dialog").getByRole("button", { name: "이동" }).click()
  await expect(page).toHaveURL(/\/training$/)
  await expect(page.getByTestId("activity-chip")).toContainText("추론 준비 중")
  await page.screenshot({ path: "test-results/serving-watch-칩.png" })
  const before = predicts
  await expect.poll(() => predicts, { timeout: 5000 }).toBeGreaterThan(before) // 화면이 없어도 다시 보낸다(0번이던 것이 늘어난다)

  // 모델이 켜진다 → 끝 알림 → 눌러 그 추론 화면으로 → 떠나 있던 사이에 나온 결과가 보인다.
  state = "on"
  const toast = page.locator("[data-sonner-toast]")
  await expect(toast).toContainText("추론 준비 완료")
  await expect(page.getByTestId("activity-chip")).toHaveCount(0)
  await page.screenshot({ path: "test-results/serving-watch-끝-알림.png" })
  await toast.getByRole("button", { name: "결과 보기" }).click()
  await expect(page).toHaveURL(/\/models\/predictive-maintenance\/deploy$/)
  await expect(page.getByTestId("prediction-result")).toBeVisible()
})
