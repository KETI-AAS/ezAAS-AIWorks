import { expect, test } from "@playwright/test"

import { expandLevels } from "./old-flow-steps"

// 진짜 판(응답을 흉내 내지 않는다): 화면 → 등록 서비스 읽기 길(GET /catalog/...) → 등록 DB(읽기 전용 연결).
// 필요한 것: 화면 서버(E2E_BASE_URL) · 등록 서비스(REGISTRY_MODEL_REGISTRY_URL · REGISTRY_DB_URL 이 모델 · 데이터셋 · 짝 · AAS 가 든 DB 를 가리킴 — 읽기만 한다) · DE_DEV_ACTOR_USER_ID.
// 보는 것: 목록(진짜 줄 「DB」 · 견본 줄 「견본」) → 상세(없는 칸은 「—」 · 「수치 없음」) → AAS 구조 보기 트리 · AAS 없는 모델 · 없는 번호 404 · 읽기 중계.
// 값은 사람 스택 사본(2026-11-23)의 줄을 가리킨다: 모델 47(첫 판 55 · 짝 46 · AAS 있음) · 데이터셋 4 · 모델 1(첫 판 1 · 짝 1 · AAS 없음).
// 못 보는 것: 쓰기(길이 없다) · 이 사본이 아닌 DB 의 값.

test("모델 목록 → 상세 → AAS 구조 트리: 진짜 줄은 DB 표시 · 없는 칸은 수치 없음 · 견본 줄은 견본 표시", async ({ page }) => {
  await page.goto("/models")
  // 진짜 줄과 견본 줄이 한 목록에 있고 서로 다른 표시가 붙는다
  await expect(page.getByTestId("db-badge").first()).toBeVisible({ timeout: 20_000 })
  expect(await page.getByTestId("db-badge").count()).toBeGreaterThanOrEqual(7)
  await expect(page.getByTestId("sample-badge").first()).toBeVisible()
  const card = page.locator('a[href="/models/reg-55"]')
  await expect(card).toContainText("AI4I 고장 분류 - CatBoost")
  await expect(card).toContainText("99.2%") // 마지막 판의 정확도(0.992)
  await expect(card.getByTestId("db-badge")).toBeVisible()
  await expect(card.getByTestId("sample-badge")).toHaveCount(0)
  await expect(card).toContainText("학습 데이터 · AI4I 2020 Predictive Maintenance") // 진짜 데이터셋 이름

  await card.click()
  await expect(page).toHaveURL(/\/models\/reg-55$/)
  await expect(page.getByTestId("real-row-note")).toContainText("등록 DB 의 값")
  await expect(page.getByTestId("mock-banner")).toHaveCount(0)
  await expect(page.getByRole("heading", { name: "AI4I 고장 분류 - CatBoost" }).first()).toBeVisible()
  // 없는 칸은 수치 없음 — 0% 로 그리지 않는다
  await expect(page.getByText("수치 없음").first()).toBeVisible()
  await expect(page.getByText(/^0%$/)).toHaveCount(0)
  await expect(page.getByText("99.2%").first()).toBeVisible()
  await expect(page.getByText("CatBoost", { exact: true }).first()).toBeVisible() // 프레임워크: 처음 등록한 판의 명판 칸(마지막 판에는 없다)
  await expect(page.getByText("0 / 0 / 0")).toHaveCount(0) // 분할 칸이 없는 데이터셋을 0 으로 그리지 않는다
  // 편집 길은 없다(쓰기 길 없음)
  await expect(page.getByRole("link", { name: "Edit" })).toHaveCount(0)

  // AAS 구조 보기: 옛 트리 뷰어에 짝에 저장된 AAS 가 모델 쪽(데이터셋 서브모델 뺌)으로 나온다
  await page.getByRole("button", { name: "AAS 구조 보기" }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByText("AAS Structure")).toBeVisible()
  await expect(dialog.getByRole("button", { name: /AAS Environment/ }).first()).toBeVisible()
  await expect(dialog.getByText("AINAMEPLATE")).toHaveCount(0) // 트리는 닫힌 채 시작한다(0137)
  await expandLevels(dialog, 2) // 뿌리 → 셸 → 서브모델이 보인다
  await expect(dialog.getByText("AINAMEPLATE").first()).toBeVisible()
  await expect(dialog.getByText("AIDataset")).toHaveCount(0) // 모델 보기는 데이터셋 서브모델을 뺀다
})

test("AAS 가 없는 진짜 모델은 AAS 없음과 추론 불가 까닭을 보인다", async ({ page }) => {
  await page.goto("/models/reg-1")
  await expect(page.getByTestId("aas-missing")).toContainText("AAS 없음")
  await expect(page.getByRole("button", { name: "AAS 구조 보기" })).toHaveCount(0)
  await expect(page.getByText("추론 준비 안 됨").first()).toBeVisible()
})

test("데이터셋 목록 → 상세: 건수 · 클래스는 진짜 값, 분할 · 분포 · 품질은 비우고, AAS 는 데이터셋 서브모델만", async ({ page }) => {
  await page.goto("/datasets")
  const card = page.locator('a[href="/datasets/regd-4"]')
  await expect(card).toBeVisible({ timeout: 20_000 })
  await expect(card.getByTestId("db-badge")).toBeVisible()
  await expect(card).toContainText("10,000")
  await expect(card).toContainText("개 모델 연계")
  await expect(page.getByTestId("sample-badge").first()).toBeVisible()

  await card.click()
  await expect(page).toHaveURL(/\/datasets\/regd-4$/)
  await expect(page.getByTestId("real-row-note")).toContainText("등록 DB 의 값")
  await expect(page.getByText("10,000").first()).toBeVisible()
  await expect(page.getByTestId("no-distribution")).toBeVisible() // 분포 수치 없음
  await expect(page.getByText("Train/Val/Test").locator("..")).toContainText("—")
  await page.getByRole("tab", { name: "메타데이터 품질" }).click()
  await expect(page.getByTestId("no-quality")).toContainText("수치 없음")
  await page.getByRole("tab", { name: "연계 정보" }).click()
  await expect(page.locator('a[href^="/models/reg-"]').first()).toBeVisible() // 이어진 진짜 모델 카드

  await page.getByRole("button", { name: "AAS 구조 보기" }).click()
  const dialog = page.getByRole("dialog")
  await expandLevels(dialog, 2) // 트리는 닫힌 채 시작한다(0137) — 뿌리 → 셸 → 서브모델
  await expect(dialog.getByText("AIDataset").first()).toBeVisible()
  await expect(dialog.getByText("AINAMEPLATE")).toHaveCount(0)
})

test("짝 목록 → 상세: 짝 · 모델 · 데이터셋은 DB 칸만, AAS 는 둘 다", async ({ page }) => {
  await page.goto("/pairs")
  const card = page.locator('a[href="/pairs/regp-46"]')
  await expect(card).toBeVisible({ timeout: 20_000 })
  const row = page.locator("div", { has: card }).filter({ has: page.getByTestId("db-badge") }).first()
  await expect(row).toBeVisible()
  await expect(page.getByTestId("sample-badge").first()).toBeVisible()

  await card.click()
  await expect(page).toHaveURL(/\/pairs\/regp-46$/)
  await expect(page.getByTestId("real-row-note")).toContainText("등록 DB 의 값")
  await expect(page.getByTestId("pair-info")).toContainText("urn:poc-seed:shell:catboost-binary")
  await expect(page.getByTestId("pair-info")).toContainText("—") // 공개 범위 · 내려받기 칸 없음
  await expect(page.getByTestId("pair-model")).toContainText("CatBoost")
  await expect(page.getByTestId("pair-dataset")).toContainText("10,000건")
  await expect(page.getByTestId("pair-model").getByRole("link").first()).toHaveAttribute("href", /\/models\/reg-\d+$/)

  await page.getByRole("button", { name: "AAS 구조 보기" }).click()
  const dialog = page.getByRole("dialog")
  await expandLevels(dialog, 2) // 트리는 닫힌 채 시작한다(0137) — 뿌리 → 셸 → 서브모델
  await expect(dialog.getByText("AINAMEPLATE").first()).toBeVisible()
  await expect(dialog.getByText("AIDataset").first()).toBeVisible()
})

test("없는 번호는 404 이고 견본 상세는 그대로 대역 표시가 있다", async ({ page }) => {
  for (const path of ["/models/reg-999999", "/datasets/regd-999999", "/pairs/regp-999999"]) {
    const res = await page.goto(path)
    expect(res?.status()).toBe(404)
  }
  await page.goto("/models/predictive-maintenance")
  await expect(page.getByTestId("mock-banner")).toContainText("견본(개발 시드) 모델")
  await expect(page.getByTestId("real-row-note")).toHaveCount(0)
})

test("읽기 중계: 목록 · 상세는 읽고 쓰기 방법은 없다", async ({ request }) => {
  const list = await request.get("/api/catalog/models")
  expect(list.status()).toBe(200)
  expect((await list.json()).items.length).toBeGreaterThanOrEqual(7)
  const one = await request.get("/api/catalog/pairs/46")
  expect((await one.json()).aas_composition_id).toBe(46)
  expect((await request.get("/api/catalog/hub-instances")).status()).toBe(404)
  expect((await request.post("/api/catalog/models", { data: {} })).status()).toBe(405)
})
