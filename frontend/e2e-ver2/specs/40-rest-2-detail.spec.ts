// 상세 화면과 거기서 가는 길. 앞 등록(등16 · 17)이 있어야 한다.
import fs from "node:fs"

import { BUNDLE, DATASET_TITLE } from "../lib/data"
import * as infer from "../lib/infer"
import * as pages from "../lib/pages"
import { need } from "../lib/state"
import { expect, finalCheck, test } from "../lib/test"
import * as train from "../lib/train"
import { watchPage } from "../lib/watch"

const heading1 = (name: string) => ({ level: 1, name, exact: true }) as const

test("공14 모델 상세 「내려받기」 — 받은 묶음이 올린 원본과 바이트까지 같다", async ({ page, watch }) => {
  const { version } = need("probability")
  await page.goto(`/models/reg-${version}`)
  const dialog = await pages.openDownloads(page)
  // 데이터셋 파일도 함께 나온다. 모델 판의 묶음 줄만 고른다.
  const row = dialog
    .locator("div")
    .filter({ has: page.getByText(`모델 판 ${version} 모델 묶음`, { exact: true }) })
    .filter({ has: page.getByRole("link", { name: "내려받기" }) })
    .last()
  const got = await train.downloadBytes(page, row.getByRole("link", { name: "내려받기" }))
  await finalCheck(watch, async () => expect(got.equals(fs.readFileSync(BUNDLE.probability)), "원본과 같은 바이트").toBe(true))
})

test("공15 상세 「학습하기」 · 「추론하기」 — 그 모델이 골라진 1단계, 새 탭의 추론 화면", async ({ page, watch }) => {
  const { version, title } = need("normal")
  const main = page.locator("main")
  await page.goto(`/models/reg-${version}`)
  await pages.action(main, "학습하기").click()
  await expect.poll(() => page.url()).toContain(`/training/start?model=reg-${version}`)
  const picked = page.locator('[role="button"][aria-pressed="true"]')
  await finalCheck(watch, async () => {
    await expect(picked).toHaveCount(1)
    await expect(picked).toContainText(title)
    await expect(train.proceedButton(page)).toBeEnabled()
    await page.goto(`/models/reg-${version}`)
    const [popup] = await Promise.all([page.waitForEvent("popup"), pages.action(main, "추론하기").click()])
    const popupWatch = watchPage(popup)
    await expect.poll(() => new URL(popup.url()).pathname).toBe(`/models/reg-${version}/deploy`)
    await expect(infer.runButton(popup)).toBeVisible()
    expect(popupWatch.errors(), "새 탭의 콘솔 오류").toEqual([])
    await popup.close()
  })
})

test("공16 데이터셋 상세 · 조합 상세 — 열리고 이어진 모델로 간다", async ({ page, watch }) => {
  const { title } = need("probability")
  const main = page.locator("main")
  const pathname = () => new URL(page.url()).pathname
  await page.goto("/datasets")
  await pages.showAll(page)
  await pages.card(page, DATASET_TITLE).getByRole("link", { name: "자세히 보기", exact: true }).click()
  await finalCheck(watch, async () => {
    await expect.poll(pathname).toMatch(/^\/datasets\/regd-\d+$/)
    await main.getByRole("tabpanel").getByRole("link").filter({ hasText: title }).click()
    await expect.poll(pathname).toMatch(/^\/models\/reg-\d+$/)
    await expect(main.getByRole("heading", heading1(title))).toBeVisible()

    await page.goto("/pairs")
    await pages.showAll(page)
    const pair = page.getByRole("article").filter({ has: page.getByRole("heading", { level: 2, name: new RegExp(`학습한 ${title} 모델$`) }) })
    await pair.getByRole("link", { name: "자세히 보기", exact: true }).click()
    await expect.poll(pathname).toMatch(/^\/pairs\/regp-\d+$/)
    await page.getByRole("region", { name: "연결된 자산" }).getByRole("link").filter({ hasText: "AI Model" }).click()
    await expect.poll(pathname).toMatch(/^\/models\/reg-\d+$/)
    await expect(main.getByRole("heading", heading1(title))).toBeVisible()
  })
})

test("공25 등록 결과 화면의 조합 상세 단추 — 그 모델의 조합 상세", async ({ page, watch }) => {
  const { url, title } = need("probability")
  await page.goto(url)
  await page.getByRole("link", { name: "AI 학습 조합에서 보기", exact: true }).click()
  await finalCheck(watch, async () => {
    await expect.poll(() => new URL(page.url()).pathname).toMatch(/^\/pairs\/regp-\d+$/)
    await expect(page.locator("main").getByRole("heading", { level: 1 })).toContainText(title)
  })
})
