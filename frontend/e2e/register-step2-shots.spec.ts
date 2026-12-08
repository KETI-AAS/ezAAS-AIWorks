import { expect, test, type Page, type Route } from "@playwright/test"

import { expectOpen, fillStep2, mockDatasetUpload } from "./helpers/register-step2"

// 카드 0225: 등록 2 단계 열한 물음을 1440 · 390 폭으로 한 장씩 찍는다 — 칸 목록으로 바꾸기 전 · 후 생김새 비교(픽셀)에 쓴다.
// 비교하는 쪽은 같은 시험을 두 판(앞 · 뒤)에 돌려 E2E_SHOT_DIR 아래 폴더 둘을 맞춘다. 이 시험 자신은 물음이 다 열리고 칸이 보이는지만 단언한다.
// 모두 (가짜 응답)이다: 허브 목록 · 구조를 page.route 가 흉내 낸다.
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
const ORDER = ["A1", "A2", "A3", "A4", "M1", "M2", "M3", "M4", "D1", "D2", "D4", "P1"] as const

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

for (const width of [1440, 390]) {
  test(`(가짜 응답) 2 단계 물음 열한 개를 ${width} 폭으로 찍는다 — 칸 목록 앞 · 뒤 생김새 비교용`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    await toStep2(page)
    for (let i = 0; i < ORDER.length; i++) {
      const id = ORDER[i]
      await expectOpen(page, id)
      await page.mouse.move(0, 0)
      await page.screenshot({ path: `${SHOTS}/2단계-${String(i + 1).padStart(2, "0")}-${id}-${width}.png`, fullPage: true, animations: "disabled", caret: "hide" })
      if (id === "P1") break
      await fillStep2(page, { from: id, stopAt: ORDER[i + 1], modelFile: MODEL_ZIP })
    }
  })
}
