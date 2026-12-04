import { expect, test, type Page, type Route } from "@playwright/test"

import { fillSteps } from "./old-flow-steps"

// 카드 0146: 등록 화면 겉모양 — 오른쪽 완성 패널(필수 n/m) · 올리기 카드 상태 넷 · 묶음 검증 카드.
// 모두 (가짜 응답)이다: 허브 목록 · 구조 · 등록 · 엔진 쪽 읽기를 page.route 가 흉내 낸다. 서버 쪽 읽기(결과 주소)는 가짜 서버가 받는다:
//   node e2e/fixtures/fake-engine.mjs 3158
//   DE_API_URL=http://127.0.0.1:3158 REGISTRY_MODEL_REGISTRY_URL=http://127.0.0.1:3158 next start -H 127.0.0.1 -p 3157   (사람 스택 포트에 닿지 않는다)
// 못 보는 것: 서비스 · 엔진이 실제로 준 판정(진짜 판은 register-old-flow-real.spec.ts). 캡처는 E2E_SHOT_DIR(없으면 test-results)에 쓴다.
const SHOTS = process.env.E2E_SHOT_DIR?.trim() || "test-results"

const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })
const emptyJobs = { items: [], next_before: null }

const HUB_ITEM = {
  aas_identifier: "urn:e2e:hub:aas",
  aas_id_short: "HubAAS",
  asset_id: "urn:e2e:hub:asset",
  platform: "e2e hub",
  updated_at: "2026-11-13T05:10:23+00:00",
  submodel_count: 2,
  deleted: false,
}
const HUB_LIST = {
  items: [{ ...HUB_ITEM, instance_key: 501, name: "시험 모터 PdM", contains: ["AID", "AIMN"], status: "success" }],
  total: 1,
  total_not_deleted: 1,
  limit: 20,
  offset: 0,
  sync: { as_of: "2026-11-13T05:40:17+00:00", stalled: false, consecutive_failures: 0, last_attempt_at: "2026-11-13T05:40:17+00:00", last_error: null, newest_hub_updated_at: "2026-11-13T05:10:23+00:00" },
}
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
    { modelType: "Submodel", id: "urn:e2e:sm:model", idShort: "AIModelNameplate", submodelElements: [prop("Version", "9.9"), prop("Framework", "torch-e2e")] },
  ],
  conceptDescriptions: [],
}

const REGISTERED = {
  ai_model_id: 11,
  ai_model_version_id: 22,
  aas_composition_id: 33,
  aas_instance_id: 44,
  prepare: { job_id: 7, status: "queued" },
  prepare_error: null,
  skipped: [],
  aasx_source: "mirror",
  dataset: { ai_dataset_id: 5, aid_version_id: 8, name: "e2e 데이터", version: "1.0", reused: false, notes: [] },
}

async function useFakes(page: Page, opts: { register?: (route: Route) => Promise<void> | void; job?: object; version?: object; contract?: object } = {}) {
  await page.route("**/api/admin/jobs*", (r) => json(r, 200, emptyJobs))
  await page.route(/\/api\/hub-instances(\?.*)?$/, (r) => json(r, 200, HUB_LIST))
  await page.route(/\/api\/hub-instances\/\d+\/environment$/, (r) => json(r, 200, { instance_key: 501, deleted: false, environment: STRUCTURE }))
  await page.route("**/api/model-registrations", opts.register ?? ((r) => json(r, 201, REGISTERED)))
  await page.route("**/api/de/prep-jobs/7", (r) => json(r, 200, opts.job ?? { job_id: 7, kind: "prep", status: "succeeded", error: null }))
  await page.route("**/api/de/model-versions/22", (r) =>
    json(
      r,
      200,
      opts.version ?? {
        ai_model_version_id: 22,
        prepare: { job_id: 7, status: "succeeded", error: null, provenance: "real", scan_verdict: "clean" },
        readiness: { state: "ready", missing: [], conflicts: {} },
        serving: { state: "off", desired_state: "off", changed_at: null },
      },
    ),
  )
  await page.route("**/api/model-registrations/22/train-contract", (r) => json(r, 200, opts.contract ?? { ai_model_version_id: 22, status: "written", notice: null }))
}

async function toStep2(page: Page) {
  await page.goto("/register")
  await page.getByTestId("hub-row").first().getByRole("button", { name: /가져오기/ }).click()
  await expect(page.getByText("AAS 허브에서 가져왔습니다")).toBeVisible()
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await expect(page.getByRole("heading", { name: "메타데이터 확인 및 입력" })).toBeVisible()
}

async function fillDataset(page: Page) {
  await page.getByPlaceholder("데이터셋 제목을 입력해 주세요").fill("e2e 데이터셋")
  await page.getByRole("combobox").filter({ hasText: "세부 유형 선택" }).click()
  await page.getByRole("option").first().click()
  await page.getByRole("combobox").filter({ hasText: "과제 선택" }).click()
  await page.getByRole("option").first().click()
  await page.getByPlaceholder("데이터셋의 내용과 활용 목적을 설명해 주세요").fill("e2e 개요")
  await page.getByLabel("키워드 추가").fill("e2e")
  await page.getByLabel("키워드 추가").press("Enter")
}

const count = (page: Page) => page.getByTestId("completion-count")
const zipFile = (name: string) => ({ name, mimeType: "application/zip", buffer: Buffer.from("PK-zip-bytes") })

test("(가짜 응답) 등록 2 · 3 단계: 오른쪽 패널의 n/m 이 칸을 채울 때마다 늘고, 칸을 누르면 그 칸으로 가며, 올리기 카드는 빈 칸 · 고름 · 오류로 바뀐다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await useFakes(page)
  await toStep2(page)

  // 넓은 화면: 오른쪽 패널이 보이고 위 띠는 숨는다. 허브에서 AAS 를 골랐고 모델 자산 유형 처음 값이 모델 패키지라 둘과 공개 범위 기본값(공개)이 이미 찼다
  await expect(page.getByTestId("completion-panel")).toBeVisible()
  await expect(page.getByTestId("completion-strip")).toBeHidden()
  await expect(count(page)).toHaveText("필수 3/16 완료")
  await expect(page.getByTestId("completion-item-aas")).toHaveAttribute("data-done", "true")
  await expect(page.getByTestId("completion-item-title")).toHaveAttribute("data-done", "false")

  // 데이터셋 파일 카드: 빈 칸 → 고름 → 오류(받는 형식 밖) → 다시 고름
  const dsCard = page.getByTestId("upload-card-dataset")
  await expect(dsCard).toHaveAttribute("data-status", "empty")
  const dsInput = page.locator('input[type="file"]')
  await dsInput.setInputFiles({ name: "data.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n") })
  await expect(dsCard).toHaveAttribute("data-status", "picked")
  await expect(dsCard).toContainText("data.csv")
  await expect(dsCard).toContainText("골랐습니다")
  await dsInput.setInputFiles({ name: "tool.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") })
  await expect(dsCard).toHaveAttribute("data-status", "error")
  await expect(page.getByTestId("upload-card-dataset-message")).toContainText("받는 형식이 아닙니다")
  await dsInput.setInputFiles({ name: "data.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n") })
  await expect(dsCard).toHaveAttribute("data-status", "picked")

  // 데이터셋 정보가 비어 있으면 모델 칸으로는 못 간다(패널 칸은 막힘 · 눌러도 그대로)
  await expect(page.getByTestId("completion-item-title")).toHaveAttribute("aria-disabled", "true")
  await page.getByTestId("completion-item-title").click({ force: true }) // aria-disabled 는 Playwright 가 「안 켜짐」 으로 봐서 힘주어 누른다
  await expect(page.getByPlaceholder("데이터셋 제목을 입력해 주세요")).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/0146-넓은-2단계-데이터셋.png` })

  await fillDataset(page)
  await page.getByRole("button", { name: /다음: 모델 정보/ }).click()
  await expect(page.getByPlaceholder("모델 제목을 입력해 주세요")).toBeVisible()
  await expect(count(page)).toHaveText("필수 8/16 완료")

  // 모델 zip 카드: 빈 칸 → .tar 오류(11-28 부터 모델 패키지 칸이 받는 형식은 .zip 하나라 「받는 형식: .zip」 글) → .zip 고름
  const modelCard = page.getByTestId("upload-card-model")
  await expect(modelCard).toHaveAttribute("data-status", "empty")
  const input = page.locator('input[type="file"]')
  await input.setInputFiles({ name: "model.tar", mimeType: "application/x-tar", buffer: Buffer.from("tar") })
  await expect(modelCard).toHaveAttribute("data-status", "error")
  await expect(page.getByTestId("upload-card-model-message")).toContainText("받는 형식: .zip")
  await expect(page.getByTestId("completion-item-file")).toHaveAttribute("data-done", "false")
  await input.setInputFiles(zipFile("bundle.zip"))
  await expect(modelCard).toHaveAttribute("data-status", "picked")
  await expect(modelCard).toContainText("bundle.zip")
  await expect(count(page)).toHaveText("필수 9/16 완료")
  await expect(page.getByTestId("completion-item-file")).toHaveAttribute("data-done", "true")

  // 제목을 쓰면 하나 늘고, 패널의 칸을 누르면 그 칸으로 가서 포커스가 간다
  await page.getByPlaceholder("모델 제목을 입력해 주세요").fill("e2e 모델")
  await expect(count(page)).toHaveText("필수 10/16 완료")
  await page.getByTestId("completion-item-target").click()
  await expect(page.getByTestId("inference-target")).toBeFocused()
  await page.getByTestId("completion-item-title").click()
  await expect(page.getByPlaceholder("모델 제목을 입력해 주세요")).toBeFocused()
  await page.getByTestId("completion-item-file").click()
  await expect(modelCard.getByRole("button", { name: "다른 파일로 바꾸기" })).toBeFocused()
  await page.screenshot({ path: `${SHOTS}/0146-넓은-2단계-모델.png` })
})

test("(가짜 응답) 3 단계: 필수 n/m 이 다 차면 「등록」 이 켜지고, 비면 꺼지고 패널이 같은 수를 말한다 — 보내는 중 · 오류 카드까지", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  let tries = 0
  await useFakes(page, {
    register: async (route) => {
      tries += 1
      if (tries === 1) return json(route, 409, { error: { code: "registration.conflict", message: "같은 이름의 모델이 이미 있습니다", retryable: false } })
      await held
      return json(route, 201, REGISTERED)
    },
  })

  // (a) 추론 칸을 비운 채 3 단계: 패널 11/16 · 「등록」 꺼짐
  await toStep2(page)
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "bundle.zip", mimeType: "application/zip" }, skipInference: true })
  await expect(page.getByTestId("register-final")).toBeDisabled()
  await expect(page.getByTestId("completion-panel")).toHaveAttribute("data-ready", "false")
  await expect(count(page)).toHaveText("필수 11/16 완료")
  await expect(page.getByTestId("upload-card-send")).toHaveAttribute("data-status", "picked")

  // 패널에서 빠진 칸을 누르면 2 단계 모델 정보의 그 칸으로 돌아간다
  await page.getByTestId("completion-item-modality").click()
  await expect(page.getByTestId("inference-modality")).toBeFocused()
  await page.getByTestId("inference-modality").click()
  await page.getByRole("option", { name: /정형 데이터/ }).click()
  await page.getByTestId("inference-target").fill("label")
  await page.getByTestId("inference-names").fill("label;prob_P")
  await page.getByTestId("inference-problem").click()
  await page.getByRole("option", { name: /분류/ }).click()
  await page.getByTestId("inference-class-values").fill("O;P")
  await expect(count(page)).toHaveText("필수 16/16 완료")
  await page.getByRole("button", { name: /입력 내용 검토/ }).click()

  // (b) 다 찼다: 패널 16/16 · 「등록」 켜짐. 서비스가 거절하면 보내는 카드가 오류(서비스 글 그대로)
  await expect(count(page)).toHaveText("필수 16/16 완료")
  await expect(page.getByTestId("completion-panel")).toHaveAttribute("data-ready", "true")
  await expect(page.getByTestId("register-final")).toBeEnabled()
  await page.getByTestId("register-final").click()
  await expect(page.getByTestId("reg-error")).toBeVisible()
  await expect(page.getByTestId("upload-card-send")).toHaveAttribute("data-status", "error")
  await expect(page.getByTestId("upload-card-send-message")).toContainText("같은 이름의 모델이 이미 있습니다")
  await page.waitForTimeout(500) // 칸 색이 바뀌는 중간을 찍지 않게
  await page.screenshot({ path: `${SHOTS}/0146-넓은-3단계-서비스-오류.png` })

  // (c) 다시 누르면 요청이 도는 동안 보내는 카드가 「보내는 중」(진행률 숫자 없음) · 끝나면 결과
  await page.getByTestId("register-final").click()
  const send = page.getByTestId("upload-card-send")
  await expect(send).toHaveAttribute("data-status", "sending")
  await expect(send).toContainText("보내는 중")
  await expect(page.getByTestId("reg-error")).toHaveCount(0)
  await page.waitForTimeout(500) // 칸 색이 바뀌는 중간을 찍지 않게
  await page.screenshot({ path: `${SHOTS}/0146-넓은-3단계-보내는-중.png` })
  release()
  await expect(page.getByTestId("registration-result")).toBeVisible()
  await expect(page.getByTestId("completion-panel")).toHaveCount(0) // 결과가 나온 뒤에는 패널이 없다
})

test("(가짜 응답) 좁은 화면: 패널 대신 위 띠 한 줄이 같은 n/m 을 말한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await useFakes(page)
  await toStep2(page)
  await expect(page.getByTestId("completion-panel")).toBeHidden()
  const strip = page.getByTestId("completion-strip")
  await expect(strip).toBeVisible()
  await expect(strip).toContainText("필수 3/16 완료")
  await expect(strip).toContainText("13개 남음")
  const box = await strip.boundingBox()
  expect(box!.width).toBeLessThanOrEqual(390)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
  await page.screenshot({ path: `${SHOTS}/0146-좁은-2단계.png` })
})

test("(가짜 응답) 결과: 묶음 검증 카드가 올리기 검사 잡 · 스캔 · 명판 · 계약 · 데이터셋 줄을 받은 값 그대로 보인다(통과 · 확인 필요)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 })
  await page.addInitScript(() => window.localStorage.setItem("theme", "dark")) // 어두운 모드로 캡처
  await useFakes(page)
  await toStep2(page)
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "bundle.zip", mimeType: "application/zip" } })
  await page.getByTestId("register-final").click()

  const groups = page.getByTestId("validation-groups")
  await expect(groups).toBeVisible()
  const model = page.getByTestId("validation-card-model")
  const data = page.getByTestId("validation-card-dataset")
  await expect(model).toHaveAttribute("data-tone", "ok", { timeout: 15_000 })
  await expect(model).toContainText("검증 통과")
  await expect(page.getByTestId("validation-line-model-job")).toContainText("완료")
  await expect(page.getByTestId("validation-line-model-scan")).toContainText("이상 없음")
  await expect(page.getByTestId("validation-line-model-plate")).toContainText("확인됨")
  await expect(page.getByTestId("validation-line-model-contract")).toContainText("맞춤")
  await expect(data).toHaveAttribute("data-tone", "ok")
  await expect(page.getByTestId("validation-line-dataset-dataset")).toContainText("5 · e2e 데이터")
  await expect(page.getByTestId("validation-line-dataset-version")).toContainText("8 · 1.0")
  await expect(page.getByTestId("validation-line-dataset-notes")).toContainText("알림 없음")
  // 모델 검사 줄들은 「추론 준비 검사」 카드(prep-job) 안에 있고, 아래 「묶음 검증」 에는 데이터셋 카드만 남는다(출처 줄도 그대로)
  await expect(page.getByTestId("prep-job")).toBeVisible()
  await expect(page.getByTestId("prep-job").getByTestId("validation-card-model")).toBeVisible()
  await expect(groups.getByTestId("validation-card-model")).toHaveCount(0)
  await page.screenshot({ path: `${SHOTS}/0146-결과-어두운-모드.png`, fullPage: true })

  // 어두운 모드에서도 새 글자가 4.5 : 1 을 넘는다(글자색 · 겹친 바탕색을 계산)
  const worst = await page.evaluate(() => {
    const cv = document.createElement("canvas").getContext("2d")!
    const rgba = (c: string) => {
      cv.clearRect(0, 0, 1, 1)
      cv.fillStyle = "#000"
      cv.fillStyle = c
      cv.fillRect(0, 0, 1, 1)
      const d = cv.getImageData(0, 0, 1, 1).data
      return [d[0], d[1], d[2], d[3] / 255]
    }
    const lum = (c: number[]) => {
      const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])
    }
    const bgOf = (el: Element) => {
      const stack: number[][] = []
      for (let e: Element | null = el; e; e = e.parentElement) {
        const c = rgba(getComputedStyle(e).backgroundColor)
        if (c[3] > 0) stack.push(c)
        if (c[3] >= 1) break
      }
      let base = [255, 255, 255]
      if (stack.length === 0 || stack[stack.length - 1][3] < 1) base = rgba(getComputedStyle(document.body).backgroundColor).slice(0, 3)
      for (const c of stack.reverse()) base = base.map((v, i) => c[i] * c[3] + v * (1 - c[3]))
      return base
    }
    const out: { text: string; ratio: number }[] = []
    for (const el of Array.from(document.querySelectorAll('[data-testid="validation-groups"] *, [data-testid="validation-card-model"] *, [data-testid="upload-card-send"] *'))) {
      const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "")
      if (!own) continue
      const fg = rgba(getComputedStyle(el).color)
      const bg = bgOf(el)
      const mix = fg.slice(0, 3).map((v, i) => v * fg[3] + bg[i] * (1 - fg[3]))
      const [a, b] = [lum(mix), lum(bg)]
      out.push({ text: (el.textContent ?? "").trim().slice(0, 30), ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) })
    }
    out.sort((x, y) => x.ratio - y.ratio)
    return out.slice(0, 3)
  })
  console.log("대비 가장 낮은 셋(어두운 모드):", JSON.stringify(worst))
  expect(worst[0].ratio).toBeGreaterThanOrEqual(4.5)
})

test("(가짜 응답) 결과: 0158 확인 필요(prep.needs_review)는 검증 카드도 노랑 「확인 필요」 이고 출처 줄 · 못 담은 첨부 줄이 그대로 있다", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 })
  await useFakes(page, {
    register: (r) => json(r, 201, { ...REGISTERED, aasx_source: "mirror+hub", hub_attachments: { packed: 2, unmatched: 1, unmatched_reasons: { not_in_hub_aasx: 1 } }, dataset: { ...REGISTERED.dataset, notes: ["열 이름 두 개가 겹쳐 하나만 읽음"] } }),
    job: { job_id: 7, kind: "prep", status: "failed", error: { code: "prep.needs_review", message: "묶음 안에 run.sh 가 있다" } },
    version: {
      ai_model_version_id: 22,
      prepare: { job_id: 7, status: "failed", error: null, provenance: "real", scan_verdict: "suspicious" },
      readiness: { state: "degraded", missing: [{ what: "output_names", fill: "screen" }], conflicts: {} },
      serving: { state: "off", desired_state: "off", changed_at: null },
    },
    contract: { ai_model_version_id: 22, status: "skipped", notice: "판정이 degraded" },
  })
  await toStep2(page)
  await fillSteps(page, { assetLabel: "모델 패키지", modelFile: { name: "bundle.zip", mimeType: "application/zip" } })
  await page.getByTestId("register-final").click()

  const model = page.getByTestId("validation-card-model")
  await expect(model).toHaveAttribute("data-tone", "warn", { timeout: 15_000 })
  await expect(model).toContainText("확인 필요")
  await expect(page.getByTestId("validation-line-model-job")).toHaveAttribute("data-tone", "warn")
  await expect(page.getByTestId("validation-line-model-job")).toContainText("run.sh")
  await expect(page.getByTestId("validation-line-model-scan")).toContainText("검토 필요")
  await expect(page.getByTestId("validation-line-model-plate")).toContainText("빠진 것 1")
  await expect(page.getByTestId("validation-line-dataset-notes")).toContainText("열 이름 두 개가 겹쳐 하나만 읽음")
  await expect(page.getByTestId("validation-card-dataset")).toHaveAttribute("data-tone", "warn")
  // 예전 줄들은 지우지 않았다
  await expect(page.getByTestId("prep-job-text")).toHaveAttribute("data-tone", "warn")
  await expect(page.getByTestId("aasx-source")).toContainText("Hub 첨부 2 건")
  await expect(page.getByTestId("aasx-unmatched")).toContainText("not_in_hub_aasx")
  await page.screenshot({ path: `${SHOTS}/0146-결과-확인-필요.png`, fullPage: true })
})

test("결과 주소로 다시 연 화면도 같은 검증 카드를 쓰고, 알림을 못 받았다는 말을 지어내지 않는다 (가짜 응답)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 })
  await useFakes(page)
  await page.goto("/register/result/22")
  const model = page.getByTestId("validation-card-model")
  await expect(model).toHaveAttribute("data-tone", "ok", { timeout: 15_000 })
  await expect(page.getByTestId("validation-line-dataset-notes")).toContainText("알 수 없음")
  await expect(page.getByTestId("validation-card-dataset")).toHaveAttribute("data-tone", "wait")
})
