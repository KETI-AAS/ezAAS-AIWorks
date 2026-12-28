// 모든 시험이 쓰는 test: 콘솔 오류 · 실패 때 화면 글 · 마지막 단언(고침 대기 표시 포함).
import { expect, test as base, type Page, type TestInfo } from "@playwright/test"

import { expectFailureFromHere, skipReason } from "./pending"
import { openForm, type Form } from "./register"
import { watchPage, type Watch } from "./watch"

export async function keepScreen(page: Page, info: TestInfo) {
  if (info.status === info.expectedStatus) return
  const text = await page.locator("main").first().innerText({ timeout: 5_000 }).catch((e: Error) => `화면 글을 못 읽음: ${e.message}`)
  await info.attach("화면 글", { body: text, contentType: "text/plain" })
  const shot = await page.screenshot({ fullPage: true, timeout: 10_000 }).catch(() => null)
  if (shot) await info.attach("화면", { body: shot, contentType: "image/png" })
}

type TestFixtures = { colleague: void; watch: Watch; form: Form }
type WorkerFixtures = { sharedForm: Form }

export const test = base.extend<TestFixtures, WorkerFixtures>({
  // 화면을 열기 전에 건너뛴다.
  colleague: [
    async ({}, use, info) => {
      const reason = skipReason(info.title)
      info.skip(Boolean(reason), reason)
      await use()
    },
    { auto: true },
  ],
  watch: [
    async ({ page, colleague: _ }, use, info) => {
      const watch = watchPage(page)
      await use(watch)
      if (!info.titlePath.some((t) => t.includes("한 화면"))) await keepScreen(page, info)
    },
    { auto: true },
  ],
  // 2단계를 한 번 열어 두고 파일만 바꿔 고른다. 시험이 실패하면 일꾼이 새로 떠 화면도 새로 연다.
  sharedForm: [
    async ({ browser }, use, info) => {
      const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport })
      const page = await context.newPage()
      const watch = watchPage(page)
      await use(await openForm(page, watch))
      await context.close()
    },
    { scope: "worker", timeout: 120_000 },
  ],
  form: async ({ sharedForm }, use, info) => {
    sharedForm.watch.clear()
    await use(sharedForm)
    await keepScreen(sharedForm.page, info)
  },
})

/**
 * 시험의 마지막 단언. 고침 대기 시험은 콘솔 오류를 먼저 보고 나서 표시를 붙인다 —
 * 콘솔 오류가 「예상한 실패」 에 숨지 않게.
 */
export async function finalCheck(watch: Watch, assertion: () => Promise<void>) {
  expect(watch.errors(), "콘솔 오류").toEqual([])
  const pending = expectFailureFromHere()
  await assertion()
  if (!pending) expect(watch.errors(), "콘솔 오류").toEqual([])
}

export { expect }
