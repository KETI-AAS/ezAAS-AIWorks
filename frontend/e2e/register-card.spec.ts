import { mkdirSync } from "node:fs"
import path from "node:path"

import { expect, test, type Page } from "@playwright/test"

import { fillSteps } from "./old-flow-steps"

// 등록 → 모델 상세(0200): 2 단계에 적은 개요 · 키워드 · 공개 범위가 머리글로 가고 상세에 그대로 보인다.
//
//   node e2e/fixtures/detail-engine.mjs 3187
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3187 DE_API_URL=http://127.0.0.1:3187 next start -H 127.0.0.1 -p 3186
//   E2E_BASE_URL=http://127.0.0.1:3186 [E2E_SHOT_DIR=<png 폴더>] playwright test e2e/register-card.spec.ts
//
// 등록 요청은 화면의 중계를 거쳐 가짜 서버로 간다(중계가 머리글 셋을 넘기는지까지 본다). 허브 목록 · 구조는 브라우저에서 흉내 낸다.
// 못 보는 것: 진짜 등록 서비스의 값 검사 · DB 저장(services/model-registry 의 pytest) · 진짜 Hub 자료 · 엔진.

const SHOT_DIR = process.env.E2E_SHOT_DIR?.trim() ?? ""
const SUMMARY = "e2e 모델 개요"

async function shot(page: Page, name: string) {
  if (!SHOT_DIR) return
  mkdirSync(SHOT_DIR, { recursive: true })
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`), fullPage: true })
}

const HUB_LIST = {
  items: [{ instance_key: 501, name: "허브 견본", aas_identifier: "urn:e2e:hub:aas", aas_id_short: "HubAAS", asset_id: "urn:e2e:hub:asset", platform: "ezAAS Hub", updated_at: "2026-11-13T05:10:23+00:00", submodel_count: 0, contains: [], status: "success", deleted: false }],
  total: 1, total_not_deleted: 1, limit: 20, offset: 0,
  sync: { as_of: "2026-11-13T05:40:17+00:00", stalled: false, consecutive_failures: 0, last_attempt_at: "2026-11-13T05:40:17+00:00", last_error: null, newest_hub_updated_at: "2026-11-13T05:10:23+00:00" },
}
const prop = (idShort: string, value: string) => ({ modelType: "Property", idShort, valueType: "xs:string", value })
const ENVIRONMENT = {
  assetAdministrationShells: [{ modelType: "AssetAdministrationShell", id: "urn:e2e:aas:1", idShort: "Shell", assetInformation: { assetKind: "Instance" }, submodels: [] }],
  submodels: [
    { modelType: "Submodel", id: "urn:e2e:sm:ds", idShort: "AIDataset", submodelElements: [prop("DatasetName", "e2e-set"), prop("Version", "5.0")] },
    { modelType: "Submodel", id: "urn:e2e:sm:model", idShort: "AIModelNameplate", submodelElements: [prop("Version", "9.9")] },
  ],
  conceptDescriptions: [],
}

async function toModelForm(page: Page) {
  await page.route(/\/api\/hub-instances(\?.*)?$/, (r) => r.fulfill({ json: HUB_LIST }))
  await page.route(/\/api\/hub-instances\/\d+\/environment$/, (r) => r.fulfill({ json: { instance_key: 501, deleted: false, environment: ENVIRONMENT } }))
  await page.goto("/register")
  await page.getByTestId("hub-row").first().getByRole("button", { name: /가져오기/ }).click()
  await expect(page.getByText("AAS 허브에서 가져왔습니다")).toBeVisible()
  await page.getByRole("button", { name: "다음", exact: true }).click()
}

// 3 단계의 「이전」 은 2 단계 데이터셋 정보로 간다 — 위 띠에서 모델 정보를 다시 고른다.
async function backToModelForm(page: Page) {
  await page.getByRole("button", { name: "이전", exact: true }).click()
  await page.locator("button[aria-pressed]").filter({ hasText: "모델" }).last().click()
  await expect(page.getByPlaceholder("모델 제목을 입력해 주세요")).toBeVisible()
}

test("등록에 적은 개요 · 키워드 · 공개 범위가 모델 상세에 그대로 보인다", async ({ page }) => {
  await toModelForm(page)
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "model.zip", mimeType: "application/zip" } })
  // fillSteps 는 3 단계까지 간다 — 공개 범위를 고치러 2 단계 모델 정보로 돌아간다
  await backToModelForm(page)
  await page.getByRole("combobox").filter({ hasText: "공개" }).click()
  await page.getByRole("option", { name: "비공개" }).click()
  await expect(page.getByText("아직 적용되지 않아 누구나 볼 수 있습니다")).toBeVisible()
  await page.getByRole("button", { name: /입력 내용 검토/ }).click()
  await expect(page.getByTestId("register-final")).toBeEnabled()
  await page.getByTestId("register-final").click()
  await expect(page.getByTestId("registration-result")).toContainText("등록했습니다")

  await page.goto("/models/reg-90")
  const card = page.getByTestId("registered-card")
  await expect(card).toContainText(`개요: ${SUMMARY}`)
  await expect(card).toContainText("키워드: e2e")
  await expect(card).toContainText("공개 범위: 비공개 — 아직 적용되지 않음")
  await expect(card).toContainText("등록 때 적음")
  for (const width of [1440, 1280, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect.soft(over, `상세 ${width}`).toBeLessThanOrEqual(0)
    await shot(page, `registered-card-${width}`)
  }
  let text = await card.innerText()
  for (const word of ["e2e"]) text = text.split(word).join(" ")
  expect(text.match(/[A-Za-z]{2,}/g)).toBeNull()
})

test("개요 · 키워드가 저장 상한을 넘으면 칸 곁에 까닭이 보이고 다음 단계가 막힌다", async ({ page }) => {
  await toModelForm(page)
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "model.zip", mimeType: "application/zip" } })
  await backToModelForm(page)
  await page.getByPlaceholder("모델의 목적과 활용 방식을 설명해 주세요").fill("가".repeat(501))
  await expect(page.getByText("개요는 500자까지 저장합니다 — 지금 501자입니다.")).toBeVisible()
  await expect(page.getByRole("button", { name: /입력 내용 검토/ })).toBeDisabled()
  await expect(page.getByText("등록할 수 있습니다", { exact: true })).toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 900 })
  await shot(page, "limit-390")
  await page.getByPlaceholder("모델의 목적과 활용 방식을 설명해 주세요").fill(SUMMARY)
  await expect(page.getByRole("button", { name: /입력 내용 검토/ })).toBeEnabled()
})

test("2 단계의 제목 · 공개 범위 · 개요 칸 곁에 뜻 한 줄이 있다", async ({ page }) => {
  await toModelForm(page)
  for (const line of ["이 제목이 새 데이터셋의 이름이 됩니다", "데이터셋 값은 아직 저장되지 않습니다", "어디에 쓰는지 적는 칸입니다"]) await expect(page.getByText(line)).toBeVisible()
  // 모델 쪽 칸은 fillSteps 로 3 단계까지 갔다가 돌아와 본다. 공개 범위 · 개요 줄은 0200 이 넣은 것이다
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "model.zip", mimeType: "application/zip" } })
  await backToModelForm(page)
  for (const line of ["등록한 모델의 이름입니다", "아직 적용되지 않아 누구나 볼 수 있습니다", "모델 상세에 그대로 보입니다"]) await expect(page.getByText(line).first()).toBeVisible()
})

test("모델 상세: 고르기 전에 등록한 모델은 세 줄 없이 지금처럼 보인다", async ({ page }) => {
  await page.goto("/models/reg-71")
  await expect(page.getByText("모델 설명", { exact: true })).toBeVisible()
  await expect(page.getByTestId("registered-card")).toHaveCount(0)
})
