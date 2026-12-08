import { mkdirSync } from "node:fs"
import path from "node:path"

import { expect, test, type Page } from "@playwright/test"

import { advanceToReview, fillSteps, mockDatasetUpload, reopen, fakeBundle } from "./helpers/register-step2"

// 등록 → 모델 상세(0200): 2 단계에 적은 개요 · 키워드 · 공개 범위가 머리글로 가고 상세에 그대로 보인다.
//
//   node e2e/fixtures/detail-engine.mjs 3187
//   REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3187 DE_API_URL=http://127.0.0.1:3187 next start -H 127.0.0.1 -p 3186
//   E2E_BASE_URL=http://127.0.0.1:3186 [E2E_SHOT_DIR=<png 폴더>] playwright test e2e/register-card.spec.ts
//
// 등록 요청은 화면의 중계를 거쳐 가짜 서버로 간다(중계가 머리글 셋을 넘기는지까지 본다). 허브 목록 · 구조는 브라우저에서 흉내 낸다.
// 데이터셋 글(0201): 등록 요청은 그대로이고, 성공한 뒤 개요 · 키워드 · 공개 범위만 따로 저장 요청으로 간다.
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
  await mockDatasetUpload(page) // 「등록」 이 먼저 부르는 데이터셋 파일 올리기(서비스 쪽은 0221 시험이 본다)
  await page.route(/\/api\/hub-instances(\?.*)?$/, (r) => r.fulfill({ json: HUB_LIST }))
  await page.route(/\/api\/hub-instances\/\d+\/environment$/, (r) => r.fulfill({ json: { instance_key: 501, deleted: false, environment: ENVIRONMENT } }))
  await page.goto("/register")
  await page.getByTestId("hub-row").first().getByRole("button", { name: /가져오기/ }).click()
  await expect(page.getByText("AAS 허브에서 가져왔습니다")).toBeVisible()
  await page.getByRole("button", { name: "다음", exact: true }).click()
}

// 3 단계의 「이전」 은 2 단계 끝 물음(데이터셋 소개)으로 간다 — 답한 줄의 「고치기」 로 모델 소개를 다시 연다.
async function backToModelForm(page: Page) {
  await page.getByRole("button", { name: "이전", exact: true }).click()
  await reopen(page, "M4")
  await expect(page.getByPlaceholder("모델의 목적과 활용 방식을 설명해 주세요")).toBeVisible()
}

test("등록에 적은 개요 · 키워드 · 공개 범위가 모델 상세에 그대로 보인다", async ({ page }) => {
  await toModelForm(page)
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "model.zip", mimeType: "application/zip" } })
  // fillSteps 는 3 단계까지 간다 — 「이전」 이 끝 물음(공개 범위가 있는 곳)을 연다
  await page.getByRole("button", { name: "이전", exact: true }).click()
  await page.locator('[data-reg-field="license"]').click()
  await page.getByRole("option", { name: "비공개" }).click()
  await expect(page.getByText("모델과 데이터셋에 함께 적용됩니다")).toBeVisible()
  await advanceToReview(page)
  await expect(page.getByTestId("register-final")).toBeEnabled()
  await page.getByTestId("register-final").click()
  await expect(page.getByTestId("registration-result")).toContainText("등록했습니다")

  await page.goto("/models/reg-90")
  const card = page.getByTestId("registered-card")
  await expect(card).toContainText(`개요: ${SUMMARY}`)
  await expect(card).toContainText("키워드: e2e")
  await expect(card).toContainText("공개 범위: 비공개 — 내려받기에만 적용됩니다")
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
  await expect(page.getByTestId("step2-next")).toBeDisabled()
  await expect(page.getByText("등록할 수 있습니다", { exact: true })).toHaveCount(0)
  await page.setViewportSize({ width: 390, height: 900 })
  await shot(page, "limit-390")
  await page.getByPlaceholder("모델의 목적과 활용 방식을 설명해 주세요").fill(SUMMARY)
  await expect(page.getByTestId("step2-next")).toBeEnabled()
})

test("2 단계의 제목 · 공개 범위 · 개요 칸 곁에 뜻 한 줄이 있다", async ({ page }) => {
  await toModelForm(page)
  // 끝까지 채우고 3 단계에서 「이전」 — 끝 물음(AI 페어 공개 범위)이 열리고, 한 번 더 「이전」 이면 데이터셋 소개, 「고치기」 로 모델 소개 · 제목 물음을 차례로 다시 연다
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "model.zip", mimeType: "application/zip" } })
  await page.getByRole("button", { name: "이전", exact: true }).click()
  await expect(page.getByText("비공개면 파일은 등록한 사람만 내려받습니다")).toBeVisible()
  await page.getByRole("button", { name: "이전", exact: true }).click()
  for (const line of ["이 제목이 새 데이터셋의 이름이 됩니다", "어디에 쓰는지 적는 칸입니다"]) await expect(page.getByText(line)).toBeVisible()
  await reopen(page, "M4")
  await expect(page.getByText("모델 상세에 그대로 보입니다").first()).toBeVisible()
  await expect(page.locator('[data-reg-field="license"]')).toHaveCount(0) // 공개 범위는 맨 끝에 한 번만
  await reopen(page, "M3")
  await expect(page.getByText("등록한 모델의 이름입니다").first()).toBeVisible()
})

test("모델 상세: 고르기 전에 등록한 모델은 세 줄 없이 지금처럼 보인다", async ({ page }) => {
  await page.goto("/models/reg-71")
  await expect(page.getByText("모델 설명", { exact: true })).toBeVisible()
  await expect(page.getByTestId("registered-card")).toHaveCount(0)
})

// 등록 요청이 데이터셋 글 때문에 바뀌지 않았음을 맞대는 이름표. 지금까지(0200)의 머리글 그대로다 — X-Dataset-Summary 같은 이름은 없다.
const REGISTER_HEADER_NAMES = ["content-type", "x-dataset-detail-type", "x-dataset-sha256", "x-dataset-task", "x-dataset-title", "x-file-name", "x-hub-instance-key", "x-inference-fields", "x-model-keywords", "x-model-name", "x-model-summary", "x-python-version", "x-task-type", "x-visibility"]

test("데이터셋 개요 · 키워드 · 공개 범위: 등록 요청은 그대로 · 따로 저장 · 못 남기면 다시 저장 · 상세에 그대로 보인다", async ({ page }) => {
  let registerReq: { names: string[]; body: string; visibility?: string } | null = null
  const cardBodies: string[] = []
  page.on("request", (r) => {
    if (r.method() !== "POST") return
    if (new URL(r.url()).pathname === "/api/model-registrations") {
      registerReq = {
        names: Object.keys(r.headers()).filter((n) => n === "content-type" || n.startsWith("x-")).sort(),
        body: r.postDataBuffer()?.toString() ?? "",
        visibility: r.headers()["x-visibility"],
      }
    }
    if (r.url().endsWith("/dataset-card")) cardBodies.push(r.postData() ?? "")
  })
  // 처음 저장은 실패시키고 다시 저장부터 진짜 중계 · 가짜 서버로 보낸다
  let cardCalls = 0
  await page.route(/\/api\/model-registrations\/\d+\/dataset-card$/, (route) => {
    cardCalls += 1
    if (cardCalls === 1) return route.fulfill({ status: 503, json: { error: { code: "registration.service_unreachable", message: "모델 등록 서비스에 닿지 못했다", retryable: true } } })
    return route.continue()
  })

  await toModelForm(page)
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "model.zip", mimeType: "application/zip" } })
  // 끝 물음(AI 페어 공개 범위)으로 돌아가 공개 범위를, 한 번 더 이전(데이터셋 소개)에서 키워드 하나를 더 고친다
  await page.getByRole("button", { name: "이전", exact: true }).click()
  await page.locator('[data-reg-field="license"]').click()
  await page.getByRole("option", { name: "비공개" }).click()
  await page.getByRole("button", { name: "이전", exact: true }).click()
  await page.getByLabel("키워드 추가").fill("진동")
  await page.getByLabel("키워드 추가").press("Enter")
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await page.getByRole("button", { name: /입력 내용 검토/ }).click()
  await page.getByTestId("register-final").click()
  await expect(page.getByTestId("registration-result")).toContainText("등록했습니다")

  // 1) 등록 요청: 머리글 이름과 몸통(모델 묶음 그대로)이 데이터셋 글 이전과 같다
  expect(registerReq).not.toBeNull()
  expect(registerReq!.names).toEqual(REGISTER_HEADER_NAMES)
  expect(registerReq!.visibility).toBe("private") // 한 칸의 값이 모델(머리글)과 데이터셋(아래 저장)에 같이 간다
  expect(registerReq!.body).toBe((await fakeBundle()).toString())

  // 2) 못 남겼다: 한 줄과 「다시 저장」(등록은 됐다) — 한글 줄이 그려진 것을 먼저 본 뒤 영어를 훑는다
  const line = page.getByTestId("dataset-card-line")
  await expect(line).toHaveText("데이터셋 개요 · 키워드를 남기지 못했습니다 — 등록은 됐습니다. 아래 단추로 다시 저장해 주세요.")
  await expect(page.getByTestId("dataset-card-message")).toHaveText("모델 등록 서비스에 닿지 못했다")
  await expect(page.getByTestId("dataset-card-retry")).toBeEnabled()
  await expect(page.getByTestId("registration-result")).toContainText("등록했습니다")
  expect(await page.getByTestId("dataset-card-save").innerText()).not.toContain("관리자")
  const failedText = (await page.getByTestId("dataset-card-save").innerText()).split("다시 저장").join(" ")
  expect(failedText.match(/[A-Za-z]{2,}/g)).toBeNull()
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect.soft(over, `등록 결과 ${width}`).toBeLessThanOrEqual(0)
    await shot(page, `dataset-card-failed-${width}`)
  }
  await page.setViewportSize({ width: 1440, height: 900 })

  // 3) 다시 저장: 같은 몸통이 한 번 더 가고, 줄이 바뀌고 단추가 사라진다
  await page.getByTestId("dataset-card-retry").click()
  await expect(line).toHaveText("데이터셋 개요 · 키워드를 남겼습니다.")
  await expect(page.getByTestId("dataset-card-retry")).toHaveCount(0)
  expect(cardBodies).toHaveLength(2)
  expect(cardBodies[1]).toBe(cardBodies[0])
  expect(JSON.parse(cardBodies[0])).toEqual({ summary: "e2e 개요", keywords: ["e2e", "진동"], visibility: "private" })

  // 4) 데이터셋 상세: 개요 · 키워드 · 공개 범위(내려받기에만 적용됩니다)가 적은 그대로
  await page.goto("/datasets/regd-9")
  const card = page.getByTestId("registered-card")
  await expect(card).toContainText("개요: e2e 개요")
  await expect(card).toContainText("키워드: e2e · 진동")
  await expect(card).toContainText("공개 범위: 비공개 — 내려받기에만 적용됩니다")
  await expect(card).toContainText("등록 때 적음")
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect.soft(over, `데이터셋 상세 ${width}`).toBeLessThanOrEqual(0)
    await shot(page, `dataset-detail-card-${width}`)
  }
  let text = await card.innerText()
  for (const word of ["e2e"]) text = text.split(word).join(" ")
  expect(text.match(/[A-Za-z]{2,}/g)).toBeNull()
})
