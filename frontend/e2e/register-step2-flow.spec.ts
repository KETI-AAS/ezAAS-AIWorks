import { expect, test, type Page, type Route } from "@playwright/test"

import { answerA1, answerInference, answerPython, expectOpen, fillStep2, mockDatasetUpload, nextButton, prevButton, reopen } from "./helpers/register-step2"

// 카드 0224: 등록 2 단계 다시 그리기 — AAS → 모델 → 데이터셋 세 묶음을 한 번에 한 물음씩 묻는다.
// 모두 (가짜 응답)이다: 허브 목록 · 구조를 page.route 가 흉내 낸다. 못 보는 것: 서비스 · 엔진 판정, 데이터셋 파일 올리기의 서비스 쪽(0221 시험이 본다).
// 캡처는 E2E_SHOT_DIR(없으면 test-results)에 쓴다.
const SHOTS = process.env.E2E_SHOT_DIR?.trim() || "test-results"

const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })
const prop = (idShort: string, value: string) => ({ modelType: "Property", idShort, valueType: "xs:string", value })
const HUB_LIST = {
  items: [{ instance_key: 501, name: "시험 모터 PdM", aas_identifier: "urn:e2e:hub:aas", aas_id_short: "HubAAS", asset_id: "urn:e2e:hub:asset", platform: "e2e hub", updated_at: "2026-11-13T05:10:23+00:00", submodel_count: 2, deleted: false, contains: ["AID", "AIMN"], status: "success" }],
  total: 1, total_not_deleted: 1, limit: 20, offset: 0,
  sync: { as_of: "2026-11-13T05:40:17+00:00", stalled: false, consecutive_failures: 0, last_attempt_at: "2026-11-13T05:40:17+00:00", last_error: null, newest_hub_updated_at: "2026-11-13T05:10:23+00:00" },
}
const STRUCTURE = {
  assetAdministrationShells: [{ modelType: "AssetAdministrationShell", id: "urn:e2e:aas:1", idShort: "StructShell", assetInformation: { assetKind: "Instance" }, submodels: [] }],
  submodels: [
    { modelType: "Submodel", id: "urn:e2e:sm:ds", idShort: "AIDataset", submodelElements: [prop("DatasetName", "e2e-set"), prop("Version", "5.0")] },
    { modelType: "Submodel", id: "urn:e2e:sm:model", idShort: "AIModelNameplate", submodelElements: [prop("Version", "9.9")] },
  ],
  conceptDescriptions: [],
}
const MODEL_ZIP = { name: "model.zip", mimeType: "application/zip" }

async function toStep2(page: Page) {
  await mockDatasetUpload(page)
  await page.route("**/api/admin/jobs*", (r) => json(r, 200, { items: [], next_before: null }))
  await page.route(/\/api\/hub-instances(\?.*)?$/, (r) => json(r, 200, HUB_LIST))
  await page.route(/\/api\/hub-instances\/\d+\/environment$/, (r) => json(r, 200, { instance_key: 501, deleted: false, environment: STRUCTURE }))
  await page.goto("/register")
  await page.getByTestId("hub-row").first().getByRole("button", { name: /가져오기/ }).click()
  await expect(page.getByText("AAS 허브에서 가져왔습니다")).toBeVisible()
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await expect(page.getByRole("heading", { name: "정보 입력 — 모델을 돌릴 계약서를 만듭니다" })).toBeVisible()
}

const bandStates = (page: Page) => Promise.all(["aas", "model", "dataset"].map((g) => page.getByTestId(`band-${g}`).getAttribute("data-state")))

test("(가짜 응답) 한 번에 한 물음: 첫 물음은 AAS 확인이고 이전 · 다음은 같은 자리이며, 모든 물음에 「계약서에서의 뜻」 한 줄이 있다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await toStep2(page)
  await expectOpen(page, "A1")
  await expect(page.getByTestId("step2-question")).toHaveCount(1) // 열린 물음은 늘 하나
  await expect(page.getByTestId("step2-question-help")).not.toBeEmpty()
  await expect(page.getByText(/필수 \d+ ?\/ ?\d+/)).toHaveCount(0) // 채운 칸 수 셈은 없다(0214)
  await expect(page.getByTestId("completion-panel")).toHaveCount(0)
  const prev = await prevButton(page).boundingBox()
  const nxt = await nextButton(page).boundingBox()
  expect(prev!.x).toBeLessThan(nxt!.x) // 이전은 왼쪽 · 다음은 오른쪽
  await page.screenshot({ path: `${SHOTS}/0224-2단계-AAS-1440.png`, fullPage: true })

  // 한 물음씩 따라가며 뜻 줄이 비지 않는지 본다
  for (const id of ["A1", "A2", "A3", "A4", "M1", "M2", "M3", "M4", "D1", "D2", "D4", "P1"] as const) {
    await expectOpen(page, id)
    await expect(page.getByTestId("step2-question-title")).not.toBeEmpty()
    await expect(page.getByTestId("step2-question-help")).not.toBeEmpty()
    await expect(page.getByTestId("step2-question")).toHaveCount(1)
    if (id === "P1") break
    await fillStep2(page, { from: id, stopAt: ((): "A2" | "A3" | "A4" | "M1" | "M2" | "M3" | "M4" | "D1" | "D2" | "D4" | "P1" => ({ A1: "A2", A2: "A3", A3: "A4", A4: "M1", M1: "M2", M2: "M3", M3: "M4", M4: "D1", D1: "D2", D2: "D4", D4: "P1" } as const)[id])(), modelFile: MODEL_ZIP })
  }
  await page.screenshot({ path: `${SHOTS}/0224-2단계-데이터셋-1440.png`, fullPage: true })
})

test("(가짜 응답) 위 띠: 세 묶음 이름과 지금 묶음 · 몇 번째 물음이 보이고, 끝낸 묶음은 완료로 바뀐다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await toStep2(page)
  await expect(page.getByTestId("step2-band")).toBeVisible()
  expect(await bandStates(page)).toEqual(["current", "later", "later"])
  await fillStep2(page, { stopAt: "M1", modelFile: MODEL_ZIP })
  expect(await bandStates(page)).toEqual(["done", "current", "later"])
  await expect(page.getByTestId("band-model")).toContainText("1")
  await page.screenshot({ path: `${SHOTS}/0224-2단계-모델-띠-1440.png`, fullPage: true })
  await fillStep2(page, { from: "M1", stopAt: "D1", modelFile: MODEL_ZIP })
  expect(await bandStates(page)).toEqual(["done", "done", "current"])
  // 대조(D3)는 0222 자리 — 꺼져 있어 띠에도 물음에도 안 나온다
  await expect(page.getByTestId("band-compare")).toHaveCount(0)
  await expect(page.locator('[data-question="D3"]')).toHaveCount(0)
})

test("(가짜 응답) 고치기: 답한 줄의 「고치기」 가 그 물음을 다시 열고 뒤 물음은 접히며, 다음으로 내려오면 채워 둔 값이 그대로다", async ({ page }) => {
  await toStep2(page)
  await fillStep2(page, { stopAt: "M3", modelFile: MODEL_ZIP })
  await expectOpen(page, "M3")
  await expect(page.getByTestId("answered-A3")).toBeVisible()
  await reopen(page, "A3")
  await expect(page.getByTestId("step2-question")).toHaveCount(1)
  await expect(page.getByTestId("answered-M1")).toHaveCount(0) // 뒤 물음은 접혔다
  await expect(page.getByTestId("answered-A2")).toBeVisible()
  await expect(page.getByTestId("inference-names")).toHaveValue("label;prob_P") // 답은 지워지지 않는다
  await nextButton(page).click()
  await expectOpen(page, "A4")
})

test("(가짜 응답) 파이썬 판은 넘길 수 없다 — 고르기 전에는 다음이 꺼져 있고, 고르면 다음 물음으로 간다(0256)", async ({ page }) => {
  await toStep2(page)
  await answerA1(page)
  await answerInference(page)
  await fillStep2(page, { from: "M1", stopAt: "M2", modelFile: MODEL_ZIP })
  await expectOpen(page, "M2")
  await expect(nextButton(page)).toBeDisabled() // 비어 있으면 못 간다
  await expect(page.getByTestId("step2-skip")).toHaveCount(0)
  await expect(page.getByTestId("python-origin")).toContainText("고르기 전에는 다음으로 갈 수 없습니다")
  await answerPython(page, "3.9")
  await expectOpen(page, "M3")
  // 필수 물음에는 넘기기가 없다
  await expect(page.getByTestId("step2-skip")).toHaveCount(0)
})

test("(가짜 응답) 데이터셋 파일이 없으면 마지막 물음의 「입력 내용 검토」 가 막히고, 채우면 3 단계의 「등록」 이 켜진다 — 좁은 화면에서도 가로 넘침 없음", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await toStep2(page)
  await fillStep2(page, { stopAt: "D1", modelFile: MODEL_ZIP })
  await expectOpen(page, "D1")
  await expect(nextButton(page)).toBeDisabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  await page.screenshot({ path: `${SHOTS}/0224-2단계-데이터셋-파일-390.png` })
  await fillStep2(page, { from: "D1", modelFile: MODEL_ZIP })
  await expect(page.getByTestId("register-final")).toBeEnabled()
  await expect(page.getByText("data.csv").first()).toBeVisible() // 3 단계 「데이터 파일」 줄
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  await page.screenshot({ path: `${SHOTS}/0224-3단계-390.png`, fullPage: true })
})
