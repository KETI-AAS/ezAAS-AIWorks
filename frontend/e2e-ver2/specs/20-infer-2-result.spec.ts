// 결과 화면: 정답 비교 · 큰 추론 · 복사 · 양식 · 파일 이름.
import path from "node:path"

import { column, downloadOf, expectedOf, parseCsv, readDownloadCsv } from "../lib/csv"
import { TABLE } from "../lib/data"
import * as infer from "../lib/infer"
import { need } from "../lib/state"
import { expect, finalCheck, test } from "../lib/test"

const ANSWERS = [
  { title: "추06 정답과 비교 — 20줄 가운데 19줄 일치, 95%", file: TABLE.answers, matched: "19 / 20", ratio: "95%" },
  { title: "추07 정답과 비교 — 앞 셋의 정답을 뒤집으면 16줄 일치, 80%", file: TABLE.answersFlipped, matched: "16 / 20", ratio: "80%" },
]

for (const { title, file, matched, ratio } of ANSWERS)
  test(title, async ({ page, watch }) => {
    await infer.openInfer(page, need("probability").version)
    await infer.uploadCsv(page, file)
    await infer.runInfer(page, 20)
    const scores = page.locator('dl[aria-label="일치 지표"]')
    await finalCheck(watch, async () => {
      await expect(page.getByRole("heading", { name: "정답과 비교 (20줄)", exact: true })).toBeVisible()
      await expect(scores.getByText(matched, { exact: true })).toBeVisible()
      await expect(scores.getByText(ratio, { exact: true })).toBeVisible()
    })
  })

test("추25 분류 결과 — 평균 대신 값마다 개수, 받은 CSV 의 판정을 센 것과 같다", async ({ page, watch }) => {
  // 값마다 개수는 답 하나만 내는 모델에서 나온다. 판정과 확률을 함께 내는 모델에는 없다.
  await infer.openInfer(page, need("normal").version)
  await infer.uploadCsv(page, TABLE.answers)
  await infer.runInfer(page, 20)
  const counts = page.locator('dl[aria-label="값마다 개수"]')
  await finalCheck(watch, async () => {
    const got = column(await infer.downloadResult(page), "예측 machine_failure").map(Number)
    const count = (label: number) => got.filter((v) => v === label).length
    expect(count(0) + count(1)).toBe(20)
    expect(Math.min(count(0), count(1)), "두 값이 다 나와야 센 것을 가른다").toBeGreaterThan(0)
    for (const label of [0, 1])
      await expect(counts.locator("div").filter({ has: page.getByText(`예측 ${label}`, { exact: true }) }).getByRole("definition")).toHaveText(`${count(label)}개`)
    await expect(page.locator('dl[aria-label="요약"]')).toHaveCount(0)
  })
})

test("추08 큰 추론 — 1만 줄 결과 CSV 가 빈 예측 없이 기대 답과 같다", async ({ page, watch }) => {
  await infer.openInfer(page, need("probability").version)
  await infer.uploadCsv(page, TABLE.inBig)
  await expect(infer.inputCard(page).getByText(/큰 추론으로 넘어가요$/)).toBeVisible()
  await infer.runInfer(page, 10_000)
  await finalCheck(watch, async () => {
    const csv = await infer.downloadResult(page)
    expect(csv.rows.length).toBe(10_000)
    infer.expectPredictions(csv, expectedOf("in-big10000"))
  })
})

test("추09 결과 복사 — 「복사했어요」, 클립보드에 제목과 결과 줄", async ({ page, context, watch }) => {
  await infer.openInfer(page, need("probability").version)
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin })
  await infer.uploadCsv(page, TABLE.inRef)
  await infer.runInfer(page, 5)
  await page.getByRole("button", { name: "결과 복사" }).click()
  await finalCheck(watch, async () => {
    await expect(page.getByText("복사했어요", { exact: true })).toBeVisible()
    // 줄 끝이 CRLF 라 줄바꿈으로 자르지 않고 CSV 로 읽는다.
    const copied = parseCsv(await page.evaluate(() => navigator.clipboard.readText()))
    expect(copied.headers).toContain("예측 machine_failure")
    expect(copied.rows.length, "제목 아래 줄 수").toBe(5)
  })
})

test("추10 CSV 양식 받기 — 제목이 모델 입력 여섯과 순서까지 같다", async ({ page, watch }) => {
  await infer.openInfer(page, need("probability").version)
  await page.getByRole("tab", { name: "CSV", exact: true }).click()
  const download = await downloadOf(page, () => page.getByRole("button", { name: "CSV 양식 받기" }).click())
  await finalCheck(watch, async () => {
    const names = infer.inRefCsv().headers
    expect(names).toHaveLength(6)
    expect((await readDownloadCsv(download)).headers).toEqual(names)
  })
})

test("추17 CSV 추론 — 긴 한글 파일 이름이 끝까지 보인다", async ({ page, watch }) => {
  await infer.openInfer(page, need("probability").version)
  await infer.uploadCsv(page, TABLE.longName)
  const name = infer.inputCard(page).getByText(path.basename(TABLE.longName), { exact: true })
  await finalCheck(watch, async () => {
    await expect(name).toBeVisible()
    // 잘린 글도 「보임」 으로 통과하므로 말줄임과 칸 밖 넘침을 따로 본다.
    expect(await name.evaluate((el) => getComputedStyle(el).textOverflow)).not.toBe("ellipsis")
    const [text, card] = await Promise.all([name.boundingBox(), infer.inputCard(page).boundingBox()])
    expect(text!.x + text!.width).toBeLessThanOrEqual(card!.x + card!.width)
  })
})
