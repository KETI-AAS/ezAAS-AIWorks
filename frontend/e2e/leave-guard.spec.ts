import { expect, test, type Page } from "@playwright/test"

// 떠나기 지킴이 사람의 이동을 끊지 않는지(0174). 서버는 next start 만 필요하다 — 엔진 잡 목록(/api/admin/jobs)은 page.route 로 흉내 낸다(가짜 응답).
// 앞에서 새로고침 · 「머무르기」 를 하지 않는다: 새로고침을 먼저 하면 지킴 칸의 처지가 달라져, 첫 「이동」 이 안 먹던 것을 못 본다.
const job = (status: "running" | "succeeded") => ({
  kind: "train", job_id: 5, status, processed: status === "running" ? 1 : 4, total: 4, cancel_requested: false, error: null,
  created_at: new Date().toISOString(), started_at: new Date().toISOString(), finished_at: status === "running" ? null : new Date().toISOString(),
  queue_position: null, user_id: 1, ai_model_version_id: 3,
})

async function fakeJob(page: Page) {
  const state = { status: "running" as "running" | "succeeded" }
  await page.route("**/api/admin/jobs*", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [job(state.status)], next_before: null }) }),
  )
  return state
}

test("진행 중에 메뉴 링크 → 「이동」 이 첫 번째에 옮긴다 (가짜 응답)", async ({ page }) => {
  await fakeJob(page)
  await page.goto("/models")
  await expect(page.getByTestId("activity-chip")).toBeVisible()
  await page.getByTestId("main-nav").getByRole("link", { name: "내 데이터로 학습" }).click()
  await page.getByTestId("leave-dialog").getByRole("button", { name: "이동" }).click()
  await expect(page).toHaveURL(/\/training$/)
})

test("떠나는 중에 일이 끝나도 가려던 화면에 닿는다 (가짜 응답)", async ({ page }) => {
  page.on("dialog", (d) => void d.accept()) // 진행 중 주소 이동의 브라우저 경고(beforeunload)
  const state = await fakeJob(page)
  await page.goto("/models")
  await expect(page.getByTestId("activity-chip")).toBeVisible()
  await page.getByRole("heading", { level: 1 }).click() // 사람이 한 번 만진 화면이어야 브라우저 경고가 뜬다 — 아무 일도 안 하는 제목을 누른다
  await expect(page.getByTestId("leave-dialog")).toHaveCount(0)

  // 겹침을 만든다: 가려는 문서의 응답을 붙들어 둔 채 일을 끝내고, 화면이 끝남을 안 뒤에 응답을 보낸다.
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route((u) => u.pathname === "/training", async (r) => {
    await held
    await r.continue().catch(() => undefined) // 이동이 이미 끊겼으면 이어 보낼 요청이 없다 — 판정은 아래 goto 가 한다
  })
  // 이동이 걸려 있는 동안에는 화면을 되물을 수 없어(locator 가 이동을 기다린다), 화면이 끝남을 안 순간(칩이 사라짐)을 화면이 스스로 알리게 한다.
  const knows = page.waitForEvent("console", { predicate: (m) => m.text() === "leave-guard:chip-gone" })
  await page.evaluate(() => {
    new MutationObserver((_, observer) => {
      if (document.querySelector('[data-testid="activity-chip"]')) return
      console.log("leave-guard:chip-gone")
      observer.disconnect()
    }).observe(document.body, { childList: true, subtree: true })
  })
  const left = page.goto("/training")
  state.status = "succeeded"
  await knows
  release()
  await left
  await expect(page).toHaveURL(/\/training$/)
})
