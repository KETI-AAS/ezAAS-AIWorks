import { expect as baseExpect, test } from "@playwright/test"

// 0167: 주소 reg-N 의 N 은 어디서나 모델 버전 번호 하나의 뜻.
//  - 상세 /models/reg-N 은 그 버전이 속한 모델을 보이고 그 버전을 고른 채로 연다. 첫 버전 번호로 만든 옛 주소는 그 모델의 첫 버전을 고른 상세다.
//  - 둘째 버전의 작업대에서 「모델 상세」 를 누르면 같은 모델 · 둘째 버전의 상세로 온다.
// 가짜 엔진(e2e/fixtures/fake-engine.mjs)이 모델 11 하나에 버전 둘(첫 버전 2 · 둘째 버전 22 · 이름 train-9)을 읽기 길 · 등록 읽기로 준다.
// 서버가 읽는 값이라 브라우저 응답 가로채기로는 바꿀 수 없다 — 서버를 가짜 엔진으로 띄워 시험한다.
const expect = baseExpect.configure({ timeout: 15_000 })

const NAME = "e2e 버전 둘 모델"

async function expectDetail(page: import("@playwright/test").Page, versionId: number, label: string) {
  await expect(page).toHaveURL(new RegExp(`/models/reg-${versionId}$`))
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(NAME) // 같은 모델
  await expect(page.getByTestId("detail-badges")).toHaveAttribute("data-version-id", String(versionId)) // 고른 버전
  await expect(page.getByLabel("버전 선택")).toContainText(label) // 버전 고르기 칸의 값
}

test("둘째 버전의 작업대 → 「모델 상세」 → 같은 모델 · 둘째 버전을 고른 상세", async ({ page }) => {
  await page.goto("/models/reg-22/deploy")
  const toDetail = page.locator("a", { hasText: "모델 상세" })
  await expect(toDetail).toHaveAttribute("href", "/models/reg-22")
  await toDetail.click()
  await expectDetail(page, 22, "train-9")
  // 상세의 「추론하기」 는 같은 버전의 작업대로 간다
  await expect(page.locator('a[href="/models/reg-22/deploy"]').first()).toBeVisible()
  await page.screenshot({ path: "test-results/model-version-address-둘째.png" })
})

test("첫 버전 번호로 만든 옛 주소는 같은 모델 · 첫 버전을 고른 상세이고, 첫 버전 작업대의 「모델 상세」 도 거기로 온다", async ({ page }) => {
  await page.goto("/models/reg-2")
  await expectDetail(page, 2, "1.0")
  await page.screenshot({ path: "test-results/model-version-address-첫째.png" })
  await page.goto("/models/reg-2/deploy")
  await page.locator("a", { hasText: "모델 상세" }).click()
  await expectDetail(page, 2, "1.0")
})

test("모델 목록의 한 줄은 대표 버전(첫 버전)의 상세로 간다", async ({ page }) => {
  await page.goto("/models")
  const card = page.locator('a[href="/models/reg-2"]')
  await expect(card).toContainText(NAME)
  await card.click()
  await expectDetail(page, 2, "1.0")
})

test("등록 서비스에 없는 버전 번호는 404 다", async ({ page }) => {
  const res = await page.goto("/models/reg-99")
  expect(res?.status()).toBe(404)
})
