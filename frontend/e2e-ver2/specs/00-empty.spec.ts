// 빈 상태 — 등록 전에 먼저 돈다.
import { expect, finalCheck, test } from "../lib/test"

const LISTS = ["/models", "/datasets", "/pairs"]

test("공01 목록 셋 — 셋 다 0개, 오류 글 없음", async ({ page, watch }) => {
  await finalCheck(watch, async () => {
    for (const path of LISTS) {
      await page.goto(path)
      await expect(page.locator("#result-count").filter({ visible: true }), path).toHaveText("0개 / 전체 0개")
      await expect(page.locator('main [role="alert"]').filter({ hasText: /\S/ }), path).toHaveCount(0)
    }
  })
})

test("공02 마이페이지 — 아직 시작한 학습이 없다", async ({ page, watch }) => {
  await page.goto("/my")
  await finalCheck(watch, () => expect(page.getByText("아직 시작한 학습이 없습니다.", { exact: true })).toBeVisible())
})

test("공03 빈 목록의 안내 — 조건을 빼라고 하지 않고 등록된 것이 없다고 말한다", async ({ page, watch }) => {
  const seen: { path: string; text: string }[] = []
  for (const path of LISTS) {
    await page.goto(path)
    await expect(page.locator("#result-count").filter({ visible: true })).toBeVisible()
    seen.push({ path, text: await page.locator("main").first().innerText() })
  }
  await finalCheck(watch, async () => {
    for (const { path, text } of seen) {
      expect(text, path).not.toContain("조건을 하나씩 빼 보거나")
      // 새 안내 글은 고치는 세션에게 받아 그대로 옮긴다(0371). 받기 전에는 뜻만 본다.
      expect(text, path).toMatch(/아직 등록된/)
    }
  })
})
