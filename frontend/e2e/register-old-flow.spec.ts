import { expect, test, type Route } from "@playwright/test"
import type { Page } from "@playwright/test"

import { DATASET_SHA, advanceToReview, answerA1, answerInference, expectOpen, fakeBundle, fillSteps, mockDatasetUpload, nextButton, reopen } from "./helpers/register-step2"
import { expandNode } from "./old-flow-steps"

// /register 는 옛 세 단계 흐름(허브 목록에서 AAS 고르기 → 추출 · 입력 → 등록 확인)이다. 파일 올리기 길은 없다(카드 0135).
// 허브 목록은 등록 서비스가 서버2 에 동기화된 Hub 표를 읽어 준 진짜 목록이고(hub-instances 중계), 허브 인스턴스는 키(X-Hub-Instance-Key)로만 등록한다.
// 서비스가 AAS_HUB_AASX_SOURCE=hub 인데 Hub 접속 정보가 없으면 503(registration.hub_not_configured)을 답하고 화면은 그 까닭을 말 그대로 보인다.
// 이 파일은 전부 서버 응답을 흉내 낸 시험이다((가짜 응답)). 못 보는 것: 서비스가 서버2 동기화 자료로 AASX 를 만들어 등록하는 것 · 엔진 — 진짜 판은 register-old-flow-real.spec.ts.
// 가짜 검증 기록 · 저장은 생기지 않는다.

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })

const HUB_ITEM = {
  aas_identifier: "urn:e2e:hub:aas",
  aas_id_short: "HubAAS",
  asset_id: "urn:e2e:hub:asset",
  platform: "ezAAS Hub",
  updated_at: "2026-11-13T05:10:23+00:00",
  submodel_count: 2,
  deleted: false,
}
const HUB_LIST = {
  items: [
    { ...HUB_ITEM, instance_key: 501, name: "허브 모터 PdM", contains: ["AID", "AIMN"], status: "success" },
    { ...HUB_ITEM, instance_key: 502, name: "허브 실패 인스턴스", contains: [], status: "fail" },
  ],
  total: 2,
  total_not_deleted: 2,
  limit: 20,
  offset: 0,
  sync: {
    as_of: "2026-11-13T05:40:17+00:00",
    stalled: true,
    consecutive_failures: 1464,
    last_attempt_at: "2026-11-23T08:13:53+00:00",
    last_error: "SchemaDriftError",
    newest_hub_updated_at: "2026-11-13T05:10:23+00:00",
  },
}
const HUB_LIST_URL = /\/api\/hub-instances(\?.*)?$/
const HUB_ENV_URL = /\/api\/hub-instances\/\d+\/environment$/

// 서비스가 허브 인스턴스의 AAS 구조(environment)로 준다고 흉내 내는 한 벌 — 1 단계가 옛 트리 뷰어로 그리고 2 단계 칸도 그 구조에서 채운다.
const prop = (idShort: string, value: string) => ({ modelType: "Property", idShort, valueType: "xs:string", value })
const STRUCTURE = {
  assetAdministrationShells: [
    {
      modelType: "AssetAdministrationShell",
      id: "urn:e2e:aas:1",
      idShort: "StructShell",
      assetInformation: { assetKind: "Instance" },
      submodels: [
        { type: "ModelReference", keys: [{ type: "Submodel", value: "urn:e2e:sm:ds" }] },
        { type: "ModelReference", keys: [{ type: "Submodel", value: "urn:e2e:sm:model" }] },
      ],
    },
  ],
  submodels: [
    { modelType: "Submodel", id: "urn:e2e:sm:ds", idShort: "AIDataset", submodelElements: [prop("DatasetName", "e2e-struct-set"), prop("Version", "5.0")] },
    {
      modelType: "Submodel",
      id: "urn:e2e:sm:model",
      idShort: "AIModelNameplate",
      submodelElements: [prop("Version", "9.9"), prop("Framework", "torch-e2e")],
    },
  ],
  conceptDescriptions: [],
}

// 허브 인스턴스 하나를 가져온 상태까지 가는 공통 줄: 서비스가 준 허브 목록 · 구조를 흉내 내고 /register → 첫 줄 「가져오기」 → 「가져오기 완료」.
async function importHub(page: Page, env: unknown = STRUCTURE) {
  await mockDatasetUpload(page) // 「등록」 이 먼저 부르는 데이터셋 파일 올리기(서비스 쪽은 0221 시험이 본다)
  await page.route(HUB_LIST_URL, (route) => json(route, 200, HUB_LIST))
  await page.route(HUB_ENV_URL, (route) => json(route, 200, { instance_key: 501, deleted: false, environment: env }))
  await page.goto("/register")
  await page.getByTestId("hub-row").first().getByRole("button", { name: /가져오기/ }).click()
  await expect(page.getByText("AAS 허브에서 가져왔습니다")).toBeVisible()
}

// (가짜 응답) 서비스가 준 허브 목록 · 구조를 흉내 낸다 — 화면이 진짜 목록을 부르고 그 구조를 옛 트리 · 추출로 넘기는지만 본다.
// 진짜 서비스 · 시험 스택에 넣은 허브 줄로 누르는 판은 register-old-flow-real.spec.ts · register-hub-real.spec.ts.
test("(가짜 응답) 옛 등록 흐름: 허브 목록 → 찾기 → 가져오기 → 트리 · 추출 → 등록은 허브 키로 가고 서비스가 접속 정보 없음(503)을 답하면 그 까닭을 보인다", async ({ page }) => {
  const asked: string[] = []
  let sent: Record<string, string> | null = null
  await mockDatasetUpload(page)
  await page.route("**/api/model-registrations", (route) => {
    sent = route.request().headers()
    return json(route, 503, { error: { code: "registration.hub_not_configured", message: "Hub 접속 정보가 아직 없다", retryable: false } })
  })
  await page.route(HUB_LIST_URL, (route) => {
    asked.push(route.request().url())
    return json(route, 200, HUB_LIST)
  })
  await page.route(HUB_ENV_URL, (route) => json(route, 200, { instance_key: 501, deleted: false, environment: STRUCTURE }))
  await page.goto("/register")

  // 노란 띠(MockBanner)는 없다 — 허브 목록 · 등록 모두 실제로 붙은 길이다. AASX 한 화면 링크도 없다
  await expect(page.getByTestId("mock-banner")).toHaveCount(0)
  await expect(page.getByTestId("register-to-aasx")).toHaveCount(0)

  // 1 단계: 파일 올리기 길은 화면에 없다(파일 칸 · 「파일 업로드」 단추 없음)
  await expect(page.locator('input[accept=".aasx"]')).toHaveCount(0)
  await expect(page.getByRole("button", { name: "파일 업로드" })).toHaveCount(0)

  // 1 단계: 진짜 목록(서비스 응답) · 동기화 기준 시각 · 멈춤 표시 · 상태 · 견본 없음
  await expect(page.getByRole("heading", { name: "AAS 허브에서 모델 가져오기" })).toBeVisible()
  await expect(page.getByTestId("hub-row")).toHaveCount(2)
  await expect(page.getByText("허브 모터 PdM")).toBeVisible()
  await expect(page.getByText("Motor PdM AAS")).toHaveCount(0)
  await expect(page.getByTestId("hub-sync")).toContainText("AAS 허브 목록 기준 시각")
  await expect(page.getByTestId("hub-sync")).toContainText("목록이 멈춰 있습니다")
  await expect(page.getByTestId("hub-sync")).toHaveAttribute("data-stalled", "true")
  await expect(page.getByText("AAS 허브 상태: 실패")).toBeVisible()
  const first = new URL(asked[0])
  expect(first.searchParams.get("include_deleted")).toBe("false")
  expect(first.searchParams.get("limit")).toBe("20")

  // 찾기는 서비스에 q 로 간다
  await page.getByLabel("AAS 찾기").fill("모터")
  await page.getByTestId("hub-search").click()
  await expect.poll(() => new URL(asked[asked.length - 1]).searchParams.get("q")).toBe("모터")

  // 가져오기: 구조를 받아 옛 트리로 그리고, 허브 안내 띠가 뜬다(견본 안내는 없다)
  await page.getByTestId("hub-row").first().getByRole("button", { name: /가져오기/ }).click()
  await expect(page.getByText("AAS 허브에서 가져왔습니다")).toBeVisible()
  await expect(page.getByText("AAS 계층")).toBeVisible()
  await expect(page.getByText("StructShell", { exact: true })).toHaveCount(0) // 트리는 닫힌 채 시작한다(0137)
  await expandNode(page, "AAS 환경")
  await expect(page.getByText("StructShell", { exact: true })).toBeVisible()
  await expect(page.getByTestId("hub-notice")).toContainText("AAS 허브에서 고른 AAS 로 등록합니다")
  await expect(page.getByTestId("sample-notice")).toHaveCount(0)
  await page.getByRole("button", { name: "다음", exact: true }).click()

  // 2 단계: 추출 칸은 그 구조에서 채워진다(데이터셋 버전 5.0) · 3 단계까지
  await expect(page.getByRole("heading", { name: "정보 입력 — 모델을 돌릴 계약서를 만듭니다" })).toBeVisible()
  await expect(page.getByText("5.0", { exact: true }).first()).toBeVisible()
  await fillSteps(page, { modelFile: { name: "model.zip", mimeType: "application/zip" }, assetLabel: "모델 패키지" })

  // 허브 인스턴스도 등록 단추가 켜지고, 누르면 허브 키로 간다(파일 해시 없음). 서비스가 접속 정보 없음(503)을 답하면 그 까닭(설정 이름 포함 · 파일 업로드 안내 없음)을 코드와 함께 보인다
  const final = page.getByTestId("register-final")
  await expect(final).toBeVisible()
  await expect(final).toBeEnabled()
  await expect(page.getByTestId("register-final-reason")).toHaveCount(0)
  await final.click()
  const err = page.getByTestId("reg-error")
  await expect(err).toContainText("AAS 허브에 연결할 수 없어 등록하지 못했습니다")
  await expect(err).not.toContainText("파일 업로드")
  await expect(err).toContainText("registration.hub_not_configured")
  expect(sent).not.toBeNull()
  expect(sent!["x-hub-instance-key"]).toBe("501")
  expect(sent!["x-aasx-sha256"]).toBeUndefined()
  await expect(page.getByTestId("registration-result")).toHaveCount(0)
  await expect(page.getByTestId("register-unused-note")).toContainText("그 밖에 화면에 적은 값은 등록에 쓰이지 않습니다")
  await expect(page.getByTestId("register-unused-note")).toContainText("입력 종류 · 타깃 열 · 출력 이름 · 문제 종류 · 라벨")
  const stored = await page.evaluate(() => localStorage.getItem("ai-model-validation-records-v1"))
  expect(stored).toBeNull()
})

test("(가짜 응답) 허브 목록 길이 안 되면 견본으로 돌아가지 않고 오류 글을 보인다", async ({ page }) => {
  await page.route(HUB_LIST_URL, (route) =>
    json(route, 503, { error: { code: "registration.db_unavailable", message: "DB 에 닿지 못했다", retryable: true } }),
  )
  await page.goto("/register")
  await expect(page.getByTestId("hub-list-error")).toContainText("DB 에 닿지 못했다")
  await expect(page.getByTestId("hub-list-error")).toContainText("registration.db_unavailable")
  await expect(page.getByTestId("hub-row")).toHaveCount(0)
  await expect(page.getByText("Motor PdM AAS")).toHaveCount(0)
})

test("(가짜 응답) 구조가 너무 큰 허브 인스턴스는 가져오지 않고 까닭을 그 줄에 말한다", async ({ page }) => {
  await page.route(HUB_LIST_URL, (route) => json(route, 200, HUB_LIST))
  await page.route(HUB_ENV_URL, (route) =>
    json(route, 200, { instance_key: 501, deleted: false, environment: null, environment_omitted: "too_large" }),
  )
  await page.goto("/register")
  await page.getByTestId("hub-row").first().getByRole("button", { name: /가져오기/ }).click()
  await expect(page.getByTestId("hub-import-error")).toContainText("너무 커서")
  await expect(page.getByText("AAS 계층")).toHaveCount(0)
  await expect(page.getByText("AAS 허브에서 가져왔습니다")).toHaveCount(0)
})

test("/register/aasx 는 없다(404) — AASX 한 화면 등록은 지워졌다", async ({ page }) => {
  const res = await page.goto("/register/aasx")
  expect(res?.status()).toBe(404)
  await expect(page.getByTestId("aasx-registration")).toHaveCount(0)
})

// 아래 셋은 서버 응답을 흉내 낸 시험이다((가짜 응답) — 허브에서 가져온 뒤 화면이 옛 칸 값을 진짜 요청 몸통(허브 키 머리글)으로 보내는지 · 거절을 진짜 길과 같은 말로 보이는지만 본다).
// 엔진까지 가는 진짜 판은 register-old-flow-real.spec.ts.
test("(가짜 응답) 옛 흐름: 허브 인스턴스 가져오기 → 추출 · 입력 → 등록이 옛 칸 값을 진짜 요청 몸통으로 보내고 결과를 보인다", async ({ page }) => {
  let sent: { headers: Record<string, string>; size: number; uploadsBefore: number } | null = null
  await page.route("**/api/model-registrations", (route) => {
    const req = route.request()
    sent = { headers: req.headers(), size: req.postDataBuffer()?.length ?? 0, uploadsBefore: uploads.length }
    return json(route, 200, {
      ai_model_id: 11,
      ai_model_version_id: 22,
      aas_composition_id: 33,
      aas_instance_id: 44,
      prepare: null,
      prepare_error: { code: "prepare.unavailable", status: 503 },
      skipped: [],
      dataset: { ai_dataset_id: 55, aid_version_id: 66, name: "e2e-set", version: "3", reused: false, notes: [] },
    })
  })

  await importHub(page)
  const uploads = await mockDatasetUpload(page) // importHub 의 흉내 위에 겹쳐, 올린 파일을 이 시험이 센다
  // 1 단계: 허브에서 가져옴(견본 안내 없음)
  await expect(page.getByTestId("hub-notice")).toBeVisible()
  await expect(page.getByTestId("sample-notice")).toHaveCount(0)
  await page.getByRole("button", { name: "다음", exact: true }).click()

  // 2 단계: 「AAS 에서 가져온 정보」 버전이 허브 구조의 값
  await expect(page.getByText("5.0", { exact: true }).first()).toBeVisible()
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "bundle.zip", mimeType: "application/zip" }, python: "3.12" })

  // 3 단계: 「등록」이 켜져 있다
  const final = page.getByTestId("register-final")
  await expect(final).toBeEnabled()
  await expect(final).toHaveText("등록")
  await expect(page.getByTestId("register-final-reason")).toHaveCount(0)
  await final.click()

  // 옛 칸 값이 진짜 요청 몸통의 자리로 갔다. 파일 해시 없이 허브 키로 간다
  await expect(page.getByTestId("registration-result")).toBeVisible()
  expect(sent).not.toBeNull()
  const h = sent!.headers
  expect(h["x-hub-instance-key"]).toBe("501")
  expect(h["x-aasx-sha256"]).toBeUndefined()
  expect(decodeURIComponent(h["x-model-name"])).toBe("e2e 모델")
  expect(decodeURIComponent(h["x-task-type"])).toBeTruthy()
  expect(h["x-python-version"]).toBe("3.12")
  // 추론 세 칸: 이 구조에는 미리 채울 값이 없어 모두 화면에서 적은 값(screen)이다
  expect(JSON.parse(decodeURIComponent(h["x-inference-fields"]))).toEqual({
    modality: { value: "tabular", source: "screen" },
    output_target: { value: "label", source: "screen" },
    output_dimensions: { value: ["label", "prob_P"], source: "screen" },
    problem: { value: "classification", source: "screen" },
    class_values: { value: ["O", "P"], source: "screen" },
  })
  expect(h["content-type"]).toBe("application/zip")
  expect(sent!.size).toBe((await fakeBundle()).length)
  // 데이터셋 파일은 등록보다 먼저 한 번 올라가고(0221), 지문 · 세부 유형 · 태스크만 머리글로 간다
  expect(sent!.uploadsBefore).toBe(1)
  expect(uploads).toEqual([{ fileName: "data.csv", bytes: "a,b\n1,2\n".length }])
  expect(h["x-dataset-sha256"]).toBe(DATASET_SHA)
  expect(decodeURIComponent(h["x-dataset-detail-type"])).toBeTruthy()
  expect(decodeURIComponent(h["x-dataset-task"])).toBeTruthy()

  // 진짜 결과 부품이 보인다(올리기 준비 호출 실패는 응답에 적힌 그대로)
  await expect(page.getByTestId("registration-result")).toContainText("등록했습니다")
  await expect(page.getByTestId("registration-result")).toContainText("추론 준비를 시작하지 못했습니다")
  await expect(page.getByTestId("registration-result")).toContainText("22")
  const stored = await page.evaluate(() => localStorage.getItem("ai-model-validation-records-v1"))
  expect(stored).toBeNull()
})

test("(가짜 응답) 옛 흐름: 등록이 거절되면(409) 진짜 길과 같은 말(코드 포함)로 보이고 입력은 남는다", async ({ page }) => {
  await page.route("**/api/model-registrations", (route) =>
    json(route, 409, { error: { code: "registration.shell_exists", message: "같은 셸 · 판이 이미 등록되어 있다." } }),
  )

  await importHub(page)
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "bundle.zip", mimeType: "application/zip" } })

  await page.getByTestId("register-final").click()
  const err = page.getByTestId("reg-error")
  await expect(err).toContainText("등록하지 못했습니다")
  await expect(err).toContainText("같은 셸 · 판이 이미 등록되어 있다.")
  await expect(err).toContainText("registration.shell_exists")
  await expect(page.getByTestId("register-final")).toBeEnabled()
  await expect(page.getByTestId("registration-result")).toHaveCount(0)
})

test("(가짜 응답) 옛 흐름: 데이터셋 파일은 필수라 고르기 전에는 다음으로 못 가고, 모델 자산 유형은 처음부터 모델 패키지다", async ({ page }) => {
  await importHub(page)
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await answerA1(page)
  await answerInference(page)
  await expectOpen(page, "M1")
  await page.getByTestId("asset-type-details").locator("summary").click()
  await expect(page.getByTestId("asset-type-details").getByRole("combobox")).toContainText("모델 패키지")
  await page.getByTestId("asset-type-details").locator("summary").click()
  await fillSteps(page, { from: "M1", stopAt: "D1", modelFile: { name: "model.zip", mimeType: "application/zip" } })
  await expectOpen(page, "D1")
  await expect(page.getByTestId("step2-question-title")).toContainText("데이터셋 파일을 올려 주세요")
  await expect(nextButton(page)).toBeDisabled() // 데이터셋 파일을 고르지 않았다
  await page.locator('input[type="file"]').setInputFiles({ name: "data.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n") })
  await expect(nextButton(page)).toBeEnabled()
})

test("(가짜 응답) 옛 흐름: .zip 을 못 받는 유형(가중치)은 등록 단추가 꺼지고 까닭을 말한다", async ({ page }) => {
  await importHub(page)
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await fillSteps(page, { assetLabel: "가중치", modelFile: { name: "model.pt", mimeType: "application/octet-stream" } })

  await expect(page.getByTestId("register-final")).toBeDisabled()
  await expect(page.getByTestId("register-final-reason")).toContainText("가중치")
  await expect(page.getByTestId("register-final-reason")).toContainText(".zip")
})

test("(가짜 응답) 옛 흐름: 추론 칸이 비어 있으면 그 물음에서 다음이 꺼지고 까닭이 보인다(3 단계까지 못 간다)", async ({ page }) => {
  await importHub(page)
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await answerA1(page)

  const reason = "추론에 필요한 칸(입력 종류 · 타깃 열 · 출력 이름 · 문제 종류, 분류면 라벨)을 채워야 등록할 수 있습니다."
  await expectOpen(page, "A2")
  await expect(nextButton(page)).toBeDisabled()
  await expect(page.getByTestId("inference-gap")).toHaveText(reason)
  await page.getByTestId("inference-modality").click()
  await page.getByRole("option", { name: /정형 데이터/ }).click()
  await nextButton(page).click()

  await expectOpen(page, "A3")
  await expect(nextButton(page)).toBeDisabled()
  await page.getByTestId("inference-target").fill("label")
  await expect(nextButton(page)).toBeDisabled() // 출력 이름이 아직 없다
  await page.getByTestId("inference-names").fill("label;prob_P")
  await nextButton(page).click()

  await expectOpen(page, "A4")
  await expect(nextButton(page)).toBeDisabled()
  await page.getByTestId("inference-problem").click()
  await page.getByRole("option", { name: /분류/ }).click()
  await expect(nextButton(page)).toBeDisabled() // 분류인데 분류 값이 아직 없다
  await page.getByTestId("inference-class-values").fill("O;P")
  await expect(nextButton(page)).toBeEnabled()
})

test("(가짜 응답) 옛 흐름: 문제 종류를 회귀로 고르면 클래스 값 칸이 꺼지고 값 없이도 등록 단추가 켜지며 몸통에는 빈 목록이 간다", async ({ page }) => {
  let sent: Record<string, string> | null = null
  await page.route("**/api/model-registrations", (route) => {
    sent = route.request().headers()
    return json(route, 409, { error: { code: "registration.shell_exists", message: "같은 셸 · 판이 이미 등록되어 있다." } })
  })
  await importHub(page)
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "model.zip", mimeType: "application/zip" }, problem: "regression" })

  await expect(page.getByTestId("register-final")).toBeEnabled()
  await expect(page.getByTestId("register-final-reason")).toHaveCount(0)
  await page.getByTestId("register-final").click()
  await expect(page.getByTestId("reg-error")).toBeVisible()
  const fields = JSON.parse(decodeURIComponent(sent!["x-inference-fields"]))
  expect(fields.problem).toEqual({ value: "regression", source: "screen" })
  expect(fields.class_values).toEqual({ value: [], source: "screen" })

  // 2 단계 문제 종류 물음으로 돌아가 보면 클래스 값 칸은 꺼져 있고 까닭 글이 보인다
  await page.getByRole("button", { name: "이전", exact: true }).click()
  await reopen(page, "A4")
  await expect(page.getByTestId("inference-class-values")).toBeDisabled()
  await expect(page.getByTestId("inference-class-values-origin")).toHaveText("회귀 모델은 라벨이 없습니다")
})

// (가짜 응답) 모델 「태스크」 와 추론 칸 「문제 종류」 맞대기(0203): 다르면 알림 한 줄뿐 — 등록 단추 · 요청 몸통은 그대로다.
// fillSteps 는 과제 목록의 첫 항목(분류)을 고른다.
const toModelStep = async (page: Page) => {
  await page.getByRole("button", { name: "이전", exact: true }).click()
  await reopen(page, "M3") // 제목 · 태스크 물음 — 알림은 여기 있다
}

test("(가짜 응답) 옛 흐름: 태스크(분류)와 문제 종류(회귀)가 다르면 알림 한 줄이 보이고 등록은 같은 몸통으로 그대로 간다", async ({ page }) => {
  let sent: { headers: Record<string, string>; size: number } | null = null
  await page.route("**/api/model-registrations", (route) => {
    const req = route.request()
    sent = { headers: req.headers(), size: req.postDataBuffer()?.length ?? 0 }
    return json(route, 409, { error: { code: "registration.shell_exists", message: "같은 셸 · 판이 이미 등록되어 있다." } })
  })
  await importHub(page)
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "model.zip", mimeType: "application/zip" }, problem: "regression" })

  await toModelStep(page)
  await expect(page.getByTestId("task-mismatch")).toHaveCount(1)
  await expect(page.getByTestId("task-mismatch")).toHaveText(
    "고른 태스크 분류 · 추론 칸 문제 종류 회귀 — 서로 다릅니다. 홈 · 목록 배지는 태스크를 따릅니다",
  )
  for (const width of [1440, 1280, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.getByTestId("task-mismatch")).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} 폭 가로 넘침`).toBe(0)
  }
  await page.setViewportSize({ width: 1280, height: 720 })
  await advanceToReview(page)
  await expect(page.getByTestId("register-final")).toBeEnabled()
  await expect(page.getByTestId("register-final-reason")).toHaveCount(0)
  await page.getByTestId("register-final").click()
  await expect(page.getByTestId("reg-error")).toBeVisible()

  const h = sent!.headers
  expect(h["x-task-type"]).toBe("Classification")
  expect(JSON.parse(decodeURIComponent(h["x-inference-fields"]))).toEqual({
    modality: { value: "tabular", source: "screen" },
    output_target: { value: "label", source: "screen" },
    output_dimensions: { value: ["label", "prob_P"], source: "screen" },
    problem: { value: "regression", source: "screen" },
    class_values: { value: [], source: "screen" },
  })
  expect(h["x-hub-instance-key"]).toBe("501")
  expect(h["content-type"]).toBe("application/zip")
  expect(sent!.size).toBe((await fakeBundle()).length)
})

test("(가짜 응답) 옛 흐름: 태스크와 문제 종류가 같으면 알림이 없고, 과제를 바꾸면 그 자리에서 나타난다", async ({ page }) => {
  await importHub(page)
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "model.zip", mimeType: "application/zip" } })

  await toModelStep(page)
  await expect(page.getByTestId("answered-A4")).toContainText("분류")
  await expect(page.getByTestId("task-mismatch")).toHaveCount(0)

  await page.locator('[data-reg-field="task"]').click()
  await page.getByRole("option", { name: "회귀", exact: true }).click()
  await expect(page.getByTestId("task-mismatch")).toContainText("고른 태스크 회귀 · 추론 칸 문제 종류 분류")
})

test("(가짜 응답) 옛 흐름: 알림 곁의 「문제 종류로 돌아가기」 는 문제 종류 물음을 열고, 고친 뒤 다음으로 내려오면 알림이 사라진다", async ({ page }) => {
  await importHub(page)
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "model.zip", mimeType: "application/zip" }, problem: "regression" })

  await toModelStep(page)
  await expect(page.getByTestId("task-mismatch")).toBeVisible()
  await page.getByTestId("task-mismatch-back").click()
  await expectOpen(page, "A4")
  await page.getByTestId("inference-problem").click()
  await page.getByRole("option", { name: /분류/ }).click()
  await page.getByTestId("inference-class-values").fill("O;P")
  for (const id of ["M1", "M2", "M3"] as const) {
    await nextButton(page).click()
    await expectOpen(page, id)
  }
  await expect(page.getByTestId("task-mismatch")).toHaveCount(0)
})

// AAS 가 입력 종류 · 출력 이름을 엔진이 읽는 꼴로 이미 갖고 있는 구조: 이름판 Inputs / KindOfInput · Outputs / Dimension1 / Result, 데이터셋 Metadata / TargetVariable.
test("(가짜 응답) 옛 흐름: 문제 종류를 바꾼 뒤 제목 물음으로 오면 알림이 보이고, 과제 목록의 OCR 은 우리말 이름이다", async ({ page }) => {
  await importHub(page)
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "model.zip", mimeType: "application/zip" } })

  await page.getByRole("button", { name: "이전", exact: true }).click()
  await reopen(page, "A4")
  await expect(page.getByTestId("task-mismatch-problem")).toHaveCount(0) // 문제 종류 물음에는 알림이 없다 — 알림은 제목 · 태스크 물음 한 곳
  await page.getByTestId("inference-problem").click()
  await page.getByRole("option", { name: "회귀", exact: true }).click()
  for (const id of ["M1", "M2", "M3"] as const) {
    await nextButton(page).click()
    await expectOpen(page, id)
  }
  const notice = page.getByTestId("task-mismatch")
  await expect(notice).toHaveText("고른 태스크 분류 · 추론 칸 문제 종류 회귀 — 서로 다릅니다. 홈 · 목록 배지는 태스크를 따릅니다")
  // 물음을 넘기면 부드러운 스크롤이 돈다 — 두 자리를 한 그림(같은 순간)에서 재야 스크롤 도중에도 위아래가 맞다
  const [noticeTop, taskTop] = await page.evaluate(() => [
    document.querySelector('[data-testid="task-mismatch"]')!.getBoundingClientRect().top,
    document.querySelector('[data-reg-field="task"]')!.getBoundingClientRect().top,
  ])
  expect(noticeTop).toBeGreaterThan(taskTop)

  await page.locator('[data-reg-field="task"]').click()
  await expect(page.getByRole("option", { name: "문자 인식(OCR)", exact: true })).toBeVisible()
})

test("(가짜 응답) 등록 걸음 띠의 이름은 390 폭에서 잘리지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await importHub(page)
  const labels = page.getByTestId("register-step-label")
  await expect(labels).toHaveText(["AAS 고르기", "정보 입력", "등록 확인"])
  expect(await labels.evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent))).toEqual([])
  // 접히지도 않는다: 이름마다 한 줄
  expect(await labels.evaluateAll((els) => els.filter((e) => e.getClientRects().length !== 1 || e.getBoundingClientRect().height > 24).map((e) => e.textContent))).toEqual([])
})

test("(가짜 응답) 등록 걸음 띠가 넘치면 가로로 끌 수 있고 지금 걸음이 띠 안에 보인다", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 })
  await importHub(page)
  const strip = page.getByTestId("register-steps")
  const inStrip = (step: number) =>
    strip.evaluate((el, n) => {
      const box = el.getBoundingClientRect()
      const at = el.querySelector(`[data-step="${n}"]`)!.getBoundingClientRect()
      return at.left >= box.left - 1 && at.right <= box.right + 1
    }, step)
  expect(await strip.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
  await expect.poll(() => inStrip(1)).toBe(true)

  await page.getByRole("button", { name: "다음", exact: true }).click()
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "model.zip", mimeType: "application/zip" } })
  await expect.poll(() => inStrip(3)).toBe(true)
  expect(await strip.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  // 띠만 옆으로 밀린다 — 화면 전체는 옆으로 넘치지 않는다
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
})

const coll = (idShort: string, ...value: unknown[]) => ({ modelType: "SubmodelElementCollection", idShort, value })
const PREFILLED = {
  ...STRUCTURE,
  submodels: [
    { modelType: "Submodel", id: "urn:e2e:sm:ds", idShort: "AIDatasetForManufacturing", submodelElements: [coll("Metadata", prop("TargetVariable", "label"))] },
    {
      modelType: "Submodel",
      id: "urn:e2e:sm:model",
      idShort: "AIModelNameplateForManufacturing",
      submodelElements: [coll("Inputs", prop("KindOfInput", "tabular")), coll("Outputs", coll("Dimension1", prop("Result", "label;prob_P")))],
    },
  ],
}

// (가짜 응답) AAS 에서 가져온 입력 종류 · 출력 이름은 읽기만(엔진이 AAS 값을 먼저 읽는다), 출력 대상 · 문제 종류 · 클래스 값은 그대로 고칠 수 있다.
// 비어 있는 칸(이 구조에 없는 문제 종류 · 클래스 값, 그리고 AAS 값이 없는 구조의 입력 종류 · 출력 이름)은 적을 수 있다.
test("(가짜 응답) 옛 흐름: AAS 에서 가져온 입력 종류 · 출력 이름은 꺼져 있고, 빈 칸은 적을 수 있다", async ({ page }) => {
  await importHub(page, PREFILLED)
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await answerA1(page)

  await expectOpen(page, "A2")
  await expect(page.getByTestId("inference-modality")).toBeDisabled()
  await expect(page.getByTestId("inference-modality-origin")).toContainText("AAS 에서")
  await expect(page.getByTestId("inference-modality-locked")).toBeVisible()
  await nextButton(page).click() // AAS 가 채운 칸이라 바로 다음으로 간다

  await expectOpen(page, "A3")
  await expect(page.getByTestId("inference-names")).toBeDisabled()
  await expect(page.getByTestId("inference-names")).toHaveValue("label;prob_P")
  await expect(page.getByTestId("inference-names-origin")).toContainText("AAS 에서")
  // 화면 값이 이기는 칸은 그대로 고칠 수 있다
  await expect(page.getByTestId("inference-target")).toBeEnabled()
  await nextButton(page).click()

  await expectOpen(page, "A4")
  await expect(page.getByTestId("inference-problem")).toBeEnabled()
  // 문제 종류 · 클래스 값은 이 구조에 없어 비어 있고, 적으면 받는다
  await page.getByTestId("inference-problem").click()
  await page.getByRole("option", { name: /분류/ }).click()
  await page.getByTestId("inference-class-values").fill("O;P")
  await expect(page.getByTestId("inference-class-values")).toHaveValue("O;P")
})

test("(가짜 응답) 옛 흐름: AAS 에 값이 없으면 입력 종류 · 출력 이름이 켜져 있어 적을 수 있다", async ({ page }) => {
  await importHub(page) // STRUCTURE 에는 추론 칸 값이 없다
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await answerA1(page)

  await expectOpen(page, "A2")
  await expect(page.getByTestId("inference-modality")).toBeEnabled()
  await page.getByTestId("inference-modality").click()
  await page.getByRole("option", { name: /정형 데이터/ }).click()
  await nextButton(page).click()
  await expectOpen(page, "A3")
  await expect(page.getByTestId("inference-names")).toBeEnabled()
  await page.getByTestId("inference-names").fill("label;prob_P")
  await expect(page.getByTestId("inference-names")).toHaveValue("label;prob_P")
  await expect(page.getByTestId("inference-names-origin")).toHaveText("직접 입력")
})

// 서비스가 준 AAS 구조는 1 단계가 옛 트리 뷰어로 그리고 2 단계 칸도 그 구조에서 채운다(서버 응답을 흉내 낸 시험). 진짜 허브 줄로 트리가 보이는지는 register-old-flow-real.spec.ts.
test("(가짜 응답) 옛 흐름 1 단계: 서비스가 준 AAS 구조가 옛 트리 뷰어로 보이고 펼쳐지며, 2 단계 칸은 그 구조에서 채워진다", async ({ page }) => {
  await importHub(page)

  // 옛 트리 뷰어(9월 모양): 제목 · 뿌리 줄. 처음엔 모든 마디가 닫혀 뿌리만 보인다(0137)
  await expect(page.getByText("AAS 계층")).toBeVisible()
  await expect(page.getByText("AAS 환경", { exact: true })).toBeVisible()
  await expect(page.getByText("StructShell", { exact: true })).toHaveCount(0)
  await expect(page.getByText("AIDataset", { exact: true })).toHaveCount(0)
  await expect(page.getByText("AIModelNameplate", { exact: true })).toHaveCount(0)

  // 뿌리를 누르면 한 단: 셸만 보인다(서브모델은 아직 닫힘)
  await expandNode(page, "AAS 환경")
  await expect(page.getByText("StructShell", { exact: true })).toBeVisible()
  await expect(page.getByText("AIModelNameplate", { exact: true })).toHaveCount(0)
  // 셸을 누르면 서브모델이 보인다 · 속성은 아직 닫힘
  await expandNode(page, "StructShell")
  await expect(page.getByText("AIDataset", { exact: true }).first()).toBeVisible()
  await expect(page.getByText("AIModelNameplate", { exact: true }).first()).toBeVisible()
  await expect(page.getByText("Framework", { exact: true })).toHaveCount(0)
  // 펼치기: 서브모델을 펼치면 속성이 보이고, 다른 서브모델은 닫힌 채다
  await expandNode(page, "AIModelNameplate")
  await expect(page.getByText("Framework", { exact: true })).toBeVisible()
  await expect(page.getByText("DatasetName", { exact: true })).toHaveCount(0)
  // 다시 누르면 접힌다 · 다른 마디(셸)는 열린 채
  await page
    .getByText("AIModelNameplate", { exact: true })
    .first()
    .locator("xpath=ancestor::div[contains(@class,'group')][1]")
    .getByRole("button", { name: "접기" })
    .click()
  await expect(page.getByText("Framework", { exact: true })).toHaveCount(0)
  await expect(page.getByText("AIDataset", { exact: true }).first()).toBeVisible()

  // 2 단계: 데이터셋 버전은 구조의 「5.0」
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await expect(page.getByText("5.0", { exact: true }).first()).toBeVisible() // A1: AAS 에 적힌 학습 데이터 판
  // 데이터 카테고리 아래 출처 글(D2)은 한글 이름 + 고정폭 규격 경로
  await fillSteps(page, { from: "A1", stopAt: "D2", modelFile: { name: "model.zip", mimeType: "application/zip" } })
  await expect(page.getByText("AAS 파일 형식 칸(Metadata.Filetype):")).toBeVisible()
  await expect(page.getByText("AAS Metadata")).toHaveCount(0)
  // 고른 데이터셋 파일에서 읽은 값(0234 · 가짜 요약)
  await expect(page.getByTestId("dataset-summary")).toContainText("행 수")
})
