import { expect, test } from "@playwright/test"

// /register 는 옛 세 단계 흐름(허브 목록에서 가져오기 → 추출 · 입력 → 등록 확인)이다.
// 허브 목록은 화면 안 견본이고, 마지막 「등록」은 허브 연결 전이라 막혀 있다 — 가짜 검증 기록 · 저장이 생기지 않는다.
test("옛 등록 흐름: 견본 목록 → 가져오기 → 추출 · 입력 → 등록 확인(등록은 연결 전)", async ({ page }) => {
  await page.goto("/register")

  // 대역 배너 자리에 「견본」 표시와 AASX 길 링크
  const banner = page.getByTestId("mock-banner")
  await expect(banner).toContainText("견본")
  await expect(banner).toContainText("허브 연결 전")
  await expect(page.getByTestId("register-to-aasx")).toHaveAttribute("href", "/register/aasx")

  // 1 단계: 허브 목록(견본)에서 가져온다
  await expect(page.getByRole("heading", { name: "ezAAS 허브에서 모델 가져오기" })).toBeVisible()
  await expect(page.getByText("Motor PdM AAS")).toBeVisible()
  await page.getByText("Motor PdM AAS").locator("xpath=ancestor::div[contains(@class,'rounded-xl')][1]").getByRole("button", { name: "가져오기" }).click()
  await expect(page.getByText("ezAAS 허브에서 가져오기 완료")).toBeVisible()
  await page.getByRole("button", { name: "다음", exact: true }).click()

  // 2 단계: Dataset 정보 → Model 정보
  await expect(page.getByRole("heading", { name: "메타데이터 확인 및 입력" })).toBeVisible()
  await page.getByPlaceholder("데이터셋 제목을 입력해 주세요").fill("e2e 데이터셋")
  await page.getByRole("combobox").filter({ hasText: "세부 유형 선택" }).click()
  await page.getByRole("option").first().click()
  await page.getByRole("combobox").filter({ hasText: "Task 선택" }).click()
  await page.getByRole("option").first().click()
  await page.getByPlaceholder("데이터셋의 내용과 활용 목적을 설명해 주세요").fill("e2e 개요")
  await page.getByLabel("키워드 추가").fill("e2e")
  await page.getByLabel("키워드 추가").press("Enter")
  await page.locator('input[type="file"]').setInputFiles({ name: "data.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n") })
  await page.getByRole("button", { name: /다음: Model 정보/ }).click()

  await page.getByPlaceholder("모델 제목을 입력해 주세요").fill("e2e 모델")
  await page.getByRole("combobox").filter({ hasText: "Task 선택" }).click()
  await page.getByRole("option").first().click()
  await page.getByPlaceholder("모델의 목적과 활용 방식을 설명해 주세요").fill("e2e 모델 개요")
  await page.getByLabel("키워드 추가").fill("e2e")
  await page.getByLabel("키워드 추가").press("Enter")
  await page.locator('input[type="file"]').setInputFiles({ name: "model.pt", mimeType: "application/octet-stream", buffer: Buffer.from("x") })
  await page.getByPlaceholder("예: registry://models/yolov8-code:v1").fill("registry://models/e2e-code:v1")
  await page.getByRole("button", { name: /작성 내용 검토/ }).click()

  // 3 단계: 등록 확인 — 「등록」은 연결 전으로 막혀 있고 가짜 검증 기록이 남지 않는다
  const final = page.getByTestId("register-final")
  await expect(final).toBeVisible()
  await expect(final).toBeDisabled()
  await expect(final).toContainText("연결 전")
  await expect(page.getByTestId("register-final-reason")).toContainText("허브 연결 전")
  const stored = await page.evaluate(() => localStorage.getItem("ai-model-validation-records-v1"))
  expect(stored).toBeNull()
})

test("옛 화면의 링크로 AASX 올리기 길(/register/aasx)에 간다", async ({ page }) => {
  await page.goto("/register")
  await page.getByTestId("register-to-aasx").click()
  await expect(page).toHaveURL(/\/register\/aasx$/)
  await expect(page.getByTestId("aasx-registration")).toBeVisible()
})
