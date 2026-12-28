// 등록 4단계(결과) 기다리기와 실패 안내 칸.
import { expect, type Page } from "@playwright/test"

export const PREP_WAIT_MS = 180_000

export const headline = (page: Page) => page.getByTestId("prep-job-text")
export const failureCard = (page: Page) => page.getByRole("region", { name: "멈춘 곳과 할 일" })
export const failureValue = (page: Page, label: "멈춘 단계" | "문제가 된 것" | "할 일") =>
  failureCard(page).locator(`dt:text-is("${label}") + dd`)

/** 「등록하기」 뒤 결과 주소까지. 판 번호를 돌려준다. */
export async function waitResultPage(page: Page): Promise<number> {
  await page.waitForURL(/\/register\/result\/\d+$/, { timeout: 120_000 })
  return Number(page.url().split("/").pop())
}

/** 준비가 끝날 때까지(성공 ok · 실패 err). 반대쪽으로 끝나면 바로 빨갛게. */
export async function waitPrep(page: Page, want: "ok" | "err") {
  await expect(headline(page)).toHaveAttribute("data-tone", /^(ok|err)$/, { timeout: PREP_WAIT_MS })
  await expect(headline(page)).toHaveAttribute("data-tone", want)
}
