import { expect, test } from "@playwright/test"

// 서버에 붙지 않은 시안은 사용자가 실제로 착각하지 않게 「대역」 표시가 있어야 한다. 붙이면 이 시험과 표시를 함께 뺀다.
for (const [path, word] of [
  ["/training", "학습은 돌지 않고"],
  ["/models", "샘플 값"],
  ["/models/predictive-maintenance", "샘플 값"],
] as const) {
  test(`시안 화면 ${path} 에 대역 표시가 있다`, async ({ page }) => {
    await page.goto(path)
    const banner = page.getByTestId("mock-banner")
    await expect(banner).toContainText("대역")
    await expect(banner).toContainText(word)
  })
}

// 정답 자료로 잰 값이 없는 개발용 모델에 0% 를 보이면 성능으로 읽힌다
// 이름을 손으로 적어 음성 전사를 빠뜨린 적이 있다(11-06). 모든 모델을 덮는 것은 단위 시험 lib/registry-data.test.ts
for (const id of ["squeezenet-image-classification", "silero-voice-activity", "speech-transcription"]) {
  test(`잰 값이 없는 ${id} 는 목록 · 상세에서 정확도 0% 대신 수치 없음을 보인다`, async ({ page }) => {
    await page.goto("/models")
    const card = page.locator(`a[href="/models/${id}"]`).first()
    await expect(card).toContainText("수치 없음")
    await expect(card).not.toContainText("0%")
    await expect(card).not.toContainText("설비 센서 로그")

    await page.goto(`/models/${id}`)
    await expect(page.getByText("수치 없음").first()).toBeVisible()
    await expect(page.getByText(/^0%$/)).toHaveCount(0)
  })
}

test("실제로 붙은 추론 화면에는 대역 표시가 없다", async ({ page }) => {
  await page.goto("/models/predictive-maintenance/deploy")
  await expect(page.getByTestId("inference-workbench")).toBeVisible()
  await expect(page.getByTestId("mock-banner")).toHaveCount(0)
})

test("실제로 붙은 등록 화면에는 대역 표시가 없다", async ({ page }) => {
  await page.goto("/register")
  await expect(page.getByTestId("aasx-registration")).toBeVisible()
  await expect(page.getByTestId("mock-banner")).toHaveCount(0)
})

test("실제로 붙은 학습 넣기 화면에는 대역 표시가 없다", async ({ page }) => {
  await page.goto("/training/start")
  await expect(page.getByTestId("train-workbench")).toBeVisible()
  await expect(page.getByTestId("mock-banner")).toHaveCount(0)
})
