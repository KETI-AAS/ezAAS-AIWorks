// 끝난 학습(학14 · 학17)이 있어야 하는 것. 「--no-train」 에서는 빼야 해서 제목 끝에 [학습 뒤] 를 붙인다.
// 공08(도는 학습 취소)은 전처리한 화면이 있어야 해서 30-train-2-settings 에 있다.
import * as pages from "../lib/pages"
import { need } from "../lib/state"
import { expect, finalCheck, test } from "../lib/test"
import * as train from "../lib/train"

test("공06 알림 → 작업 누름 — 그 작업 화면이 열린다 [학습 뒤]", async ({ page, watch }) => {
  const job = need("trainRun").version
  await page.goto("/")
  const menu = page.getByRole("menu")
  await expect(async () => {
    if (!(await menu.isVisible())) await page.getByRole("button", { name: "알림", exact: true }).click({ timeout: 2_000 })
    await expect(menu).toBeVisible({ timeout: 2_000 })
  }).toPass()
  await menu.locator(`[data-testid="job-link"][data-job-id="train-${job}"]`).click()
  await finalCheck(watch, async () => {
    await expect.poll(() => new URL(page.url()).pathname).toBe(`/training/runs/${job}`)
    await expect(page.getByTestId("train-job-id")).toHaveText(String(job))
  })
})

test("공07 관리 · 상태 「실패」 거르기 — 실패만 남고, 없는 조합은 없다고 한다 [학습 뒤]", async ({ page, watch }) => {
  await page.goto("/admin")
  const queue = pages.jobQueue(page)
  const rows = queue.locator('[data-testid^="job-row-"]')
  const others = queue.locator('[data-testid^="job-row-"]:not([data-status="failed"])')
  // 거르기 전에 실패가 아닌 줄이 있어야 거른 것이 보인다.
  await expect(others.first()).toBeVisible()
  await pages.chooseInQueue(page, "작업 상태", "실패")
  await finalCheck(watch, async () => {
    // 읽는 중의 빈 표를 통과로 치지 않게, 화면의 셈이 「전부 실패」 가 될 때까지.
    await expect(queue.getByTestId("job-counts")).toHaveText(/^불러온 (\d+)건 중: 실패 \1( \(더 있음\))?$/)
    await expect(rows.first()).toBeVisible()
    await expect(others).toHaveCount(0)
    // 모델 등록 검사는 화면에서 취소할 수 없어 늘 빈 조합이다.
    await pages.chooseInQueue(page, "작업 종류", "모델 등록 검사")
    await pages.chooseInQueue(page, "작업 상태", "취소됨")
    await expect(queue.getByText("조건에 맞는 작업이 없습니다", { exact: true })).toBeVisible()
  })
})

test("공09 관리 저장소 · 버킷 보기 · 받기 — 받은 AASX 가 학습 결과의 것과 바이트까지 같다 [학습 뒤]", async ({ page, watch }) => {
  const run = need("trainRun")
  // 등록(학17) 전의 학습 결과 파일은 올린 사람에게만 보인다.
  need("trained")
  // 학습 결과 화면에는 AASX 받기가 없다(사람 12-29). 엔진은 그대로 만들므로 엔진이 주는 파일과 맞댄다.
  const engine = `/api/deploy-engine/train-runs/${run.version}`
  const report = await page.request.get(`${engine}/report`)
  expect(report.ok()).toBe(true)
  // 저장소의 줄을 찾는 데만 쓴다. 단언은 바이트로 한다.
  const objectId: number = (await report.json()).result.aasx_storage_object_id
  const made = await page.request.get(`${engine}/artifacts/aasx`)
  expect(made.ok()).toBe(true)
  const wanted = await made.body()

  await page.goto("/admin")
  const storage = pages.storageSection(page)
  const record = storage.getByRole("row").filter({ has: page.locator("td:first-child", { hasText: new RegExp(`^${objectId}$`) }) })
  await expect(record).toContainText(/학습 결과 \d+ AASX/)
  const [bucket, ...parts] = (await record.locator('span[title*="/"]').getAttribute("title"))!.split("/")
  const key = parts.join("/")

  await storage.getByRole("tab", { name: "RustFS 버킷" }).click()
  await storage.getByRole("button", { name: new RegExp(`^${bucket}\\s*[\\d,]+`) }).click()
  for (const folder of parts.slice(0, -1)) await storage.getByRole("button", { name: `${folder}/`, exact: true }).click()
  const file = storage.getByRole("row").filter({ has: page.locator(`span[title="${key}"]`) })
  const got = await train.downloadBytes(page, file.getByRole("link", { name: "내려받기" }))
  await finalCheck(watch, async () => {
    expect(wanted.length).toBeGreaterThan(0)
    expect(got.equals(wanted), "학습 결과의 AASX 와 같은 바이트").toBe(true)
  })
})
