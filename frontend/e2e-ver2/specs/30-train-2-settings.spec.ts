// 전처리 한 번(학10)으로 만든 화면을 이어 쓴다. 6단계는 화면이 들고 있는 전처리 결과가 있어야 열린다.
// 순서가 뜻이 있다: 10 → 11 → 12 → 13 → 공08 → 26 → 29 → 14(화면을 떠나므로 마지막).
// 공08 은 관리 화면의 시험이지만 도는 학습이 있어야 해서, 전처리를 다시 돌리지 않고 여기 둔다.
import type { BrowserContext, Page } from "@playwright/test"
import fs from "node:fs"

import { column, parseCsv, type Csv } from "../lib/csv"
import { TABLE } from "../lib/data"
import { need, save } from "../lib/state"
import { expect, finalCheck, keepScreen, test } from "../lib/test"
import * as train from "../lib/train"
import { watchPage, type Watch } from "../lib/watch"

const LONG_ITERATIONS = "10000"

function expectSameTable(got: Csv, original: Csv) {
  expect(got.headers).toEqual(original.headers)
  expect(got.rows.length, "줄 수").toBe(original.rows.length)
  for (const name of original.headers) {
    const values = column(got, name)
    // 빈 칸은 수로 바꾸면 0 이 된다.
    expect(values.filter((v) => v.trim() === "").length, `빈 「${name}」`).toBe(0)
    expect(values.map(Number), name).toEqual(column(original, name).map(Number))
  }
}

test.describe("학습 설정 — 한 화면", () => {
  let context: BrowserContext
  let page: Page
  let watch: Watch
  // 일꾼이 새로 뜨면 비어, 뒤 시험이 전처리를 다시 돌리지 않고 준비 실패로 드러난다.
  let prepared = false

  const requirePrepared = () => {
    if (!prepared) throw new Error("준비 실패: 학10 의 전처리를 마친 화면이 없다")
  }

  test.beforeAll(async ({ browser }, info) => {
    context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport })
    page = await context.newPage()
    watch = watchPage(page)
  })
  test.beforeEach(() => watch.clear())
  test.afterEach(async ({}, info) => keepScreen(page, info))
  test.afterAll(async () => context?.close())

  test("학10 전처리 끝까지 — 1만 줄 7열, 받은 CSV 의 값이 원본과 같다", async () => {
    test.setTimeout(train.PREPROCESS_WAIT_MS + 2 * train.ANALYZE_WAIT_MS)
    const generated = train.watchPosts(page, train.GENERATE_POST)
    await train.preprocess(page, need("normal").version, TABLE.training)
    // 학06 의 「0 건」 이 헛돌지 않게, 같은 정규식이 실제 요청을 잡는 것을 본다.
    expect(generated).toHaveLength(1)
    const file = await train.downloadBytes(page, page.getByRole("link", { name: "데이터 다운로드" }))
    await finalCheck(watch, async () => {
      const summary = page.getByRole("region", { name: "전처리 결과 요약" })
      await expect(summary).toContainText("10,000")
      await expect(summary).toContainText("행 × 7 컬럼")
      expectSameTable(parseCsv(file.toString("utf8")), parseCsv(fs.readFileSync(TABLE.training, "utf8")))
    })
    await train.toSettings(page)
    prepared = true
  })

  test("학11 설정에 반복 0회 — 범위를 알리고 학습을 시작하지 않는다", async () => {
    requirePrepared()
    const iterations = page.getByTestId("train-param-iterations")
    const before = await iterations.inputValue()
    await train.fillIterations(page, "0")
    const sent = train.watchPosts(page, train.TRAIN_POST)
    await train.startButton(page).click()
    await finalCheck(watch, async () => {
      await expect(page.getByText("iterations: 1 이상 10000 이하 이어야 합니다.", { exact: true })).toBeVisible()
      expect(sent).toEqual([])
    })
    await iterations.fill(before)
  })

  test("학12 비율 합이 틀림 — 합은 1 이어야 한다고 알린다", async () => {
    requirePrepared()
    const ratio = page.getByTestId("train-ratio-train")
    const before = await ratio.inputValue()
    await ratio.fill("0.8")
    const sent = train.watchPosts(page, train.TRAIN_POST)
    await train.startButton(page).click()
    await finalCheck(watch, async () => {
      await expect(page.getByText("학습 · 검증 · 시험 비율의 합은 1 이어야 합니다.", { exact: true })).toBeVisible()
      expect(sent).toEqual([])
    })
    await ratio.fill(before)
  })

  test("학13 「학습 시작」(1만 회) → 「취소」 → 「학습 취소」 — 취소됨", async () => {
    requirePrepared()
    await train.backToSettings(page)
    await train.fillIterations(page, LONG_ITERATIONS)
    const sent = train.watchPosts(page, train.TRAIN_POST)
    await train.startTraining(page)
    // 학11 · 12 의 「0 건」 이 헛돌지 않게.
    expect(sent).toHaveLength(1)
    await train.cancelTraining(page)
    await finalCheck(watch, () => expect(train.trainState(page)).toHaveText("취소됨", { timeout: train.ENGINE_WAIT_MS }))
  })

  test("공08 관리에서 도는 학습 「작업 취소」 — 확인 창, 취소를 요청하고 취소됨 [학습 뒤]", async () => {
    requirePrepared()
    // 이 화면을 옮기면 전처리 결과가 사라진다. 관리 화면은 새 탭에서 연다.
    const admin = await context.newPage()
    const adminWatch = watchPage(admin)
    await admin.goto("/admin")
    await train.backToSettings(page)
    await train.fillIterations(page, LONG_ITERATIONS)
    const job = await train.startTraining(page)
    await admin.bringToFront()
    const row = admin.getByTestId(`job-row-train-${job}`)
    await row.getByRole("button", { name: "취소", exact: true }).click()
    const dialog = admin.getByRole("dialog")
    await expect(dialog).toContainText(`이 학습 작업(${job}번)을 취소할까요?`)
    await dialog.getByRole("button", { name: "작업 취소", exact: true }).click()
    await finalCheck(watch, async () => {
      await expect(admin.getByText(`학습 작업 ${job}번 취소를 요청했습니다`, { exact: true })).toBeVisible()
      await expect(row).toHaveAttribute("data-status", "canceled", { timeout: train.ENGINE_WAIT_MS })
      await expect(row.getByRole("cell").nth(2)).toContainText("취소됨")
      expect(adminWatch.errors(), "관리 화면의 콘솔 오류").toEqual([])
    })
    await admin.close()
    await page.bringToFront()
    await expect(train.trainState(page)).toHaveText("취소됨", { timeout: train.ENGINE_WAIT_MS })
  })

  test("학26 학습 화면 「취소」 → 「계속 진행」 — 한 번 묻고 학습은 계속된다", async () => {
    requirePrepared()
    await train.backToSettings(page)
    await train.fillIterations(page, LONG_ITERATIONS)
    await train.startTraining(page)
    await page.getByTestId("train-cancel").click()
    await finalCheck(watch, async () => {
      await train.cancelDialog(page).getByRole("button", { name: "계속 진행", exact: true }).click()
      await expect(train.cancelDialog(page)).toHaveCount(0)
      await expect(train.trainState(page)).toHaveText(/^(대기 중|시작하는 중|실행 중)/)
    })
    // 다음 시험이 이 1만 회를 기다리지 않게 멈춘다.
    await train.cancelTraining(page)
    await expect(train.trainState(page)).toHaveText("취소됨", { timeout: train.ENGINE_WAIT_MS })
  })

  test("학29 기준에 못 미친 학습 — 판정 줄 없이 등록 자리가 막힌 까닭을 말한다", async () => {
    requirePrepared()
    test.setTimeout(train.TRAIN_WAIT_MS + 3 * train.ENGINE_WAIT_MS)
    await train.backToSettings(page)
    await train.withThreshold(page, "accuracy", 0.999)
    const sent = page.waitForRequest((r) => r.method() === "POST" && train.TRAIN_POST.test(new URL(r.url()).pathname))
    await train.startTraining(page)
    await page.unrouteAll()
    expect((await (await sent).response())?.ok(), "엔진이 기준을 받았다").toBe(true)
    await expect(train.trainState(page)).toHaveText(/^(완료|실패|취소됨)$/, { timeout: train.TRAIN_WAIT_MS })
    await finalCheck(watch, async () => {
      await expect(page.getByTestId("train-register-off-reason")).toHaveText("합격 기준 미달이라 등록하지 않았습니다. 묶음은 받을 수 있습니다")
      await expect(page.getByTestId("train-register")).toBeDisabled()
    })
  })

  test("학14 학습 중 메뉴 → 「이동」 → 작업 주소로 다시 열기 — 같은 작업이 끝까지 간다", async () => {
    requirePrepared()
    test.setTimeout(2 * train.TRAIN_WAIT_MS + 3 * train.ENGINE_WAIT_MS)
    // 앞 작업이 끝난 뒤에 시작한다.
    await expect(train.trainState(page)).toHaveText(/^(취소됨|완료|실패)$/, { timeout: train.TRAIN_WAIT_MS })
    await train.backToSettings(page)
    const job = await train.startTraining(page)
    await expect(train.trainState(page)).toHaveText(/^(대기 중|시작하는 중|실행 중)/)
    await train.leaveByMenu(page)
    await expect(train.leaveDialog(page).getByRole("heading", { name: "다른 화면으로 이동", exact: true })).toBeVisible()
    await expect(train.leaveDialog(page)).toContainText("이동할까요?")
    await train.leaveDialog(page).getByRole("button", { name: "이동", exact: true }).click()
    await page.waitForURL(/\/pairs$/)
    const url = `/training/runs/${job}`
    await page.goto(url)
    await finalCheck(watch, async () => {
      await expect(page.getByTestId("train-job-id")).toHaveText(String(job))
      await expect(train.trainState(page)).toHaveText("완료", { timeout: train.TRAIN_WAIT_MS })
    })
    save("trainRun", { version: job, title: `학습 작업 ${job}`, url })
  })
})
