import { expect, test, type Page, type Route } from "@playwright/test"

import { answerA1, answerDatasetIntro, answerDatasetShape, answerInference, answerModelIntro, answerModelTitle, answerPython, expectOpen, fakeBundle, fillStep2, fillSteps, mockDatasetUpload, nextButton, openZipField } from "./helpers/register-step2"

// 등록 화면 겉모양: 9월 꼴 파일 칸(점선 상자 · 찾아보기 · 제거) · 완성 패널 없음(registry 0214) · 묶음 검증 카드(0146).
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
  await mockDatasetUpload(page) // 「등록」 이 먼저 부르는 데이터셋 파일 올리기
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
  await expect(page.getByRole("heading", { name: "정보 입력 — 모델을 돌릴 계약서를 만듭니다" })).toBeVisible()
}

const zipFile = async (name: string) => ({ name, mimeType: "application/zip", buffer: await fakeBundle() })
const csvFile = { name: "data.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n") }
const EMPTY = "파일을 선택해 주세요"

async function noPanel(page: Page) {
  await expect(page.getByTestId("completion-panel")).toHaveCount(0)
  await expect(page.getByTestId("completion-strip")).toHaveCount(0)
}

/** 파일 칸에 파일을 끌어 놓는다(고르기 창을 거치지 않는 길). */
async function drop(page: Page, testId: string, name: string) {
  const data = await page.evaluateHandle((n) => {
    const dt = new DataTransfer()
    dt.items.add(new File(["PK-zip-bytes"], n))
    return dt
  }, name)
  await page.getByTestId(testId).dispatchEvent("drop", { dataTransfer: data })
}

test("(가짜 응답) 등록 2 단계: 완성 패널이 없고, 파일 칸은 점선 상자로 고르기 · 끌어 놓기 · 제거가 된다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await useFakes(page)
  await toStep2(page)
  await noPanel(page)
  await answerA1(page)
  await answerInference(page)

  // 모델 zip 칸: 빈 칸 → .tar(상자 아래 까닭 글) → 제거 → .zip
  await expectOpen(page, "M1")
  await openZipField(page)
  const model = page.getByTestId("asset-file-model")
  await expect(model).toContainText(EMPTY)
  await expect(model).toHaveAttribute("data-status", "empty")
  await expect(model).toHaveCSS("border-top-style", "dashed")
  await expect(model).not.toHaveClass(/destructive/) // 손대기 전의 빈 필수 칸에 빨강 없음(0253)
  await expect(model).toContainText("찾아보기")
  await expect(model.getByRole("button", { name: "제거" })).toHaveCount(0)
  await expect(nextButton(page)).toBeDisabled() // 파일을 고르기 전에는 다음 물음으로 못 간다
  const zipInput = model.locator('input[type="file"]')
  await zipInput.setInputFiles({ name: "model.tar", mimeType: "application/x-tar", buffer: Buffer.from("tar") })
  await expect(model).toHaveAttribute("data-status", "error")
  await expect(page.getByTestId("asset-file-model-message")).toContainText("받는 형식: .zip")
  await expect(model).toContainText("model.tar")
  await expect(page.getByTestId("asset-file-model-state")).toHaveText("3 B · 오류")
  await expect(model).toHaveClass(/border-destructive/)
  await model.getByRole("button", { name: "제거" }).click()
  await expect(model).toContainText(EMPTY)
  await zipInput.setInputFiles(await zipFile("bundle.zip"))
  await expect(model).toHaveAttribute("data-status", "picked")
  await expect(model).toContainText("bundle.zip")
  await expect(page.getByTestId("asset-file-model-state")).toContainText("파일 확인됨")
  await expect(model).toHaveClass(/border-success/)
  await expect(model).toHaveCSS("border-top-style", "solid")
  await expect(model.getByRole("button", { name: "제거" })).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/0224-2단계-모델-파일-1440.png`, fullPage: true })
  await nextButton(page).click()
  await answerPython(page)
  await answerModelTitle(page)
  await answerModelIntro(page)
  await noPanel(page)

  // 데이터셋 파일 칸: 빈 칸 → 고름(이름 · 제거) → 꼴은 가리지 않는다(.exe 도 이름만) → 제거 → 빈 칸 → 같은 파일 다시 → 끌어 놓기
  await expectOpen(page, "D1")
  const input = page.locator('input[type="file"]')
  const ds = page.getByTestId("asset-file-dataset")
  await expect(ds).toContainText(EMPTY)
  await expect(ds).toHaveAttribute("data-status", "empty")
  await expect(ds).toContainText("찾아보기")
  await expect(ds).toHaveCSS("border-top-style", "dashed")
  await expect(ds.getByRole("button", { name: "제거" })).toHaveCount(0)
  await expect(nextButton(page)).toBeDisabled() // 데이터셋 파일은 필수라 고르기 전에는 못 간다
  await input.setInputFiles(csvFile)
  await expect(ds).toHaveAttribute("data-status", "picked")
  await expect(ds).toContainText("data.csv")
  await expect(page.getByTestId("asset-file-dataset-state")).toContainText("선택됨") // 내용을 점검하지 않는 칸은 「확인됨」 이라 하지 않는다
  await input.setInputFiles({ name: "tool.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") })
  await expect(ds).toHaveAttribute("data-status", "picked")
  await expect(page.getByTestId("asset-file-dataset-message")).toHaveCount(0)
  await expect(ds).toContainText("tool.exe")
  await ds.getByRole("button", { name: "제거" }).click()
  await expect(ds).toContainText(EMPTY)
  await expect(nextButton(page)).toBeDisabled()
  await input.setInputFiles(csvFile)
  await expect(ds).toHaveAttribute("data-status", "picked")
  await expect(ds).toContainText("data.csv")
  await drop(page, "asset-file-dataset", "dropped.csv")
  await expect(ds).toContainText("dropped.csv")
  await page.screenshot({ path: `${SHOTS}/0224-2단계-데이터셋-파일-1440.png`, fullPage: true })
  await nextButton(page).click()
  await answerDatasetShape(page)

  // 데이터셋 소개가 비어 있으면 검토로는 못 간다
  await expectOpen(page, "D4")
  await expect(nextButton(page)).toBeDisabled()
  // 개요 칸은 미리 채우지 않는다(0256) — 이름 · 키워드는 미리 찰 수 있어 개요 칸만 본다
  const summaryOk = page.locator('[data-reg-field="dsSummary"]').locator("..").getByTestId("field-ok")
  await expect(summaryOk).toHaveCount(0) // 빈 글 칸에는 표시가 없다
  await page.locator('[data-reg-field="dsSummary"]').fill("요약")
  await expect(summaryOk).toHaveText("입력됨")
  await page.screenshot({ path: `${SHOTS}/0253-글-칸-확인-1440.png`, fullPage: true })
  await answerDatasetIntro(page)
  // 맨 끝 물음(AI 페어 공개 범위)은 처음 값 「비공개」 로 채워져 있어 바로 검토로 간다
  await expectOpen(page, "P1")
  await expect(page.getByTestId("step2-next")).toContainText("입력 내용 검토")
  await expect(nextButton(page)).toBeEnabled()
})

test("(가짜 응답) 3 단계: 추론 칸이 비면 다음 물음이 막히고 까닭을 말하며, 다 차면 「등록」 이 켜진다 — 서비스 거절 · 보내는 중까지", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  let release: () => void = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  let tries = 0
  let sent = ""
  await useFakes(page, {
    register: async (route) => {
      tries += 1
      sent = route.request().postDataBuffer()?.toString() ?? ""
      if (tries === 1) return json(route, 409, { error: { code: "registration.conflict", message: "같은 이름의 모델이 이미 있습니다", retryable: false } })
      await held
      return json(route, 201, REGISTERED)
    },
  })

  // (a) 추론 칸을 비우면 다음 물음으로 못 가고 까닭이 보인다(3 단계까지 못 간다), 패널 없음
  await toStep2(page)
  await answerA1(page)
  await expectOpen(page, "A2")
  await expect(nextButton(page)).toBeDisabled()
  await expect(page.getByTestId("inference-gap")).toContainText("추론에 필요한 칸")
  await noPanel(page)
  await fillStep2(page, { from: "A2", assetLabel: "모델 패키지", modelFile: { name: "bundle.zip", mimeType: "application/zip" } })

  // (b) 다 찼다: 「등록」 켜짐. 서비스가 거절하면 서비스 글 그대로
  await expect(page.getByTestId("register-final")).toBeEnabled()
  await expect(page.getByTestId("register-final-reason")).toHaveCount(0)
  await page.screenshot({ path: `${SHOTS}/0214-3단계-1440.png`, fullPage: true })
  await page.getByTestId("register-final").click()
  await expect(page.getByTestId("reg-error")).toContainText("같은 이름의 모델이 이미 있습니다")
  // 보낸 몸통은 모델 파일 바이트 그대로(데이터셋 파일은 싣지 않는다)
  expect(sent).toBe((await fakeBundle()).toString())

  // (c) 다시 누르면 요청이 도는 동안 「등록」 이 「등록하는 중…」 으로 꺼진다(진행률 숫자 없음) · 끝나면 결과
  await page.getByTestId("register-final").click()
  await expect(page.getByTestId("register-final")).toBeDisabled()
  await expect(page.getByTestId("register-final")).toContainText("등록하는 중")
  await expect(page.getByTestId("reg-error")).toHaveCount(0)
  release()
  await expect(page.getByTestId("registration-result")).toBeVisible()
  await noPanel(page)
})

test("(가짜 응답) 좁은 화면: 위 띠가 없고 가로 넘침이 없다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await useFakes(page)
  await toStep2(page)
  await noPanel(page)
  await fillStep2(page, { stopAt: "D1", modelFile: { name: "bundle.zip", mimeType: "application/zip" } }) // 데이터셋 파일 물음까지
  await page.locator('input[type="file"]').setInputFiles({ ...csvFile, name: `${"긴-파일-이름-".repeat(8)}.csv` })
  await expect(page.getByTestId("asset-file-dataset").getByRole("button", { name: "제거" })).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
  await page.screenshot({ path: `${SHOTS}/0214-좁은-2단계.png` })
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
    for (const el of Array.from(document.querySelectorAll('[data-testid="validation-groups"] *, [data-testid="validation-card-model"] *'))) {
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
