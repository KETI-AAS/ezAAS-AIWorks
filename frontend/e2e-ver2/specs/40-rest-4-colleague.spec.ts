// 동료가 쓴 코드에 걸린 시험. 표(lib/pending.ts)가 몸통에 닿기 전에 건너뛴다. 누를 것과 기대만 둔다.
import * as pages from "../lib/pages"
import { need } from "../lib/state"
import { expect, finalCheck, test } from "../lib/test"

const history = (page: Parameters<typeof pages.openList>[0]) => page.getByRole("list", { name: "내 학습 이력" }).getByRole("listitem")

test("공04 마이페이지 이력 — 새것부터, 상태가 실제 결과와 같다", async ({ page, watch }) => {
  const job = need("trainRun").version
  await page.goto("/my")
  await finalCheck(watch, async () => {
    // 목록이 뜨기 전의 빈 배열은 순서 단언을 그냥 통과한다.
    await expect(history(page).first()).toBeVisible()
    const jobs = (await history(page).getByRole("link", { name: /^학습 작업 \d+$/ }).allInnerTexts()).map((t) => Number(t.split(" ").pop()))
    expect(jobs).toEqual([...jobs].sort((a, b) => b - a))
    await expect(history(page).filter({ hasText: `학습 작업 ${job}` })).toContainText("완료")
  })
})

test("공05 이력에서 끝난 학습 누름 — 그 작업 화면", async ({ page, watch }) => {
  const job = need("trainRun").version
  await page.goto("/my")
  await history(page).getByRole("link", { name: `학습 작업 ${job}`, exact: true }).click()
  await finalCheck(watch, () => expect(page.getByTestId("train-job-id")).toHaveText(String(job)))
})

test("공13 준비 실패 모델의 목록 줄 · 상세 — 「추론 준비 안 됨」, 추론 단추 꺼짐", async ({ page, watch }) => {
  const { title, version } = need("crash")
  await page.goto("/models")
  const row = pages.card(page, title)
  await finalCheck(watch, async () => {
    await expect(row.getByText("추론 준비 안 됨", { exact: true })).toBeVisible()
    await expect(pages.action(row, "추론해보기")).toBeDisabled()
    await page.goto(`/models/reg-${version}`)
    await expect(page.locator("main").getByRole("button", { name: "추론하기", exact: true })).toBeDisabled()
  })
})

test("공19 찾기 → 상세 → 뒤로 — 찾기 말과 결과가 남는다", async ({ page, watch }) => {
  const { title } = need("probability")
  const total = await pages.openList(page, "/models")
  await pages.searchBox(page).fill(title)
  await pages.card(page, title).getByRole("link", { name: "자세히 보기", exact: true }).click()
  await page.waitForURL(/\/models\/reg-\d+$/)
  await page.goBack()
  await finalCheck(watch, async () => {
    await expect(pages.searchBox(page)).toHaveValue(title)
    await expect(pages.resultCount(page)).toHaveText(pages.countText(1, total))
  })
})

test("공20 이력을 띄워 둔 채 학습이 끝남 — 다시 열지 않아도 완료", async ({ page, watch }) => {
  const job = need("trainRun").version
  await page.goto("/my")
  const row = history(page).filter({ hasText: `학습 작업 ${job}` })
  // 띄울 때 아직 끝나지 않았어야 이 시험이 뜻을 가진다. 표에서 뗄 때는 도는 학습으로 바꾼다.
  await expect(row).toBeVisible()
  await expect(row).not.toContainText("완료")
  await finalCheck(watch, () => expect(row).toContainText("완료"))
})

test("공21 관리 요약 — 준비 실패 모델이 「검증 실패」 에 세어짐", async ({ page, watch }) => {
  need("crash")
  await page.goto("/admin")
  const count = page.getByText("추론 준비에 실패한 항목", { exact: true }).locator("xpath=preceding-sibling::span[1]")
  await finalCheck(watch, () => expect(count).toHaveText(/^[1-9]/))
})

test("공22 직접 등록한 모델 「내려받기」 — AASX 가 있다", async ({ page, watch }) => {
  await page.goto(`/models/reg-${need("probability").version}`)
  const dialog = await pages.openDownloads(page)
  await finalCheck(watch, () => expect(dialog.getByText(/\.aasx/).first()).toBeVisible())
})

test("공26 마이페이지의 탭 제목 — 제품 이름이 한 번만", async ({ page, watch }) => {
  await page.goto("/my")
  await finalCheck(watch, () => expect(page).toHaveTitle("마이페이지 · AI Works"))
})
