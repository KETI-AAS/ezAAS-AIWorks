import { expect, test, type Page, type Route } from "@playwright/test"

// /register 는 옛 세 단계 흐름(AAS 업로드 → 추출 · 입력 → 등록 확인)이다.
// 허브 목록은 화면 안 견본이라 등록할 수 없고, 「파일 업로드」로 AASX 를 올리면 진짜 등록 길(aasx-uploads · model-registrations 중계)을 부른다.
// 가짜 검증 기록 · 저장은 생기지 않는다.

// 옛 흐름 2 · 3 단계를 채우는 공통 줄. 모델 자산 유형을 고르고 파일을 올린 뒤 「작성 내용 검토」까지 간다.
async function fillSteps(page: Page, opts: { assetLabel?: string; modelFile: { name: string; mimeType: string }; python?: string }) {
  await page.getByPlaceholder("데이터셋 제목을 입력해 주세요").fill("e2e 데이터셋")
  await page.getByRole("combobox").filter({ hasText: "세부 유형 선택" }).click()
  await page.getByRole("option").first().click()
  await page.getByRole("combobox").filter({ hasText: "Task 선택" }).click()
  await page.getByRole("option").first().click()
  await page.getByPlaceholder("데이터셋의 내용과 활용 목적을 설명해 주세요").fill("e2e 개요")
  await page.getByLabel("키워드 추가").fill("e2e")
  await page.getByLabel("키워드 추가").press("Enter")
  await page.locator('input[type="file"]').setInputFiles({ name: "data.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n") })
  await page.getByRole("button", { name: /다음: Model 정보/ }).click()

  await page.getByPlaceholder("모델 제목을 입력해 주세요").fill("e2e 모델")
  if (opts.assetLabel) {
    await page.getByRole("combobox").first().click() // 모델 자산 유형(트리거에는 값 이름이 보인다)
    await page.getByRole("option", { name: new RegExp(opts.assetLabel) }).click()
  }
  await page.getByRole("combobox").filter({ hasText: "Task 선택" }).click()
  await page.getByRole("option").first().click()
  await page.getByPlaceholder("모델의 목적과 활용 방식을 설명해 주세요").fill("e2e 모델 개요")
  await page.getByLabel("키워드 추가").fill("e2e")
  await page.getByLabel("키워드 추가").press("Enter")
  await page.locator('input[type="file"]').setInputFiles({ ...opts.modelFile, buffer: Buffer.from("PK-zip-bytes") })
  if (!opts.assetLabel) await page.getByPlaceholder("예: registry://models/yolov8-code:v1").fill("registry://models/e2e-code:v1")
  if (opts.python) {
    await page.getByRole("combobox").filter({ hasText: "고르지 않음" }).click()
    await page.getByRole("option", { name: opts.python }).click()
  }
  await page.getByRole("button", { name: /작성 내용 검토/ }).click()
}

const PREVIEW = {
  aasx_sha256: "ab".repeat(32),
  size_bytes: 2048,
  file_name: "e2e.aasx",
  shell_id: "urn:e2e:aas:1",
  version_label: "v7",
  aas_version: "1.0",
  product_uri: "urn:e2e:product:1",
  skipped: [],
  dataset: { name: "e2e-set", version: "v3", problem: "classification", product_aas_identifier: null, notes: [] },
}

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })

test("옛 등록 흐름: 견본 목록 → 가져오기 → 추출 · 입력 → 등록 확인(견본은 등록할 수 없음)", async ({ page }) => {
  await page.goto("/register")

  // 대역 배너 자리에 「견본」 표시와 AASX 한 화면 등록 링크
  const banner = page.getByTestId("mock-banner")
  await expect(banner).toContainText("견본")
  await expect(banner).toContainText("허브 연결 전")
  await expect(page.getByTestId("register-to-aasx")).toHaveAttribute("href", "/register/aasx")

  // 1 단계: 허브 목록(견본)에서 가져온다
  await expect(page.getByRole("heading", { name: "ezAAS 허브에서 모델 가져오기" })).toBeVisible()
  await expect(page.getByText("Motor PdM AAS")).toBeVisible()
  await page.getByText("Motor PdM AAS").locator("xpath=ancestor::div[contains(@class,'rounded-xl')][1]").getByRole("button", { name: "가져오기" }).click()
  await expect(page.getByText("ezAAS 허브에서 가져오기 완료")).toBeVisible()
  await expect(page.getByTestId("sample-notice")).toContainText("견본은 등록할 수 없음 — AASX 를 올리세요")
  await page.getByRole("button", { name: "다음", exact: true }).click()

  // 2 · 3 단계
  await expect(page.getByRole("heading", { name: "메타데이터 확인 및 입력" })).toBeVisible()
  await fillSteps(page, { modelFile: { name: "model.pt", mimeType: "application/octet-stream" } })

  // 견본으로는 등록 단추가 꺼져 있고 까닭이 보이며, 가짜 검증 기록이 생기지 않는다
  const final = page.getByTestId("register-final")
  await expect(final).toBeVisible()
  await expect(final).toBeDisabled()
  await expect(page.getByTestId("register-final-reason")).toContainText("견본은 등록할 수 없음 — AASX 를 올리세요")
  await expect(page.getByTestId("register-unused-note")).toContainText("이 값들은 등록에 쓰이지 않습니다")
  const stored = await page.evaluate(() => localStorage.getItem("ai-model-validation-records-v1"))
  expect(stored).toBeNull()
})

test("옛 화면의 링크로 AASX 한 화면 등록(/register/aasx)에 간다", async ({ page }) => {
  await page.goto("/register")
  await page.getByTestId("register-to-aasx").click()
  await expect(page).toHaveURL(/\/register\/aasx$/)
  await expect(page.getByTestId("aasx-registration")).toBeVisible()
})

// 아래 둘은 서버 응답을 흉내 낸 시험이다((가짜 응답) — 화면이 옛 칸 값을 진짜 요청 몸통으로 보내는지 · 거절을 진짜 길과 같은 말로 보이는지만 본다).
// 엔진까지 가는 진짜 판은 register-old-flow-real.spec.ts.
test("(가짜 응답) 옛 흐름: AASX 올리기 → 추출 · 입력 → 등록이 옛 칸 값을 진짜 요청 몸통으로 보내고 결과를 보인다", async ({ page }) => {
  await page.route("**/api/aasx-uploads", (route) => json(route, 200, PREVIEW))
  let sent: { headers: Record<string, string>; size: number } | null = null
  await page.route("**/api/model-registrations", (route) => {
    const req = route.request()
    sent = { headers: req.headers(), size: req.postDataBuffer()?.length ?? 0 }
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

  await page.goto("/register")
  await page.getByRole("button", { name: "파일 업로드" }).click()
  await page.locator('input[type="file"]').setInputFiles({ name: "e2e.aasx", mimeType: "application/octet-stream", buffer: Buffer.from("PK-aasx") })

  // 1 단계: 서버 미리 보기 줄(가짜 AAS 구조 없음)
  const preview = page.getByTestId("aasx-preview")
  await expect(preview).toBeVisible()
  await expect(preview).toContainText("e2e-set")
  await expect(preview).toContainText("classification")
  await expect(page.getByText("AASX 업로드 완료")).toBeVisible()
  await expect(page.getByTestId("sample-notice")).toHaveCount(0)
  await page.getByRole("button", { name: "다음", exact: true }).click()

  // 2 단계: 「AAS 에서 가져온 정보」 버전이 미리 보기 값
  await expect(page.getByText("v3", { exact: true }).first()).toBeVisible()
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "bundle.zip", mimeType: "application/zip" }, python: "3.12" })

  // 3 단계: 연결 전 글 없이 「등록」이 켜져 있다
  const final = page.getByTestId("register-final")
  await expect(final).toBeEnabled()
  await expect(final).toHaveText("등록")
  await expect(page.getByTestId("register-final-reason")).toHaveCount(0)
  await final.click()

  // 옛 칸 값이 진짜 요청 몸통의 자리로 갔다
  await expect(page.getByTestId("registration-result")).toBeVisible()
  expect(sent).not.toBeNull()
  const h = sent!.headers
  expect(h["x-aasx-sha256"]).toBe(PREVIEW.aasx_sha256)
  expect(decodeURIComponent(h["x-model-name"])).toBe("e2e 모델")
  expect(decodeURIComponent(h["x-task-type"])).toBeTruthy()
  expect(h["x-python-version"]).toBe("3.12")
  expect(h["content-type"]).toBe("application/zip")
  expect(sent!.size).toBe("PK-zip-bytes".length)

  // 진짜 결과 부품이 보인다(올리기 준비 호출 실패는 응답에 적힌 그대로)
  await expect(page.getByTestId("registration-result")).toContainText("등록했습니다")
  await expect(page.getByTestId("registration-result")).toContainText("올리기 준비를 부르지 못했습니다")
  await expect(page.getByTestId("registration-result")).toContainText("22")
  const stored = await page.evaluate(() => localStorage.getItem("ai-model-validation-records-v1"))
  expect(stored).toBeNull()
})

test("(가짜 응답) 옛 흐름: 등록이 거절되면(409) 진짜 길과 같은 말(코드 포함)로 보이고 입력은 남는다", async ({ page }) => {
  await page.route("**/api/aasx-uploads", (route) => json(route, 200, PREVIEW))
  await page.route("**/api/model-registrations", (route) =>
    json(route, 409, { error: { code: "registration.shell_exists", message: "같은 셸 · 판이 이미 등록되어 있다." } }),
  )

  await page.goto("/register")
  await page.getByRole("button", { name: "파일 업로드" }).click()
  await page.locator('input[type="file"]').setInputFiles({ name: "e2e.aasx", mimeType: "application/octet-stream", buffer: Buffer.from("PK-aasx") })
  await expect(page.getByTestId("aasx-preview")).toBeVisible()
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

test("(가짜 응답) 옛 흐름: .zip 을 못 받는 유형(가중치)은 등록 단추가 꺼지고 까닭을 말한다", async ({ page }) => {
  await page.route("**/api/aasx-uploads", (route) => json(route, 200, PREVIEW))
  await page.goto("/register")
  await page.getByRole("button", { name: "파일 업로드" }).click()
  await page.locator('input[type="file"]').setInputFiles({ name: "e2e.aasx", mimeType: "application/octet-stream", buffer: Buffer.from("PK-aasx") })
  await expect(page.getByTestId("aasx-preview")).toBeVisible()
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await fillSteps(page, { modelFile: { name: "model.pt", mimeType: "application/octet-stream" } })

  await expect(page.getByTestId("register-final")).toBeDisabled()
  await expect(page.getByTestId("register-final-reason")).toContainText("가중치")
  await expect(page.getByTestId("register-final-reason")).toContainText(".zip")
})

// 서버가 같은 검사에서 읽은 AAS 구조(environment)를 주면 1 단계가 옛 트리 뷰어로 그리고 2 단계 칸도 그 구조에서 채운다.
// 서버 응답을 흉내 낸 시험이다((가짜 응답)). 진짜 AASX 로 트리가 보이는지는 register-old-flow-real.spec.ts.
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

test("(가짜 응답) 옛 흐름 1 단계: 서버가 준 AAS 구조가 옛 트리 뷰어로 보이고 펼쳐지며, 2 단계 칸은 그 구조에서 채워진다", async ({ page }) => {
  await page.route("**/api/aasx-uploads", (route) => json(route, 200, { ...PREVIEW, environment: STRUCTURE }))
  await page.goto("/register")
  await page.getByRole("button", { name: "파일 업로드" }).click()
  await page.locator('input[type="file"]').setInputFiles({ name: "e2e.aasx", mimeType: "application/octet-stream", buffer: Buffer.from("PK-aasx") })

  // 옛 트리 뷰어(9월 모양): 제목 · 계층 · 환경 → 셸 → 서브모델
  await expect(page.getByText("AAS Hierarchy")).toBeVisible()
  await expect(page.getByText("AAS Environment", { exact: true })).toBeVisible()
  await expect(page.getByText("StructShell", { exact: true })).toBeVisible()
  await expect(page.getByText("AIDataset", { exact: true }).first()).toBeVisible()
  await expect(page.getByText("AIModelNameplate", { exact: true }).first()).toBeVisible()
  await expect(page.getByTestId("aasx-preview")).toBeVisible() // 미리 보기 줄도 남아 있다
  await expect(page.getByTestId("aasx-structure-omitted")).toHaveCount(0)

  // 펼치기: 서브모델을 펼치면 속성이 보인다
  await expect(page.getByText("Framework", { exact: true })).toHaveCount(0)
  await page
    .getByText("AIModelNameplate", { exact: true })
    .first()
    .locator("xpath=ancestor::div[contains(@class,'group')][1]")
    .getByRole("button", { name: "펼치기" })
    .click()
  await expect(page.getByText("Framework", { exact: true })).toBeVisible()

  // 2 단계: 데이터셋 버전은 구조의 「5.0」(미리 보기 값은 「v3」)
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await expect(page.getByText("5.0", { exact: true }).first()).toBeVisible()
})

test("(가짜 응답) 옛 흐름 1 단계: 구조가 응답 상한을 넘어 빠지면 까닭을 말하고 미리 보기 줄과 추출은 그대로 된다", async ({ page }) => {
  await page.route("**/api/aasx-uploads", (route) => json(route, 200, { ...PREVIEW, environment: null, environment_omitted: "too_large" }))
  await page.goto("/register")
  await page.getByRole("button", { name: "파일 업로드" }).click()
  await page.locator('input[type="file"]').setInputFiles({ name: "e2e.aasx", mimeType: "application/octet-stream", buffer: Buffer.from("PK-aasx") })

  await expect(page.getByTestId("aasx-preview")).toBeVisible()
  await expect(page.getByTestId("aasx-structure-omitted")).toContainText("구조가 커서")
  await expect(page.getByText("AAS Hierarchy")).toHaveCount(0)
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await expect(page.getByText("v3", { exact: true }).first()).toBeVisible() // 미리 보기 값으로 채움(0126 길)
})
