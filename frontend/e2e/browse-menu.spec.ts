import { expect, test } from "@playwright/test"

// 0143: 위 메뉴 넷 + 관리 · 「AI 찾아보기」 한 화면(탭 셋 + 왼쪽 필터) · 상세 「다음 할 일」 · 목록 줄 「추론해보기」 — 주소는 그대로.
// 필요한 것: 화면 서버(E2E_BASE_URL) · 엔진 명세가 준비된 판(DE_BINDINGS 의 predictive-maintenance — 추론해보기가 켜지는 모델).
// 견본 줄(predictive-maintenance · squeezenet-image-classification)로 보므로 등록 DB 는 없어도 된다. 응답은 흉내 내지 않는다.

const READY = "predictive-maintenance"
const NOT_READY = "squeezenet-image-classification"

test.beforeEach(({ page }) => {
  void page
  if (!process.env.E2E_BASE_URL?.trim()) throw new Error("E2E_BASE_URL 이 없다")
})

test("메뉴 넷 + 관리가 그 이름 · 주소로 있고, 홈에서 AI 찾아보기를 누르면 목록 탭 셋이 나온다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/")
  const nav = page.getByTestId("main-nav")
  const want: [string, string][] = [
    ["홈", "/"],
    ["AI 찾아보기", "/models"],
    ["자산 등록", "/register"],
    ["내 데이터로 학습", "/training"],
  ]
  await expect(nav.getByRole("link")).toHaveCount(4)
  for (const [name, href] of want) await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("href", href)
  await expect(page.getByRole("link", { name: "관리", exact: true })).toHaveAttribute("href", "/admin")
  await expect(nav.getByRole("link", { name: "홈", exact: true })).toHaveAttribute("aria-current", "page")

  await nav.getByRole("link", { name: "AI 찾아보기", exact: true }).click()
  await expect(page).toHaveURL(/\/models$/)
  const tabs = page.getByTestId("browse-tabs")
  await expect(tabs.getByRole("link")).toHaveCount(3)
  await expect(page.getByTestId("browse-tab-models")).toHaveAttribute("aria-current", "page")
  await expect(nav.getByRole("link", { name: "AI 찾아보기", exact: true })).toHaveAttribute("aria-current", "page")
})

test("탭이 주소를 바꾸고, 목록 주소로 바로 들어와도 그 탭이 켜지며, 셋 모두 왼쪽 필터가 있다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/models")
  for (const [key, path] of [
    ["datasets", "/datasets"],
    ["pairs", "/pairs"],
    ["models", "/models"],
  ] as const) {
    await page.getByTestId(`browse-tab-${key}`).click()
    await expect(page).toHaveURL(new RegExp(`${path}$`))
    await expect(page.getByTestId(`browse-tab-${key}`)).toHaveAttribute("aria-current", "page")
    await expect(page.getByTestId("browse-tabs").locator('[aria-current="page"]')).toHaveCount(1)
    // 왼쪽 필터(넓은 화면의 aside)
    await expect(page.locator("aside").getByText("필터", { exact: true })).toBeVisible()
  }
  for (const key of ["datasets", "pairs"] as const) {
    await page.goto(`/${key}`)
    await expect(page.getByTestId(`browse-tab-${key}`)).toHaveAttribute("aria-current", "page")
  }
})

test("짝 목록: 왼쪽 필터를 고르면 줄이 줄고 초기화하면 돌아온다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/pairs")
  const count = page.getByText(/개의 Asset Pair/)
  await expect(count).toBeVisible()
  const all = await count.innerText()
  const aside = page.locator("aside")
  await aside.getByText("데이터 유형", { exact: true }).waitFor()
  // 선택지 하나(첫 데이터 유형 중 줄이 있는 것)를 고른다
  const options = aside.locator("label").filter({ hasText: /^(이미지|시계열)\s*\d+$/ })
  await options.first().click()
  await expect(page.getByText("선택된 필터")).toBeVisible()
  await expect(count).not.toHaveText(all)
  await page.getByRole("button", { name: "전체 초기화" }).first().click()
  await expect(count).toHaveText(all)
})

test("목록 줄(모델 카드)의 추론해보기 — 준비된 모델은 추론 작업대 주소로, 아닌 모델은 꺼짐", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/models")
  const ready = page.locator(`a[href="/models/${READY}/deploy"][data-testid="infer-link"]`)
  await expect(ready).toBeVisible({ timeout: 20_000 })
  await expect(ready).toHaveText("추론해보기")
  // 준비 안 된 모델: 링크가 아니라 꺼진 칸
  const off = page.getByTestId("infer-link").and(page.locator('[aria-disabled="true"]')).first()
  await expect(off).toBeVisible()
  await expect(page.locator(`a[href="/models/${NOT_READY}/deploy"]`)).toHaveCount(0)
})

test("메뉴 → 찾아보기 → 상세(지금 살펴보는 AI · 다음 할 일) → 추론해보기 → 추론 작업대", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/")
  await page.getByTestId("main-nav").getByRole("link", { name: "AI 찾아보기", exact: true }).click()
  await page.locator(`a[href="/models/${READY}"]`).first().click()
  await expect(page).toHaveURL(new RegExp(`/models/${READY}$`))
  await expect(page.getByTestId("current-ai-band")).toContainText("지금 살펴보는 AI")
  await expect(page.getByTestId("current-ai-name")).not.toBeEmpty()
  const next = page.getByTestId("next-actions")
  await expect(next).toContainText("다음 할 일")
  await expect(next.getByTestId("train-link")).toHaveAttribute("href", "/training/start")
  const infer = next.getByTestId("infer-link")
  await expect(infer).toHaveAttribute("data-state", "ready", { timeout: 20_000 })
  await infer.click()
  await expect(page).toHaveURL(new RegExp(`/models/${READY}/deploy$`))
  await expect(page.getByTestId("inference-workbench")).toBeVisible({ timeout: 30_000 })
})

test("준비 안 된 모델의 상세: 추론해보기가 꺼지고 까닭이 보이며, 학습으로 가는 길은 열려 있다", async ({ page }) => {
  await page.goto(`/models/${NOT_READY}`)
  const next = page.getByTestId("next-actions")
  const infer = next.getByTestId("infer-link")
  await expect(infer).toHaveAttribute("aria-disabled", "true")
  await expect(infer).toHaveAttribute("data-state", "not_ready")
  await expect(next.getByTestId("infer-reason")).toContainText("추론해보기가 꺼진 까닭")
  await expect(next.getByTestId("train-link")).toHaveAttribute("href", "/training/start")
  await next.getByTestId("train-link").click()
  await expect(page).toHaveURL(/\/training\/start$/)
})

test("데이터셋 · 짝 상세에도 띠와 다음 할 일이 있다", async ({ page }) => {
  await page.goto("/datasets")
  await page.locator('a[href^="/datasets/"]').first().click()
  await expect(page.getByTestId("current-ai-band")).toContainText("데이터셋")
  await expect(page.getByTestId("next-actions").getByTestId("train-link")).toHaveAttribute("href", "/training/start")

  await page.goto("/pairs")
  await page.locator('a[href^="/pairs/"]').first().click()
  await expect(page.getByTestId("current-ai-band")).toContainText("짝")
  await expect(page.getByTestId("next-actions").getByTestId("infer-link")).toBeVisible()
})

test("좁은 화면(1024 · 390 px): 메뉴 넷이 단추 뒤에 숨지 않고 보이며 관리도 보인다", async ({ page }) => {
  for (const width of [1024, 390]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto("/")
    await expect(page.getByRole("button", { name: "메뉴 열기" })).toHaveCount(0)
    const nav = page.getByTestId("main-nav")
    for (const name of ["홈", "AI 찾아보기", "자산 등록", "내 데이터로 학습"]) {
      await expect(nav.getByRole("link", { name, exact: true }), `${width}px ${name}`).toBeVisible()
    }
    await expect(page.getByRole("link", { name: "관리", exact: true })).toBeVisible()
    // 가로로 넘치지 않는다(문서 폭 = 화면 폭)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, `${width}px 가로 넘침`).toBeLessThanOrEqual(0)
  }
})
