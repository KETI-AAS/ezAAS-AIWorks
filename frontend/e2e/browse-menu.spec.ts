import { expect, test } from "@playwright/test"

// 틀: 왼쪽 메뉴 일곱 · 짝 · 데이터셋 · 모델 세 화면 · 상세 머리의 「추론하기」 와 「이 모델로 학습」 — 주소는 그대로.
// 필요한 것: 화면 서버(E2E_BASE_URL) · 예시 자료를 보이는 판 · 엔진 명세가 준비된 판(DE_BINDINGS 의 predictive-maintenance — 추론이 켜지는 모델).
// 견본 줄(predictive-maintenance · squeezenet-image-classification)로 보므로 등록 DB 는 없어도 된다. 응답은 흉내 내지 않는다.

const READY = "predictive-maintenance"
const NOT_READY = "squeezenet-image-classification"

const MENU: [string, string][] = [
  ["홈", "/"],
  ["AI 페어", "/pairs"],
  ["AI 데이터셋", "/datasets"],
  ["AI 모델", "/models"],
  ["모델 학습", "/training"],
  ["AI 자산 등록", "/register"],
  ["관리", "/admin"],
]

test.beforeEach(({ page }) => {
  void page
  if (!process.env.E2E_BASE_URL?.trim()) throw new Error("E2E_BASE_URL 이 없다")
})

test("왼쪽 메뉴 일곱이 그 이름 · 주소로 있고, 누른 곳만 지금 있는 곳으로 켜진다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/")
  const nav = page.getByTestId("main-nav")
  await expect(nav.getByRole("link")).toHaveCount(7)
  for (const [name, href] of MENU) await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("href", href)
  await expect(nav.getByRole("link", { name: "홈", exact: true })).toHaveAttribute("aria-current", "page")

  await nav.getByRole("link", { name: "AI 모델", exact: true }).click()
  await expect(page).toHaveURL(/\/models$/)
  await expect(nav.getByRole("link", { name: "AI 모델", exact: true })).toHaveAttribute("aria-current", "page")
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(1)
})

test("짝 · 데이터셋 · 모델은 따로 된 화면이고, 짝은 위 드롭다운 · 데이터셋과 모델은 왼쪽 필터다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/")
  const nav = page.getByTestId("main-nav")
  for (const [name, path] of [
    ["AI 데이터셋", "/datasets"],
    ["AI 모델", "/models"],
  ] as const) {
    await nav.getByRole("link", { name, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`${path}$`))
    await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible()
    await expect(page.getByTestId("browse-tabs")).toHaveCount(0)
    await expect(page.locator("main aside").getByText("필터", { exact: true })).toBeVisible()
  }
  await nav.getByRole("link", { name: "AI 페어", exact: true }).click()
  await expect(page).toHaveURL(/\/pairs$/)
  await expect(page.getByRole("heading", { level: 1, name: "AI 페어", exact: true })).toBeVisible()
  await expect(page.getByTestId("browse-tabs")).toHaveCount(0)
  await expect(page.locator("main aside")).toHaveCount(0)
  for (const name of ["산업 분야", "데이터 유형", "태스크"]) {
    await expect(page.getByTestId("pair-filters").getByRole("button", { name, exact: true })).toBeVisible()
  }
})

test("짝 목록: 위 드롭다운을 고르면 줄이 줄고 초기화하면 돌아온다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/pairs")
  const count = page.getByTestId("pair-count")
  await expect(count).toBeVisible()
  const all = await count.innerText()
  await page.getByTestId("pair-filters").getByRole("button", { name: "데이터 유형", exact: true }).click()
  await page.getByRole("menuitemcheckbox", { name: "시계열", exact: true }).click()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("button", { name: "시계열 필터 제거" })).toBeVisible()
  await expect(count).not.toHaveText(all)
  await page.getByRole("button", { name: "필터 초기화" }).first().click()
  await expect(count).toHaveText(all)
})

test("메뉴 → 모델 목록 → 상세 → 머리의 추론하기 → 추론 작업대", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/")
  await page.getByTestId("main-nav").getByRole("link", { name: "AI 모델", exact: true }).click()
  await page.locator(`a[href="/models/${READY}"]`).first().click()
  await expect(page).toHaveURL(new RegExp(`/models/${READY}$`))
  await expect(page.getByTestId("train-link")).toHaveAttribute("href", "/training/start")
  const infer = page.getByTestId("infer-link")
  await expect(infer).toHaveAttribute("data-state", "ready", { timeout: 20_000 })
  await expect(infer).toHaveAttribute("href", `/models/${READY}/deploy`)
  const popup = page.waitForEvent("popup")
  await infer.click()
  const workbench = await popup
  await expect(workbench).toHaveURL(new RegExp(`/models/${READY}/deploy$`))
  await expect(workbench.getByTestId("inference-workbench")).toBeVisible({ timeout: 30_000 })
})

test("준비 안 된 모델의 상세: 추론하기가 꺼지고 까닭이 보이며, 학습으로 가는 길은 열려 있다", async ({ page }) => {
  await page.goto(`/models/${NOT_READY}`)
  const infer = page.getByTestId("infer-link")
  await expect(infer).toBeDisabled()
  await expect(infer).toHaveAttribute("data-state", "not_ready")
  await expect(page.getByTestId("infer-reason")).toContainText("추론하기가 꺼진 까닭")
  await expect(page.locator(`a[href="/models/${NOT_READY}/deploy"]`)).toHaveCount(0)
  await expect(page.getByTestId("train-link")).toHaveAttribute("href", "/training/start")
  await page.getByTestId("train-link").click()
  await expect(page).toHaveURL(/\/training\/start$/)
})

test("데이터셋 · 짝 상세 머리에도 학습으로 가는 단추가 있다", async ({ page }) => {
  await page.goto("/datasets")
  await page.locator('main a[href^="/datasets/"]').first().click()
  await expect(page.getByTestId("train-link")).toHaveAttribute("href", "/training/start")

  await page.goto("/pairs")
  await page.locator('main a[href^="/pairs/"]').first().click()
  await expect(page.getByTestId("train-link")).toBeVisible()
  await expect(page.getByTestId("infer-link")).toBeVisible()
})

test("좁은 화면(390 px)은 「메뉴 열기」 안에 일곱이 있고, 1024 px 은 왼쪽 메뉴가 보인다 — 가로로 넘치지 않는다", async ({ page }) => {
  for (const width of [1024, 390]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto("/")
    const open = page.getByRole("button", { name: "메뉴 열기" })
    if (width < 768) await open.click()
    else await expect(open).toBeHidden()
    const nav = page.getByTestId("main-nav").filter({ visible: true })
    for (const [name] of MENU) {
      await expect(nav.getByRole("link", { name, exact: true }), `${width}px ${name}`).toBeVisible()
    }
    // 가로로 넘치지 않는다(문서 폭 = 화면 폭)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, `${width}px 가로 넘침`).toBeLessThanOrEqual(0)
  }
})

test("목록 검색은 화면에 보이는 한글 과제 이름으로 찾아진다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  for (const [path, box, unit] of [
    ["/models", "모델 이름, 태스크", "모델"],
    ["/datasets", "데이터셋 이름", "데이터셋"],
    ["/pairs", "AI 페어를 이름, 태스크", "AI 페어"],
  ] as const) {
    await page.goto(path)
    // 검색이 거르는 것은 전체 목록뿐이다(아래 접힌 「등록한 …」 줄은 그대로) — 전체 목록의 셈 줄로 본다
    const count = page.locator("main").getByText(new RegExp(`^\\d+\\s*개의 ${unit}$`))
    await expect(count, path).toBeVisible()
    const all = await count.innerText()
    await page.getByPlaceholder(box).fill("이상 탐지")
    await expect(count, path).not.toHaveText(all)
    await expect(count, path).toHaveText(new RegExp(`^[1-9]\\d*\\s*개의 ${unit}$`))
    await page.getByPlaceholder(box).fill("없는 태스크 이름")
    await expect(count, path).toHaveText(new RegExp(`^0\\s*개의 ${unit}$`))
  }
})
