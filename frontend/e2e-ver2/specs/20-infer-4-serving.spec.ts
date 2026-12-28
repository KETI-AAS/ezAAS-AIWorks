// 모델 켜기 · 끄기. 순서가 뜻이 있다: 추21(켜진 채) → 추18(끄기) → 추24(정상 모델) → 추22(꺼진 확률 모델을 켜는 중).
import { column, expectedOf } from "../lib/csv"
import { TABLE } from "../lib/data"
import * as infer from "../lib/infer"
import { need } from "../lib/state"
import { expect, finalCheck, test } from "../lib/test"

test("추21 「CSV로 여러 줄 추론」 · 새로 고침 뒤에도 「모델 끄기」 가 남는다", async ({ page, watch }) => {
  await infer.openInfer(page, need("probability").version)
  await infer.fillRow(page, 1)
  await infer.runInfer(page, 1)
  await expect(infer.offButton(page)).toBeVisible()
  await page.getByRole("button", { name: "CSV로 여러 줄 추론" }).click()
  await finalCheck(watch, async () => {
    await expect(infer.offButton(page)).toBeVisible()
    await page.reload()
    await expect(infer.offButton(page)).toBeVisible()
  })
})

test("추18 「모델 끄기」 — 30초 안에 「꺼짐」", async ({ page, watch }) => {
  await infer.openInfer(page, need("probability").version)
  await infer.fillRow(page, 1)
  await infer.runInfer(page, 1)
  await infer.offButton(page).click()
  // 꺼진 데서 켰으면 첫 줄에도 「꺼짐」 이 있다. 마지막 줄을 본다.
  const last = page.getByRole("list", { name: "상태 기록" }).getByRole("listitem").last()
  await finalCheck(watch, async () => {
    await expect(last).toHaveText(/^꺼짐/, { timeout: infer.SLEEP_LIMIT_MS })
    await expect(infer.offButton(page)).toHaveCount(0)
  })
})

test("추24 판정만 내는 모델의 CSV 추론 — 결과 CSV 받기, 판정이 기대 답과 같다", async ({ page, watch }) => {
  await infer.openInfer(page, need("normal").version)
  await infer.uploadCsv(page, TABLE.inRef)
  await infer.runInfer(page, 5)
  await finalCheck(watch, async () => {
    const csv = await infer.downloadResult(page)
    expect(column(csv, "예측 machine_failure")).toHaveLength(5)
    expect(infer.filled(csv, "예측 machine_failure").map(Number)).toEqual(expectedOf("in-ref").map((e) => e.label))
  })
})

test("추22 켜는 중 새로 고침 — 「모델을 켜는 중이에요」, 켜지면 「모델 끄기」", async ({ page, watch }) => {
  await infer.openInfer(page, need("probability").version)
  await infer.fillRow(page, 1)
  // 켜기 요청이 받아들여진 뒤에 새로 고친다. 모델이 켜져 있었으면 요청이 없어 여기서 빨갛다.
  const woke = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/wake"))
  await infer.runButton(page).click()
  expect((await woke).ok(), "켜기 요청").toBe(true)
  await page.reload()
  await finalCheck(watch, async () => {
    await expect(page.getByText("모델을 켜는 중이에요", { exact: true })).toBeVisible()
    await expect(infer.offButton(page)).toBeVisible({ timeout: infer.INFER_WAIT_MS })
  })
})
