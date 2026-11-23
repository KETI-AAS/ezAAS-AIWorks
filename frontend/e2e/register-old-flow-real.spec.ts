import { expect, test } from "@playwright/test"

// 옛 등록 세 단계(/register)를 진짜 길 끝까지 누르는 시험. 가짜 응답 없음. 시험 스택(엔진 · 등록 서비스) · 그것을 가리키는 개발 서버가 떠 있어야 한다.
// 보는 것: 「파일 업로드」로 AASX 를 올림 → 서버 미리 보기 줄 → 옛 칸 입력(모델 패키지 유형 + .zip 묶음 + 파이썬 판) →
//          「등록」 → 올리기 검사 ready(출처 real) → 올린 모델 목록의 그 줄 → 추론 화면 링크.
// 못 보는 것: 추론 실행(upload-to-inference.spec.ts 가 본다) · 허브 길. 사람 PoC 스택(8000 · 3000)에 대고 돌리지 않는다.
// 필요한 환경 변수가 없으면 건너뛰지 않고 실패한다(upload-to-inference.spec.ts 와 같은 것).
//   E2E_BASE_URL  이 가지의 Next 개발 서버(시험 스택을 가리킴)
//   E2E_AASX      새 판 AASX 경로(셸 · 판이 이미 등록돼 있으면 409 이므로 돌릴 때마다 새로 만든 것)
//   E2E_BUNDLE    모델 묶음 zip 경로
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 이 시험은 시험 스택에서만 돈다`)
  return v
}

const READY = "확인됨(ready)"
let versionSeen: string | null = null

test.afterAll(async ({ playwright }) => {
  if (!versionSeen) return
  const ctx = await playwright.request.newContext({ baseURL: need("E2E_BASE_URL") })
  try {
    await ctx.post(`/api/de/model-versions/${versionSeen}/sleep`)
  } finally {
    await ctx.dispose()
  }
})

test("실제 엔진: 옛 등록 세 단계로 AASX + 묶음을 올려 ready · real", async ({ page }) => {
  test.setTimeout(300_000)
  const aasx = need("E2E_AASX")
  const bundle = need("E2E_BUNDLE")
  const modelName = `e2e-old-${new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14)}`

  // 1 단계: 파일 업로드 → 서버 미리 보기
  await page.goto("/register")
  await page.getByRole("button", { name: "파일 업로드" }).click()
  await page.locator('input[type="file"]').setInputFiles(aasx)
  const preview = page.getByTestId("aasx-preview")
  await expect(preview).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId("reg-error")).toHaveCount(0)
  await expect(preview).toContainText("데이터셋 이름")
  await expect(preview).toContainText("문제 종류")
  // 진짜 AASX 의 구조가 옛 트리 뷰어로 보인다(서버가 읽은 구조 — 가짜 구조 아님)
  await expect(page.getByText("AAS Hierarchy")).toBeVisible()
  await expect(page.getByText("AAS Environment", { exact: true })).toBeVisible()
  await expect(page.getByTestId("aasx-structure-omitted")).toHaveCount(0)
  await page.getByRole("button", { name: "다음", exact: true }).click()

  // 2 단계: 데이터셋 칸(등록에 쓰이지 않음 — 옛 필수 칸을 채우기만 한다) → 모델 칸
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

  await page.getByPlaceholder("모델 제목을 입력해 주세요").fill(modelName)
  await page.getByRole("combobox").first().click() // 모델 자산 유형
  await page.getByRole("option", { name: /모델 패키지/ }).click()
  await page.getByRole("combobox").filter({ hasText: "Task 선택" }).click()
  // 진짜 길이 받는 작업 종류 — 묶음의 모델에 맞는 Classification
  await page.getByRole("option", { name: "Classification", exact: true }).click()
  await page.getByPlaceholder("모델의 목적과 활용 방식을 설명해 주세요").fill("e2e 모델 개요")
  await page.getByLabel("키워드 추가").fill("e2e")
  await page.getByLabel("키워드 추가").press("Enter")
  await page.locator('input[type="file"]').setInputFiles(bundle)
  await page.getByRole("combobox").filter({ hasText: "고르지 않음" }).click()
  await page.getByRole("option", { name: "3.12" }).click()
  await page.getByRole("button", { name: /작성 내용 검토/ }).click()

  // 3 단계: 등록 → 결과 → 올리기 검사 ready · real
  await expect(page.getByTestId("register-final")).toBeEnabled()
  await page.getByTestId("register-final").click()

  const result = page.getByTestId("registration-result")
  await expect(result).toBeVisible({ timeout: 90_000 })
  await expect(page.getByTestId("reg-error")).toHaveCount(0)
  await expect(result).toContainText("등록했습니다")
  const rowValue = async (label: string) =>
    (await result.locator("div", { has: page.getByText(label, { exact: true }) }).last().locator("dd").first().innerText()).trim()
  const v = await rowValue("모델 판 번호")
  expect(v).toMatch(/^\d+$/)
  versionSeen = v

  const prep = page.getByTestId("prep-job")
  await expect(prep).toContainText(READY, { timeout: 90_000 })
  await expect(prep).toContainText("출처: real")
  await expect(result.getByRole("link", { name: "추론 화면으로 가기" })).toHaveAttribute("href", `/models/reg-${v}/deploy`)

  // 올린 모델 목록의 그 줄
  await page.goto("/models")
  const rows = page.getByTestId("db-model-row").filter({ hasText: modelName })
  await expect(rows).toHaveCount(1, { timeout: 30_000 })
  await expect(rows.getByTestId("engine-verdict")).toHaveText(READY, { timeout: 30_000 })
})
