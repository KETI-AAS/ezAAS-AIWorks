// 목록 · 상세 · 관리 화면 조작(공04 ~ 25). 학습 · 추론 · 등록 화면 조작은 각자의 lib 에 있다.
import { expect, type Locator, type Page } from "@playwright/test"

export const NOT_FOUND_TITLE = "페이지를 찾을 수 없습니다"

export const searchBox = (page: Page) => page.getByPlaceholder("모델명, 데이터셋명 또는 키워드 검색")
export const resultCount = (page: Page) => page.locator("#result-count").filter({ visible: true })
export const countText = (shown: number, total: number) => `${shown}개 / 전체 ${total}개`
export const cardTitles = (page: Page) => page.locator("main article h2")
export const card = (page: Page, title: string | RegExp) =>
  page.getByRole("article").filter({ has: page.getByRole("heading", { level: 2, name: title, exact: true }) })

/** 링크를 단추로 그린 것은 역할이 button 이 된다. */
export const action = (scope: Page | Locator, name: string) =>
  scope.getByRole("link", { name, exact: true }).or(scope.getByRole("button", { name, exact: true }))

/** 목록을 열고 화면이 입력을 받을 때까지 기다린다. 그 전에 친 값 · 누른 칸은 사라진다. 전체 수를 돌려준다. */
export async function openList(page: Page, path: "/models" | "/pairs"): Promise<number> {
  await page.goto(path)
  const applied = page.getByRole("list", { name: "적용한 조건" })
  await expect(async () => {
    await searchBox(page).fill("")
    await searchBox(page).fill("준비 확인")
    await expect(applied).toBeVisible({ timeout: 1_000 })
  }).toPass()
  await searchBox(page).fill("")
  await expect(applied).toHaveCount(0)
  const total = Number((await resultCount(page).innerText()).match(/전체 (\d+)개/)![1])
  expect(total, `${path} 의 전체 수`).toBeGreaterThan(0)
  return total
}

/** 「더 보기」 를 끝까지 누른다. */
export async function showAll(page: Page) {
  const more = page.getByRole("button", { name: /개 더 보기/ })
  while (await more.isVisible()) await more.click()
}

/** 상세 화면의 「내려받기」 창. 화면이 누름을 받기 전의 클릭은 사라진다. */
export async function openDownloads(page: Page): Promise<Locator> {
  const dialog = page.getByRole("dialog")
  await expect(async () => {
    if (!(await dialog.isVisible())) await page.locator("main").getByRole("button", { name: "내려받기", exact: true }).click({ timeout: 2_000 })
    await expect(dialog).toBeVisible({ timeout: 2_000 })
  }).toPass()
  return dialog
}

export const jobQueue = (page: Page) => page.getByTestId("job-queue")

export async function chooseInQueue(page: Page, label: "작업 종류" | "작업 상태", option: string) {
  await jobQueue(page).getByLabel(label).click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

export const storageSection = (page: Page) =>
  page.locator("section").filter({ has: page.getByRole("heading", { name: "저장소 (RustFS)" }) }).last()
