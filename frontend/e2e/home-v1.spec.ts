import { mkdirSync } from "node:fs"
import path from "node:path"

import { expect, test, type Page } from "@playwright/test"

import { MENU_AI, stripProperNouns } from "./fixtures/proper-nouns"

// 홈(0185) — 찾기 칸(서버가 찾음) · 숫자 타일 셋 · 필터 · 결과. 진짜 줄만 보이는 판(예시 끔).
// 대역: 등록 서비스는 가짜(e2e/fixtures/fake-engine.mjs list) — 모델 · 데이터셋 · 줄 수는 지어낸 견본이다.
// 못 보는 것: 진짜 등록 서비스의 찾기 SQL(services/model-registry 통합 시험이 본다) · 진짜 줄 수.
//
//   node e2e/fixtures/fake-engine.mjs 3168 list
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3168 DE_API_URL=http://127.0.0.1:3168 next start -H 127.0.0.1 -p 3167
//   E2E_BASE_URL=http://127.0.0.1:3167 [E2E_SHOT_DIR=<png 폴더>] playwright test e2e/home-v1.spec.ts

const SHOT_DIR = process.env.E2E_SHOT_DIR?.trim() ?? ""
const BOX = "데이터셋 · 모델 · 태그로 찾아보세요"

async function shot(page: Page, name: string) {
  if (!SHOT_DIR) return
  mkdirSync(SHOT_DIR, { recursive: true })
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" })) // 상단 띠가 화면 가운데 찍히지 않게
  await page.waitForTimeout(800) // 카드가 나타나는 움직임이 끝난 뒤에 찍는다
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`), fullPage: true })
}

const englishIn = async (page: Page) => {
  const text = await page.locator("main").evaluate((el) => `${(el as HTMLElement).innerText} ${[...el.querySelectorAll("input")].map((i) => i.placeholder).join(" ")}`)
  return stripProperNouns(text.replace(/v?\d+(\.\d+)+/g, " "), [...MENU_AI]).match(/[A-Za-z]{2,}/g) ?? []
}

for (const width of [1440, 1280, 390] as const) {
  test(`홈 ${width}px: 9월 자리 순서 · 실제 줄 수 타일 셋 · 넘침과 영어 없음`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto("/")
    await expect(page.getByPlaceholder(BOX)).toBeVisible()
    await expect(page.getByTestId("home-stat-value")).toHaveText(["7", "1,234", "3"])
    for (const label of ["AI 데이터셋", "AI 모델", "AI 페어"]) await expect(page.getByTestId("home-stats")).toContainText(label)
    await expect(page.getByRole("heading", { name: "최근 등록한 모델" })).toBeVisible()
    const main = page.locator("main")
    for (const gone of ["추천 학습 조합", "내려받기 가능", "제공 기관"]) await expect(main).not.toContainText(gone)
    const filters = page.getByTestId("home-filters")
    for (const name of ["데이터 유형", "태스크"]) await expect(filters.getByRole("button", { name, exact: true })).toBeVisible()
    await expect(filters.getByRole("button", { name: "산업 분야", exact: true })).toHaveCount(0)
    // 위에서부터 찾기 칸 → 타일 → 필터 → 결과
    const tops = await Promise.all(
      [page.getByRole("search"), page.getByTestId("home-stats"), filters, page.getByRole("heading", { level: 2 })].map(async (l) => (await l.boundingBox())!.y),
    )
    expect(tops).toEqual([...tops].sort((a, b) => a - b))
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(over, "가로 넘침").toBeLessThanOrEqual(0)
    expect(await englishIn(page), "영어 낱말").toEqual([])
    await shot(page, `home-${width}`)

    await page.getByPlaceholder(BOX).fill("회귀")
    await expect(page.getByTestId("home-search-results")).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "찾은 뒤 넘침").toBeLessThanOrEqual(0)
    expect(await englishIn(page), "찾은 뒤 영어 낱말").toEqual([])
    await shot(page, `home-search-${width}`)
  })
}

test("찾기는 서버가 한다: 주소에 q 가 붙고 그 응답 줄만 보이며, 초기화하면 처음으로 돌아온다", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByTestId("home-recent-models").locator('a[href^="/models/reg-"]')).toHaveCount(2)

  // 태그로 찾기(「회귀」 는 회귀 모델의 태그이자 이름) · Enter 로 보낸다
  await page.getByPlaceholder(BOX).fill("  회귀 ")
  await page.getByPlaceholder(BOX).press("Enter")
  await expect(page).toHaveURL(`${new URL(page.url()).origin}/?q=${encodeURIComponent("회귀")}`)
  await expect(page.getByRole("heading", { name: "검색 결과" })).toBeVisible()
  await expect(page.getByTestId("home-found")).toHaveText("모델 1개 · 데이터셋 0개 검색됨")
  await expect(page.getByTestId("home-found-models").locator('a[href^="/models/reg-"]')).toHaveCount(1)
  await expect(page.getByTestId("home-found-models")).toContainText("설비 전력 회귀 모델")
  await expect(page.getByTestId("home-stat-value")).toHaveText(["7", "1,234", "3"]) // 타일은 찾기와 상관없는 전체 수

  // 이름으로 찾기: 모델과 데이터셋이 함께
  await expect(page.getByRole("button", { name: "찾아보기" })).toHaveCount(0)
  await page.getByPlaceholder(BOX).fill("고장") // Enter 도 단추도 없이
  await expect(page.getByTestId("home-found")).toHaveText("모델 1개 · 데이터셋 1개 검색됨")
  await expect(page.getByTestId("home-found-datasets")).toContainText("설비 고장 기록")

  // 없는 글
  await page.getByPlaceholder(BOX).fill("없는글")
  await page.getByPlaceholder(BOX).press("Enter")
  await expect(page.getByTestId("home-nothing-found")).toContainText("「없는글」 와 맞는 항목이 없습니다")
  await expect(page.getByTestId("home-search-results")).toHaveCount(0)

  // 지우면 전체로, 다시 치면 바로. 치는 동안 방문 기록은 쌓이지 않는다
  const visits = await page.evaluate(() => history.length)
  await page.getByPlaceholder(BOX).fill("")
  await expect(page.getByRole("heading", { name: "최근 등록한 모델" })).toBeVisible()
  await page.getByPlaceholder(BOX).fill("고장")
  await expect(page.getByTestId("home-found-datasets")).toBeVisible()
  expect(await page.evaluate(() => history.length)).toBe(visits)

  await page.getByRole("button", { name: "필터 초기화" }).click()
  await expect(page.getByRole("heading", { name: "최근 등록한 모델" })).toBeVisible()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByPlaceholder(BOX)).toHaveValue("")
})

test("필터를 고르면 맞는 줄만 남고 고른 값을 지우면 돌아온다 · 주소로 바로 열어도 같은 결과다", async ({ page }) => {
  await page.goto("/")
  await page.waitForLoadState("networkidle") // 드롭다운은 화면이 살아난 뒤에야 열린다
  await page.getByTestId("home-filters").getByRole("button", { name: "태스크", exact: true }).click()
  await page.getByRole("menuitemcheckbox", { name: "회귀", exact: true }).click()
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("home-found")).toHaveText("모델 1개 · 데이터셋 1개 검색됨")
  await expect(page.getByTestId("home-found-models")).toContainText("설비 전력 회귀 모델")
  await expect(page.getByTestId("home-found-models")).not.toContainText("설비 고장 분류 모델")
  await page.getByRole("button", { name: "회귀 필터 제거" }).click()
  await expect(page.getByTestId("home-recent-models")).toBeVisible()

  await page.goto(`/?q=${encodeURIComponent("분류")}`)
  await expect(page.getByPlaceholder(BOX)).toHaveValue("분류")
  await expect(page.getByTestId("home-found")).toHaveText("모델 1개 · 데이터셋 0개 검색됨")
})
