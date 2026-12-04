import { mkdirSync } from "node:fs"
import path from "node:path"

import { expect, test, type Page } from "@playwright/test"

import { MENU_AI, PARQUET_FORMAT, SOURCE_BADGE, TEXT_FORMATS, stripProperNouns } from "./fixtures/proper-nouns"

// 목록 세 화면(/pairs · /datasets · /models) 모양 시험(0186) — 진짜 줄만 보이는 판(예시 끔)에서 세 폭으로 돌며
// ① png 를 남기고 ② 가로 넘침 ③ 화면 글 영어 ④ 서버에 없는 칸 · 단추가 없는 것 ⑤ 접힌 「등록한 …」 줄과 상태 낱말을 본다.
// 가짜 응답 — 모델 · 데이터셋 · 짝은 모두 지어낸 견본이다(실제 등록 값이 아니다).
//
//   node e2e/fixtures/fake-engine.mjs 3158 list
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3158 DE_API_URL=http://127.0.0.1:3158 pnpm exec next start -H 127.0.0.1 -p 3157
//   E2E_BASE_URL=http://127.0.0.1:3157 E2E_SHOT_DIR=<png 를 둘 폴더> pnpm exec playwright test e2e/browse-v1-look.spec.ts

const SHOT_DIR = process.env.E2E_SHOT_DIR?.trim() ?? ""
const EXTRA = [...MENU_AI, ...SOURCE_BADGE, ...TEXT_FORMATS, ...PARQUET_FORMAT]

const PAGES = [
  { path: "/pairs", name: "짝", sorts: ["최신순", "성능순"], gone: ["내려받기순", "사용량순"] },
  { path: "/datasets", name: "데이터셋", sorts: ["최신순"], gone: ["성능순", "사용량순"] },
  { path: "/models", name: "모델", sorts: ["최신순", "성능순"], gone: ["사용량순"] },
] as const

test.beforeAll(() => {
  if (!SHOT_DIR) throw new Error("E2E_SHOT_DIR 이 없다")
  mkdirSync(SHOT_DIR, { recursive: true })
})

/** main 안 보이는 글 + placeholder 에서 고유명사 · 숫자 단위를 뺀 라틴 낱말. 버전 글(v1.0)은 값이라 뺀다. */
const englishIn = async (page: Page) => {
  const text = await page.locator("main").evaluate((el) => `${(el as HTMLElement).innerText} ${[...el.querySelectorAll("input")].map((i) => i.placeholder).join(" ")}`)
  return stripProperNouns(text, EXTRA).match(/[A-Za-z]{2,}/g) ?? []
}

for (const width of [1440, 1280, 390] as const) {
  for (const p of PAGES) {
    test(`${p.name} 목록 ${width}px: 넘침 · 영어 없이, 값 없는 단추는 없고 등록 줄은 접혀 있다`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(p.path)
      await expect(page.getByRole("heading", { level: 1, name: `AI ${p.name}`, exact: true })).toBeVisible()
      await expect(page.locator(`main a[href^="${p.path}/reg"]`).first()).toBeVisible()
      for (const s of p.sorts) await expect(page.getByRole("button", { name: s, exact: true })).toBeVisible()
      for (const s of p.gone) await expect(page.getByRole("button", { name: s, exact: true })).toHaveCount(0)
      const rows = page.getByTestId("db-rows")
      await expect(rows.locator("li").first()).toBeHidden()
      await page.waitForTimeout(800) // 카드가 나타나는 움직임이 끝난 뒤에 찍는다
      await page.screenshot({ path: path.join(SHOT_DIR, `list-${p.path.slice(1)}-${width}.png`), fullPage: true })

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow, "가로 넘침").toBeLessThanOrEqual(0)
      // 카드가 overflow-hidden 이라 문서 넘침으로는 안 잡힌다 — 카드 안 글이 카드 밖으로 잘리지 않는지 따로 본다(말줄임 칸은 뺀다)
      const clipped = await page.locator(`main a[href^="${p.path}/reg"]`).evaluateAll((links) =>
        links.flatMap((a) => {
          const card = a.closest('[data-slot="card"]') ?? a.querySelector('[data-slot="card"]')
          if (!card) return []
          const right = card.getBoundingClientRect().right
          return [...card.querySelectorAll("span")]
            .filter((s) => !s.closest(".truncate") && s.getBoundingClientRect().right > right + 1)
            .map((s) => s.textContent)
        }),
      )
      expect(clipped, "카드 밖으로 잘린 글").toEqual([])
      expect(await englishIn(page), "영어 낱말").toEqual([])

      await page.getByTestId("db-rows-toggle").click()
      await expect(rows.locator("li").first()).toBeVisible()
      if (p.path === "/models") await expect(rows.getByTestId("engine-verdict").first()).toHaveText("확인됨")
      expect(await englishIn(page), "펼친 뒤 영어 낱말").toEqual([])
    })
  }
}

test("학습 단계 줄: 단계 사이 선이 어느 단계 글자와도 겹치지 않는다", async ({ page }) => {
  for (const width of [1440, 1280] as const) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto("/training/start")
    const ol = page.locator("main ol").first()
    await expect(ol).toBeVisible()
    const crossed = await ol.evaluate((el) => {
      const boxes = [...el.querySelectorAll("li > button")].map((b) => b.getBoundingClientRect())
      return [...el.querySelectorAll('[data-slot="separator"]')]
        .map((s) => s.getBoundingClientRect())
        .filter((s) => s.width > 0 && boxes.some((b) => s.left < b.right - 1 && s.right > b.left + 1)).length
    })
    expect(crossed, `${width}px 글자를 가로지르는 선`).toBe(0)
    await ol.screenshot({ path: path.join(SHOT_DIR, `stepper-after-${width}.png`) })
  }
})

test("서버에 없는 칸은 카드에 없다 — 정확도 · 행 수 · 산업 분야 · 공개 범위", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/models")
  await expect(page.locator('main a[href="/models/reg-2"]')).toContainText("97.5%")
  await expect(page.locator('main a[href="/models/reg-22"]')).not.toContainText("정확도")
  await expect(page.locator("main aside")).not.toContainText("공개 범위")
  await page.goto("/datasets")
  await expect(page.locator('main a[href="/datasets/regd-5"]')).toContainText("10,000건")
  await expect(page.locator('main a[href="/datasets/regd-6"]')).not.toContainText("건")
  await expect(page.locator("main aside")).not.toContainText("활용 분야")
  await page.goto("/pairs")
  const filters = page.getByTestId("pair-filters")
  await expect(filters.getByRole("button", { name: "산업 분야", exact: true })).toHaveCount(0)
  for (const name of ["데이터 유형", "과제"]) await expect(filters.getByRole("button", { name, exact: true })).toBeVisible()
  await expect(page.locator("main").getByText("즐겨찾기", { exact: true })).toHaveCount(0)
  await expect(page.locator("main").getByText("비공개", { exact: true })).toHaveCount(0)
})
