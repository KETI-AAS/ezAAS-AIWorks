// 추론 화면 조작.
import { expect, type Page } from "@playwright/test"
import fs from "node:fs"
import path from "node:path"

import { column, downloadOf, parseCsv, predictionsOf, readDownloadCsv, type Csv, type Expected } from "./csv"
import { TABLE } from "./data"

/** 추론 한 번이 끝나기를(꺼진 모델이면 켜기까지) 기다리는 상한. */
export const INFER_WAIT_MS = 180_000
/** 목록이 정한 「모델 끄기」 상한. */
export const SLEEP_LIMIT_MS = 30_000

export const runButton = (page: Page) => page.getByRole("button", { name: /^(다시 )?추론하기$/ })
export const offButton = (page: Page) => page.getByRole("button", { name: "모델 끄기" })
export const inputCard = (page: Page) => page.getByRole("region", { name: "입력", exact: true })

const tab = (page: Page, name: "직접 입력" | "CSV") => page.getByRole("tab", { name, exact: true })

async function switchTo(page: Page, name: "직접 입력" | "CSV") {
  await tab(page, name).click()
  await expect(tab(page, name)).toHaveAttribute("aria-selected", "true")
}

export async function openInfer(page: Page, version: number) {
  await page.goto(`/models/reg-${version}/deploy`)
  await expect(runButton(page)).toBeVisible()
  // 화면이 누름을 받기 전에 친 값은 사라진다. 탭이 실제로 바뀔 때까지 누른 뒤 돌아온다.
  await expect(async () => {
    await tab(page, "CSV").click()
    await expect(tab(page, "CSV")).toHaveAttribute("aria-selected", "true", { timeout: 1_000 })
  }).toPass()
  await switchTo(page, "직접 입력")
}

/** 파일을 고르기만 한다. 받지 않는 형식은 이름이 뜨지 않아 기다리지 않는다. */
export async function chooseCsv(page: Page, file: string) {
  await switchTo(page, "CSV")
  await page.getByLabel("CSV 파일").setInputFiles(file)
}

/** 고르고 화면이 읽을 때까지. 읽기 전에 누르면 「먼저 CSV 파일을 골라 주세요.」 가 된다. */
export async function uploadCsv(page: Page, file: string) {
  await chooseCsv(page, file)
  await expect(inputCard(page).getByText(path.basename(file), { exact: true })).toBeVisible()
}

export const inRefCsv = (): Csv => parseCsv(fs.readFileSync(TABLE.inRef, "utf8"))

/** 직접 입력의 line 번째 줄(1부터)에 in-ref 의 같은 줄 값을 넣는다. skip 열은 비워 둔다. */
export async function fillRow(page: Page, line: number, skip?: string) {
  const { headers, rows } = inRefCsv()
  for (const [i, name] of headers.entries())
    if (name !== skip) await page.getByLabel(`${line}번째 줄 ${name}`, { exact: true }).fill(rows[line - 1][i])
}

export async function runInfer(page: Page, count: number) {
  await runButton(page).click()
  await waitResult(page, count)
}

export async function waitResult(page: Page, count: number) {
  await expect(page.getByRole("button", { name: "다시 추론하기" })).toBeVisible({ timeout: INFER_WAIT_MS })
  await expect(page.getByRole("heading", { name: `예측 ${count}개`, exact: true })).toBeVisible()
}

/** 화면이 켜기 · 추론을 보내는 요청을 모은다. 누르기 전에 부른다. */
export function watchSends(page: Page): string[] {
  const sent: string[] = []
  page.on("request", (r) => {
    const { pathname } = new URL(r.url())
    if (r.method() === "POST" && /^\/api\/deploy-engine\/model-versions\/\d+\/(wake|predict|predict-file)$/.test(pathname))
      sent.push(pathname)
  })
  return sent
}

export async function downloadResult(page: Page): Promise<Csv> {
  return readDownloadCsv(await downloadOf(page, () => page.getByRole("button", { name: "결과 CSV 받기" }).click()))
}

/** 빈 칸은 수로 바꾸면 0 이 돼 정답 0 과 같아진다. 글인 채로 먼저 본다. */
export function filled(csv: Csv, name: string): string[] {
  const values = column(csv, name)
  expect(values.filter((v) => v.trim() === "").length, `빈 「${name}」`).toBe(0)
  return values
}

/** 받은 판정 · 확률이 기대 답과 수로 끝자리까지, 줄 수도 같다. */
export function expectPredictions(csv: Csv, expected: Expected[]) {
  expect(csv.rows.length, "줄 수").toBe(expected.length)
  filled(csv, "예측 machine_failure")
  filled(csv, "예측 probability")
  expect(predictionsOf(csv)).toEqual(expected)
}
