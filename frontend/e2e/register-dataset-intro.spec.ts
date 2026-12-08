import { expect, test, type Page, type Request, type Route } from "@playwright/test"

import { expectOpen, fillStep2, mockDatasetUpload, nextButton } from "./helpers/register-step2"

// 카드 0242: 등록 2단계 데이터셋 소개 칸 — 이름 있는 AAS 는 제목을 묻지 않고, 공개 범위 처음 값은 비공개, 데이터셋 태스크 칸 없음.
// 검증 탭(aiworks-review-0242)의 탐침을 리포 시험으로 옮김. 모두 (가짜 응답)이다: 허브 · 업로드 · 등록 · 데이터셋 카드 요청을 page.route 가 받는다.
// 보는 것: 화면이 무엇을 묻고 무엇을 요청에 싣는가. 못 보는 것: 서비스 · 엔진의 저장.
const SHOTS = process.env.E2E_SHOT_DIR?.trim() || "test-results"
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })
const prop = (idShort: string, value: string) => ({ modelType: "Property", idShort, valueType: "xs:string", value })
const HUB_LIST = {
  items: [{ instance_key: 501, name: "검증 견본", aas_identifier: "urn:e2e:hub:aas", aas_id_short: "HubAAS", asset_id: "urn:e2e:hub:asset", platform: "e2e hub", updated_at: "2026-11-13T05:10:23+00:00", submodel_count: 2, deleted: false, contains: [], status: "success" }],
  total: 1, total_not_deleted: 1, limit: 20, offset: 0,
  sync: { as_of: "2026-11-13T05:40:17+00:00", stalled: false, consecutive_failures: 0, last_attempt_at: "2026-11-13T05:40:17+00:00", last_error: null, newest_hub_updated_at: "2026-11-13T05:10:23+00:00" },
}
const environment = (datasetElements: object[]) => ({
  assetAdministrationShells: [{ modelType: "AssetAdministrationShell", id: "urn:e2e:aas:1", idShort: "Shell", assetInformation: { assetKind: "Instance" }, submodels: [] }],
  submodels: [
    { modelType: "Submodel", id: "urn:e2e:sm:ds", idShort: "AIDataset", submodelElements: [...datasetElements, prop("Version", "5.0")] },
    { modelType: "Submodel", id: "urn:e2e:sm:model", idShort: "AIModelNameplate", submodelElements: [prop("Version", "9.9")] },
  ],
  conceptDescriptions: [],
})
const REGISTERED = {
  ai_model_id: 11, ai_model_version_id: 22, aas_composition_id: 33, aas_instance_id: 44,
  prepare: { job_id: 7, status: "queued" }, prepare_error: null, skipped: [], aasx_source: "mirror",
  dataset: { ai_dataset_id: 5, aid_version_id: 8, name: "e2e", version: "1.0", reused: false, notes: [] },
}

type Seen = { register: Request[]; card: Request[] }

async function toStep2(page: Page, datasetElements: object[]): Promise<Seen> {
  const seen: Seen = { register: [], card: [] }
  await mockDatasetUpload(page)
  await page.route("**/api/admin/jobs*", (r) => json(r, 200, { items: [], next_before: null }))
  await page.route(/\/api\/hub-instances(\?.*)?$/, (r) => json(r, 200, HUB_LIST))
  await page.route(/\/api\/hub-instances\/\d+\/environment$/, (r) => json(r, 200, { instance_key: 501, deleted: false, environment: environment(datasetElements) }))
  await page.route("**/api/model-registrations", (r) => { seen.register.push(r.request()); return json(r, 201, REGISTERED) })
  await page.route(/\/api\/model-registrations\/\d+\/dataset-card$/, (r) => { seen.card.push(r.request()); return json(r, 200, { ai_model_version_id: 22, ai_dataset_id: 5, status: "written" }) })
  await page.route("**/api/de/prep-jobs/7", (r) => json(r, 200, { job_id: 7, kind: "prep", status: "succeeded", error: null }))
  await page.route("**/api/de/model-versions/22", (r) => json(r, 200, { ai_model_version_id: 22, prepare: { job_id: 7, status: "succeeded", error: null, provenance: "real", scan_verdict: "clean" }, readiness: { state: "ready", missing: [], conflicts: {} }, serving: { state: "off", desired_state: "off", changed_at: null } }))
  await page.route("**/api/model-registrations/22/train-contract", (r) => json(r, 200, { ai_model_version_id: 22, status: "written", notice: null }))
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto("/register")
  await page.getByTestId("hub-row").first().getByRole("button", { name: /가져오기/ }).click()
  await expect(page.getByText("AAS 허브에서 가져왔습니다")).toBeVisible()
  await page.getByRole("button", { name: "다음", exact: true }).click()
  return seen
}

const MODEL = { modelFile: { name: "model.zip", mimeType: "application/zip" } }
const TITLE = "데이터셋 이름을 입력해 주세요"
const SUMMARY = "데이터셋의 내용과 활용 목적을 설명해 주세요"

async function fillIntro(page: Page) {
  await page.getByPlaceholder(SUMMARY).fill("검증 개요")
  await page.getByLabel("키워드 추가").fill("검증어")
  await page.getByLabel("키워드 추가").press("Enter")
}

async function register(page: Page, seen: Seen) {
  await page.getByTestId("register-final").click()
  await expect(page.getByTestId("registration-result")).toContainText("등록했습니다")
  await expect.poll(() => seen.card.length).toBe(1)
  expect(seen.register.length).toBe(1)
  const headers = seen.register[0].headers()
  const kept = Object.fromEntries(Object.entries(headers).filter(([k]) => k.startsWith("x-")).map(([k, v]) => [k, decodeURIComponent(v)]))
  return { headers: kept, card: seen.card[0].postDataJSON() as Record<string, unknown> }
}

test("이름 있는 AAS: 제목 · 태스크를 묻지 않고, 공개 범위 처음 값은 비공개, 요청에 제목 없음 · 데이터셋 태스크 머리글 없음(서비스가 문제 유형으로 적음)", async ({ page }) => {
  const seen = await toStep2(page, [prop("Name", "검증 데이터 이름")])
  await fillStep2(page, { ...MODEL, stopAt: "D4" })
  await expectOpen(page, "D4")
  await expect(page.getByPlaceholder(SUMMARY)).toBeVisible()
  await expect(page.getByPlaceholder(TITLE)).toHaveCount(0)
  await expect(page.locator('[data-reg-field="dsTask"]')).toHaveCount(0)
  await expect(page.getByRole("combobox")).toHaveCount(0) // 공개 범위는 데이터셋 소개 밖 맨 끝 따로(검수 50)
  await expect(page.locator('[data-reg-field="license"]')).toHaveCount(0)
  await expect(page.getByText("데이터셋 상세에 보이고 목록 검색에 걸립니다")).toBeVisible()
  await expect(page.getByText("데이터셋의 태스크는 앞서 고른 문제 유형을 따릅니다")).toBeVisible()
  await expect(nextButton(page)).toBeDisabled()
  await page.screenshot({ path: `${SHOTS}/0242-이름있음-D4-처음.png`, fullPage: true })
  await fillIntro(page)
  await expect(nextButton(page)).toBeEnabled()
  await nextButton(page).click()
  // 맨 끝 따로: AI 페어 공개 범위 — 처음 값 비공개 · 페어 전체에 적용된다는 한 줄
  await expectOpen(page, "P1")
  await expect(page.getByTestId("step2-question-title")).toContainText("AI 페어 공개 범위")
  await expect(page.getByText("통째로 공개할지 비공개로 둘지")).toBeVisible()
  await expect(page.locator('[data-reg-field="license"]')).toContainText("비공개")
  await page.screenshot({ path: `${SHOTS}/0242-공개범위-P1.png`, fullPage: true })
  await nextButton(page).click()
  await expect(page.getByText("검증 데이터 이름 · AAS 에서")).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/0242-이름있음-3단계.png`, fullPage: true })
  const sent = await register(page, seen)
  console.log("SENT named " + JSON.stringify(sent))
  expect(sent.headers).not.toHaveProperty("x-dataset-title")
  expect(sent.headers).not.toHaveProperty("x-dataset-task") // 데이터셋 태스크는 서비스가 A4 로 적는다(0256 감사 10)
  expect(sent.headers["x-task-type"]).toBeTruthy()
  expect(sent.headers["x-visibility"]).toBe("private")
  expect(sent.card).toEqual({ summary: "검증 개요", keywords: ["검증어"], visibility: "private" })
})

for (const [label, elements] of [
  ["Name 없음", []],
  ["Name 빈 값", [prop("Name", "  ")]],
  ["Name 빈 자리 글", [prop("Name", "Null")]],
] as const) {
  test(`이름 없는 AAS(${label}): 제목 칸이 보이고 필수이며 요청에 실린다`, async ({ page }) => {
    const seen = await toStep2(page, [...elements])
    await fillStep2(page, { ...MODEL, stopAt: "D4" })
    await expectOpen(page, "D4")
    await expect(page.getByPlaceholder(TITLE)).toBeVisible()
    // 이름 칸은 데이터셋 파일 이름(data.csv → data)으로 미리 차 있고 출처를 말한다(0256 감사 11)
    await expect(page.getByPlaceholder(TITLE)).toHaveValue("data")
    await expect(page.getByTestId("origin-dsTitle")).toHaveText("데이터셋 파일 이름에서")
    await fillIntro(page)
    await expect(nextButton(page)).toBeEnabled()
    await page.getByPlaceholder(TITLE).fill("")
    await expect(nextButton(page)).toBeDisabled() // 이름이 비면 못 간다
    // 물음 제목을 이름으로 적으면 못 간다(3100 데이터셋 13 의 이름이 「데이터셋 소개」 로 저장된 꼴)
    await page.getByPlaceholder(TITLE).fill("데이터셋 소개")
    await expect(nextButton(page)).toBeDisabled()
    await expect(page.getByRole("alert").filter({ hasText: "칸 이름이라 데이터셋 이름으로 쓸 수 없습니다" })).toBeVisible()
    await page.getByPlaceholder(TITLE).fill("사람이 적은 제목")
    await expect(nextButton(page)).toBeEnabled()
    await expect(page.getByTestId("origin-dsTitle")).toHaveText("직접 입력")
    if (label === "Name 없음") await page.screenshot({ path: `${SHOTS}/0242-이름없음-D4.png`, fullPage: true })
    await nextButton(page).click()
    await expectOpen(page, "P1")
    await expect(page.locator('[data-reg-field="license"]')).toContainText("비공개")
    await nextButton(page).click()
    const sent = await register(page, seen)
    console.log(`SENT unnamed(${label}) ` + JSON.stringify(sent))
    expect(sent.headers["x-dataset-title"]).toBe("사람이 적은 제목")
    expect(sent.headers).not.toHaveProperty("x-dataset-task")
    expect(sent.headers["x-visibility"]).toBe("private")
  })
}

test("공개 범위를 공개로 바꾸면 모델 머리글 · 데이터셋 카드가 함께 public 이다(처음 값만 바뀌고 고르기는 그대로)", async ({ page }) => {
  const seen = await toStep2(page, [])
  await fillStep2(page, { ...MODEL, noReview: true })
  await page.locator('[data-reg-field="license"]').click()
  await page.getByRole("option", { name: "공개", exact: true }).click()
  await nextButton(page).click()
  const sent = await register(page, seen)
  expect(sent.headers["x-visibility"]).toBe("public")
  expect(sent.card.visibility).toBe("public")
})
