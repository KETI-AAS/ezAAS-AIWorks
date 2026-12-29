// 학습 화면(1 ~ 7단계) 조작과 받은 파일 읽기.
import { expect, type Locator, type Page } from "@playwright/test"
import fs from "node:fs"
import { inflateRawSync } from "node:zlib"

import { downloadOf } from "./csv"

/** 올린 데이터의 분석이 끝나기를 기다리는 상한. */
export const ANALYZE_WAIT_MS = 120_000
/** 전처리 에이전트가 끝나기를 기다리는 상한(검수에서 4분을 넘긴 적이 있다). */
export const PREPROCESS_WAIT_MS = 8 * 60_000
/** 학습 작업 하나가 끝나기를 기다리는 상한. */
export const TRAIN_WAIT_MS = 6 * 60_000
/** 학습 시작 · 취소처럼 엔진이 곧 답하는 것의 상한. */
export const ENGINE_WAIT_MS = 60_000

export const GENERATE_POST = /\/mapping\/builds\/[^/]+\/generate$/
export const TRAIN_POST = /\/train-runs$/

export const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true })
export const proceedButton = (page: Page) => page.getByRole("button", { name: "선택한 모델로 진행하기" })
export const toMappingButton = (page: Page) => page.getByRole("button", { name: "다음: 열 맞추기" })
export const confirmButton = (page: Page) => page.getByRole("button", { name: "매핑 확정 후 자동 전처리" })
export const startButton = (page: Page) => page.getByRole("button", { name: "학습 시작" })
export const alertIn = (page: Page) => page.locator("main").getByRole("alert")
export const trainState = (page: Page) => page.getByTestId("train-state")
export const leaveDialog = (page: Page) => page.getByTestId("leave-dialog")

export const gotoStart = (page: Page, version: number) => page.goto(`/training/start?model=reg-${version}`)

/** 1단계를 지나 2단계로. 화면이 누름을 받기 전의 클릭은 사라져, 2단계가 뜰 때까지 누른다. */
export async function openUpload(page: Page, version: number) {
  await gotoStart(page, version)
  await expect(async () => {
    if (await proceedButton(page).isVisible()) await proceedButton(page).click({ timeout: 2_000 })
    await expect(heading(page, "데이터 업로드")).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: ENGINE_WAIT_MS })
}

/** 파일을 골라 올리고 분석이 끝나 「다음」 이 켜질 때까지. 표가 여럿이면 여기 말고 고르는 칸을 기다린다. */
export async function sendFile(page: Page, file: string) {
  await page.locator('main input[type="file"][multiple]').setInputFiles(file)
  // 모델 입력 요구조건을 읽기 전에는 꺼져 있다.
  const send = page.getByRole("button", { name: /^업로드하고 분석하기/ })
  await expect(send).toBeEnabled({ timeout: ENGINE_WAIT_MS })
  await send.click()
}

export const waitAnalyzed = (page: Page) => expect(toMappingButton(page)).toBeEnabled({ timeout: ANALYZE_WAIT_MS })

export async function upload(page: Page, version: number, file: string) {
  await openUpload(page, version)
  await sendFile(page, file)
  await waitAnalyzed(page)
}

export async function openStorage(page: Page, version: number, location: string, pattern: string) {
  await openUpload(page, version)
  await page.getByRole("tab", { name: "저장소에서 연결" }).click()
  await page.getByLabel("저장 위치 (URI)").fill(location)
  await page.getByLabel("파일 패턴").fill(pattern)
  const connect = page.getByRole("button", { name: "연결하고 분석하기" })
  await expect(connect).toBeEnabled({ timeout: ENGINE_WAIT_MS })
  await connect.click()
}

/** 「데이터 요약」 의 숫자 칸. */
export const summaryValue = (page: Page, label: "전체 행 수" | "컬럼 수") =>
  page.getByText(label, { exact: true }).locator("xpath=../../span[last()]")

/** 「미리보기」 창을 열고 표 머리를 돌려준다. */
export async function previewHeaders(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "미리보기" }).click()
  return page.getByRole("dialog").getByRole("columnheader")
}

export async function toMapping(page: Page) {
  await toMappingButton(page).click()
  await expect(heading(page, "열 맞추기")).toBeVisible()
}

export async function toValidation(page: Page) {
  await page.getByRole("button", { name: "다음: 데이터 검증" }).click()
  await expect(heading(page, "데이터 검증")).toBeVisible()
}

/** 1단계부터 전처리가 끝날 때까지. 실패로 끝나면 상한을 다 쓰지 않고 바로 빨갛다. */
export async function preprocess(page: Page, version: number, file: string) {
  await upload(page, version, file)
  await toMapping(page)
  await toValidation(page)
  await confirmButton(page).click()
  // 확정이 거절되면 4단계에 머문다. 전처리 상한을 다 쓰지 않는다.
  await expect(heading(page, "자동 전처리")).toBeVisible({ timeout: ENGINE_WAIT_MS })
  const end = page.getByText(/^(전처리 완료|생성 실패)$/)
  await expect(end).toBeVisible({ timeout: PREPROCESS_WAIT_MS })
  await expect(end).toHaveText("전처리 완료")
}

/** 6단계의 칸이 채워지고 「학습 시작」 이 켜질 때까지. */
async function settled(page: Page) {
  await expect(heading(page, "학습 설정과 시작")).toBeVisible()
  await expect(startButton(page)).toBeEnabled({ timeout: ENGINE_WAIT_MS })
  await expect(page.getByTestId("train-param-iterations")).not.toHaveValue("")
}

export async function toSettings(page: Page) {
  await page.getByRole("button", { name: "다음: 학습 설정" }).click()
  await settled(page)
}

/** 7단계에 있으면 6단계로 돌아온다. 전처리한 데이터는 화면이 들고 있다. */
export async function backToSettings(page: Page) {
  if (await heading(page, "결과 확인").isVisible()) await page.getByRole("button", { name: "이전 단계" }).click()
  await settled(page)
}

export const fillIterations = (page: Page, iterations: string) => page.getByTestId("train-param-iterations").fill(iterations)

/** 통과 기준은 화면에 없다(사람 12-29). 기준에 못 미친 학습을 만들려고 나가는 학습 요청에만 끼운다. */
export const withThreshold = (page: Page, metric: string, threshold: number) =>
  page.route(
    (url) => TRAIN_POST.test(url.pathname),
    (route) => route.continue({ postData: { ...route.request().postDataJSON(), validation: { metric, threshold } } }),
  )

/** 학습 결과 요약 칸들(지표 셋까지 · 데이터 줄 수 · 걸린 시간). 지표의 자르지 않은 값은 title 에 있다. */
export const summaryCells = (page: Page) => page.getByTestId("train-result-summary").getByRole("definition")

export const cancelDialog = (page: Page) => page.getByRole("dialog").filter({ hasText: "이 학습을 취소할까요?" })

/** 학습 화면의 「취소」 → 확인 창의 「학습 취소」. */
export async function cancelTraining(page: Page) {
  await page.getByTestId("train-cancel").click()
  await cancelDialog(page).getByRole("button", { name: "학습 취소", exact: true }).click()
}

/** 「학습 시작」 을 누르고 작업 번호를 돌려준다. */
export async function startTraining(page: Page): Promise<number> {
  await startButton(page).click()
  await expect(page.getByTestId("train-job-id")).toHaveText(/^\d+$/, { timeout: ENGINE_WAIT_MS })
  return Number(await page.getByTestId("train-job-id").innerText())
}

export async function leaveByMenu(page: Page) {
  await page.getByRole("navigation", { name: "주 메뉴" }).getByRole("link", { name: "AI 학습 조합" }).click()
}

/** 경로가 맞는 POST 를 모은다. 누르기 전에 부른다. */
export function watchPosts(page: Page, path: RegExp): string[] {
  const sent: string[] = []
  page.on("request", (r) => {
    const { pathname } = new URL(r.url())
    if (r.method() === "POST" && path.test(pathname)) sent.push(pathname)
  })
  return sent
}

export async function downloadBytes(page: Page, link: Locator): Promise<Buffer> {
  return fs.readFileSync(await (await downloadOf(page, () => link.click())).path())
}

/** zip 안의 파일을 모두 풀어 준다. 새 의존 없이 중앙 디렉터리를 읽는다. zip 이 아니거나 안 풀리면 던진다. */
export function unzip(zip: Buffer): Map<string, Buffer> {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  if (end < 0) throw new Error("zip 이 아니다")
  const out = new Map<string, Buffer>()
  let at = zip.readUInt32LE(end + 16)
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error("zip 목록이 깨졌다")
    const method = zip.readUInt16LE(at + 10)
    const packed = zip.readUInt32LE(at + 20)
    const size = zip.readUInt32LE(at + 24)
    const nameLength = zip.readUInt16LE(at + 28)
    const local = zip.readUInt32LE(at + 42)
    const name = zip.toString("utf8", at + 46, at + 46 + nameLength)
    const data = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    const raw = zip.subarray(data, data + packed)
    if (method !== 0 && method !== 8) throw new Error(`${name}: 모르는 압축 방식 ${method}`)
    const body = method === 8 ? inflateRawSync(raw) : raw
    expect(body.length, `${name} 의 풀린 크기`).toBe(size)
    out.set(name, body)
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  return out
}
