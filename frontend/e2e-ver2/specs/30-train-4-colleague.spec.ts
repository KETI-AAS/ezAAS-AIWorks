// 동료가 쓴 코드에 걸린 학습 시험. 표(lib/pending.ts)가 몸통에 닿기 전에 건너뛴다. 누를 것과 기대만 둔다.
import { BAD, TABLE } from "../lib/data"
import { need } from "../lib/state"
import { expect, finalCheck, test } from "../lib/test"
import * as train from "../lib/train"

async function toValidationWith(page: Parameters<typeof train.upload>[0], file: string) {
  await train.upload(page, need("normal").version, file)
  await train.toMapping(page)
  await train.toValidation(page)
}

test("학20 전처리 중 새로 고침 — 하던 전처리가 이어 보인다", async ({ page, watch }) => {
  await toValidationWith(page, TABLE.training)
  await train.confirmButton(page).click()
  await expect(page.getByText("전처리 진행 중", { exact: true })).toBeVisible()
  await page.reload()
  await finalCheck(watch, () => expect(page.getByText("전처리 진행 중", { exact: true })).toBeVisible())
})

test("학21 답 열 없는 CSV 의 4단계 — 누르기 전에 단추가 꺼져 있다", async ({ page, watch }) => {
  await toValidationWith(page, BAD.noTarget)
  await finalCheck(watch, () => expect(train.confirmButton(page)).toBeDisabled())
})

test("학22 빈 파일 · 제목만 — 자료가 없다고 알리고 다음이 꺼진다", async ({ page, watch }) => {
  for (const file of [BAD.empty, BAD.headerOnly]) {
    await train.openUpload(page, need("normal").version)
    await train.sendFile(page, file)
    await finalCheck(watch, async () => {
      await expect(train.alertIn(page)).toContainText("자료가 없", { timeout: train.ANALYZE_WAIT_MS })
      await expect(train.toMappingButton(page)).toBeDisabled()
    })
  }
})

test("학23 5줄 CSV — 줄이 적다고 학습 시작 전에 알린다", async ({ page, watch }) => {
  await train.upload(page, need("normal").version, BAD.fiveRows)
  await finalCheck(watch, () => expect(page.locator("main").getByText("줄이 적")).toBeVisible())
})

test("학24 글 · 빈칸이 섞인 300줄 — 전처리 전에 줄 · 칸을 알린다", async ({ page, watch }) => {
  await toValidationWith(page, TABLE.textAndBlankTrain)
  await finalCheck(watch, () => expect(page.locator("main").getByText(/\d+번째 줄/).first()).toBeVisible())
})

test("학25 학습 중 떠났다 브라우저 뒤로 — 하던 작업이 보인다", async ({ page, watch }) => {
  await train.preprocess(page, need("normal").version, TABLE.training)
  await train.toSettings(page)
  await train.fillSettings(page, { threshold: "0.5" })
  const job = await train.startTraining(page)
  await train.leaveByMenu(page)
  await train.leaveDialog(page).getByRole("button", { name: "이동", exact: true }).click()
  await page.waitForURL(/\/pairs$/)
  await page.goBack()
  await finalCheck(watch, () => expect(page.getByTestId("train-job-id")).toHaveText(String(job)))
})
