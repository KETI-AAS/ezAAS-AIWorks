import { readFileSync } from "node:fs"

import { expect, test, type Page } from "@playwright/test"

// 카드 0144: 추론 화면 겉모양 — 입력 카드(왼쪽) · 결과 카드(오른쪽, 좁으면 아래) · 입력 꼴(이미지 / 표)별 카드 · CSV 양식 받기. 모두 (가짜 응답)이다:
//   node e2e/fixtures/fake-engine.mjs 3158
//   DE_API_URL=http://127.0.0.1:3158 REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3158 DE_BINDINGS='{"predictive-maintenance":{"versionId":2,"compositionId":3}}' next start -H 127.0.0.1 -p 3157   (사람 스택 포트에 닿지 않는다)
// 입력 명세는 서버가 가짜 엔진에서 읽는다(칸 이름 「Air temperature [K]」 하나). 켜짐 · 추론 답은 page.route 가 흉내 낸다. 못 보는 것: 실제 엔진 답(inference.spec 의 실제 DE 시험이 본다).
// 캡처는 E2E_SHOT_DIR(없으면 test-results)에 쓴다.
const SHOTS = process.env.E2E_SHOT_DIR?.trim() || "test-results"
const PAGE = "/models/predictive-maintenance/deploy"
const COLUMN = "Air temperature [K]"
const notFound = { status: 404, json: { error: { code: "http.404", message: "Not Found", retryable: false } } }

async function mockOn(page: Page) {
  await page.route(/\/api\/de\/model-versions\/\d+$/, (r) =>
    r.fulfill({ json: { ai_model_version_id: 2, prepare: null, serving: { state: "on", desired_state: "on", changed_at: null } } }),
  )
  await page.route(/\/api\/de\/model-versions\/\d+\/inference-results/, (r) => r.fulfill(notFound))
  await page.route(/\/api\/admin\/jobs*/, (r) => r.fulfill({ json: { items: [], next_before: null } }))
}

const box = async (page: Page, id: string) => {
  const b = await page.getByTestId(id).boundingBox()
  expect(b, `${id} 이 그려져 있어야 한다`).not.toBeNull()
  return b!
}

test("(가짜 응답) 넓은 화면: 표 입력은 칸 카드 · 입력 카드가 왼쪽 결과 카드가 오른쪽 · CSV 양식은 계약의 입력 이름 머리줄만 든다", async ({ page }) => {
  await mockOn(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(PAGE)
  const input = page.getByTestId("input-card")
  await expect(input).toHaveAttribute("data-look", "table")
  await expect(page.getByTestId("input-table")).toBeVisible()
  const a = await box(page, "input-card")
  const b = await box(page, "result-card")
  expect(b.x, "결과 카드는 입력 카드 오른쪽").toBeGreaterThan(a.x + a.width - 1)
  expect(Math.abs(b.y - a.y), "같은 줄에서 시작").toBeLessThan(4)
  expect(a.width, "입력 카드가 더 넓다").toBeGreaterThan(b.width)

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("csv-template-download").click()])
  expect(download.suggestedFilename()).toContain("predictive-maintenance")
  const path = await download.path()
  const text = readFileSync(path, "utf-8").replace(/^﻿/, "")
  expect(text).toBe(`${COLUMN}\r\n`)
  await page.screenshot({ path: `${SHOTS}/0144-넓은-표-입력.png` })
})

test("(가짜 응답) 좁은 화면: 결과 카드가 입력 카드 아래로 내려가고 가로로 넘치지 않으며, 어두운 모드에서도 읽힌다", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("theme", "dark"))
  await mockOn(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(PAGE)
  await expect(page.getByTestId("input-card")).toBeVisible()
  const a = await box(page, "input-card")
  const b = await box(page, "result-card")
  expect(b.y, "결과 카드는 입력 카드 아래").toBeGreaterThanOrEqual(a.y + a.height - 1)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow, "페이지가 가로로 넘치지 않는다").toBeLessThanOrEqual(0)
  await expect(page.locator("html")).toHaveClass(/dark/)
  await page.screenshot({ path: `${SHOTS}/0144-좁은-표-입력-어두운-모드.png`, fullPage: true })
})

test("(가짜 응답) 결과가 있을 때: 입력 카드는 그대로, 결과 카드에 결과 표가 나온다", async ({ page }) => {
  await mockOn(page)
  await page.route(/\/api\/de\/model-versions\/\d+\/predict$/, (r) => r.fulfill({ status: 200, json: { result_id: 601, predictions: [0], provenance: "real" } }))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(PAGE)
  await page.getByLabel(`1번째 줄 ${COLUMN}`).fill("300.5")
  await page.getByRole("button", { name: "추론해 보기" }).click()
  const result = page.getByTestId("result-card").getByTestId("prediction-result")
  await expect(result).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId("result-card").getByTestId("result-table")).toBeVisible()
  await expect(page.getByTestId("input-card").getByTestId("input-table")).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/0144-넓은-결과-있음.png` })
})

test("(가짜 응답) 이미지 입력은 끌어 놓기 카드 · CSV 양식 단추 없음", async ({ page }) => {
  // 연결 번호는 서버가 환경 값에서 읽어 넘긴다 — 이동 응답의 binding 만 바꿔 연결된 모델처럼 연다(inference.spec 의 openBound 와 같은 길).
  await page.route(
    (url) => url.pathname === "/models/yolov8-car-inspection/deploy" && url.searchParams.has("_rsc"),
    async (r) => {
      const res = await r.fetch()
      const text = (await res.text()).replace('"binding":null', '"binding":{"versionId":1,"compositionId":1}')
      await r.fulfill({ status: res.status(), contentType: "text/x-component", body: text })
    },
  )
  await mockOn(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/models/yolov8-car-inspection/deploy")
  await expect(page.getByTestId("input-card")).toHaveAttribute("data-look", "image")
  await expect(page.getByTestId("file-field")).toHaveAttribute("data-dtype", "image")
  await expect(page.getByTestId("file-field").locator("[data-look=card]")).toBeVisible()
  await expect(page.getByTestId("csv-template-download")).toHaveCount(0)
  await expect(page.getByTestId("input-table")).toHaveCount(0)
  await page.screenshot({ path: `${SHOTS}/0144-넓은-이미지-입력.png` })
})
