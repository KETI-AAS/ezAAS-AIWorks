// 학14 가 끝낸 작업(상태 파일)의 결과 · 받기 · 등록, 그 모델로 다시 학습(학19).
import type { Page } from "@playwright/test"
import fs from "node:fs"

import { TABLE } from "../lib/data"
import * as infer from "../lib/infer"
import { waitPrep } from "../lib/result"
import { need, save } from "../lib/state"
import { expect, finalCheck, test } from "../lib/test"
import * as train from "../lib/train"

// 견본의 고장 아닌 줄이 0.966 이라, 그보다 낮은 점수는 아무것도 배우지 않은 것과 같다. 검수 기록은 0.989.
const SCORE_MIN = 0.975
const SCORE_MAX = 1
const HARD_THRESHOLD = 0.999
const BUNDLE_ROWS = 20

async function openRun(page: Page) {
  const run = need("trainRun")
  await page.goto(run.url)
  await expect(page.getByTestId("train-job-id")).toHaveText(String(run.version))
  await expect(train.trainState(page)).toHaveText("완료")
  await expect(train.summaryCells(page).first()).toBeVisible()
}

const bundleOf = async (page: Page) => train.unzip(await train.downloadBytes(page, page.getByTestId("train-artifact-bundle")))

function entry(files: Map<string, Buffer>, name: string): Buffer {
  const got = files.get(name)
  if (!got) throw new Error(`묶음에 ${name} 이 없다: ${[...files.keys()].join(" · ")}`)
  return got
}

test("학15 결과 화면 — 완료, 요약은 지표 셋 · 데이터 · 시간뿐이고 정확도가 정한 범위, 결과 분석", async ({ page, watch }) => {
  await openRun(page)
  await page.getByTestId("train-analysis").locator("summary").click()
  await finalCheck(watch, async () => {
    await expect(page.getByRole("list", { name: "변수 중요도" })).toBeVisible()
    await expect(train.summaryCells(page)).toHaveCount(5)
    const result = page.getByTestId("train-result-slot")
    // 합격 판정 줄과 엔진 칸 표는 사용자 화면에 없다(사람 12-29).
    await expect(result).not.toContainText("합격")
    await expect(result.getByRole("table")).toHaveCount(0)
    const value = Number(await page.getByTestId("train-summary-metric-accuracy").getAttribute("title"))
    expect(value).toBeGreaterThanOrEqual(SCORE_MIN)
    expect(value).toBeLessThanOrEqual(SCORE_MAX)
  })
})

test("학16 모델 · 묶음 받기 — 둘 다 받아지고 묶음에 실행 파일 · 모델 · 기준 답, AASX 받기는 없음", async ({ page, watch }) => {
  await openRun(page)
  const model = await train.downloadBytes(page, page.getByTestId("train-download"))
  const bundle = await bundleOf(page)
  await finalCheck(watch, async () => {
    for (const name of ["entry.py", "reference/input.json", "reference/output.json"]) expect(entry(bundle, name).length).toBeGreaterThan(0)
    const inside = [...bundle.keys()].filter((name) => name.startsWith("model/"))
    expect(inside).toHaveLength(1)
    expect(model.length).toBeGreaterThan(0)
    expect(entry(bundle, inside[0]).equals(model), "받은 모델 파일 = 묶음 안의 모델").toBe(true)
    await expect(page.getByTestId("train-result-slot")).not.toContainText("AASX")
  })
})

test("학27 결과 등록 이름 — 같은 이름은 알리기만, 100자를 넘으면 「등록」 꺼짐", async ({ page, watch }) => {
  const { title } = need("normal")
  await openRun(page)
  const [name, button] = [page.getByTestId("train-register-name"), page.getByTestId("train-register")]
  await expect(name).toBeEnabled()
  await name.fill(title)
  await finalCheck(watch, async () => {
    await expect(page.getByTestId("train-register-same-name")).toHaveText("같은 이름의 모델이 이미 있어요. 그대로 등록하면 목록에서 둘을 구분하기 어려워요.")
    await expect(button).toBeEnabled()
    await name.fill("가".repeat(101))
    await expect(page.getByText("이름은 100자 이내로 적어 주세요.", { exact: true })).toBeVisible()
    await expect(button).toBeDisabled()
    await name.fill("가".repeat(100))
    await expect(button).toBeEnabled()
  })
})

test("학17 결과 「등록」 → 그 모델로 추론 — 묶음의 견본 20줄이 기대 답과 같다", async ({ page, watch }, info) => {
  test.setTimeout(train.TRAIN_WAIT_MS + infer.INFER_WAIT_MS)
  await openRun(page)
  const bundle = await bundleOf(page)
  const given: Record<string, number>[] = JSON.parse(entry(bundle, "reference/input.json").toString("utf8"))
  const want: Record<string, number>[] = JSON.parse(entry(bundle, "reference/output.json").toString("utf8"))
  expect(given).toHaveLength(BUNDLE_ROWS)
  expect(want).toHaveLength(BUNDLE_ROWS)
  const names = Object.keys(given[0])
  const file = info.outputPath("bundle-reference.csv")
  fs.writeFileSync(file, [names, ...given.map((row) => names.map((n) => String(row[n])))].map((r) => r.join(",")).join("\n"))

  await page.getByTestId("train-register").click()
  const done = page.getByTestId("train-registered")
  await expect(done).toContainText("등록했습니다", { timeout: train.ENGINE_WAIT_MS })
  const version = Number((await done.innerText()).match(/모델 버전 (\d+)/)![1])
  // 등록 직후에는 추론 준비가 돌고 있다.
  await page.goto(`/register/result/${version}`)
  await waitPrep(page, "ok")
  await infer.openInfer(page, version)
  await infer.uploadCsv(page, file)
  await infer.runInfer(page, BUNDLE_ROWS)
  await finalCheck(watch, async () => {
    const got = await infer.downloadResult(page)
    expect(got.rows.length, "줄 수").toBe(BUNDLE_ROWS)
    for (const key of Object.keys(want[0]))
      expect(infer.filled(got, `예측 ${key}`).map(Number), key).toEqual(want.map((row) => row[key]))
  })
  save("trained", { version, title: "학습한 모델", url: `/models/reg-${version}` })
})

test("학18 끝난 작업 주소에서 새로 고침 — 같은 결과", async ({ page, watch }) => {
  await openRun(page)
  const cells = train.summaryCells(page)
  const before = await cells.allInnerTexts()
  await page.reload()
  await finalCheck(watch, async () => {
    await expect(train.trainState(page)).toHaveText("완료")
    await expect(page.getByTestId("train-job-id")).toHaveText(String(need("trainRun").version))
    await expect(cells).toHaveText(before, { useInnerText: true })
  })
})

test("학28 관리 작업 큐 → 학습 줄 「상세」 — 그 학습에 기록된 칸이 모두 보인다", async ({ page, watch }) => {
  const job = need("trainRun").version
  await page.goto("/admin")
  await page.getByTestId(`job-detail-train-${job}`).click()
  await finalCheck(watch, async () => {
    await expect.poll(() => new URL(page.url()).pathname).toBe(`/admin/jobs/train/${job}`)
    const detail = page.getByTestId("admin-train-detail")
    await expect(detail.getByTestId("report-value-101")).toHaveText(String(job)) // 작업 번호
    await expect(detail.getByTestId("report-value-316")).toHaveText("not_set") // 판정
    await expect(detail.locator('[data-testid^="report-group-"]')).toHaveCount(7)
  })
})

test("학19 그 모델로 다시 학습, 통과 기준 0.999 — 끝까지 가고 등록 자리가 막힌 까닭을 알린다", async ({ page, watch }) => {
  test.setTimeout(train.PREPROCESS_WAIT_MS + train.TRAIN_WAIT_MS + 2 * train.ANALYZE_WAIT_MS)
  await train.preprocess(page, need("trained").version, TABLE.training)
  await train.toSettings(page)
  await train.withThreshold(page, "accuracy", HARD_THRESHOLD)
  await train.startTraining(page)
  // 기준에 못 미치면 작업 상태는 「실패」 로 끝난다.
  await expect(train.trainState(page)).toHaveText(/^(완료|실패|취소됨)$/, { timeout: train.TRAIN_WAIT_MS })
  await finalCheck(watch, () =>
    expect(page.getByTestId("train-register-off-reason")).toHaveText("합격 기준 미달이라 등록하지 않았습니다. 묶음은 받을 수 있습니다", { timeout: train.ENGINE_WAIT_MS }),
  )
})
