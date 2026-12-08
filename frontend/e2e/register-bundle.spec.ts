import { expect, test, type Page, type Route } from "@playwright/test"

import { storeZip } from "../lib/register/bundle/store-zip"
import { answerA1, answerDatasetFile, answerModality, choosePath, expectOpen, fakeBundle, fillStep2, mockDatasetUpload, nextButton, reopen } from "./helpers/register-step2"

// 올리기 방법 고르기(0237) · 파일을 하나씩 올려 묶음을 짓는 길과 zip 점검(카드 0226). 서버 응답은 흉내 낸다((가짜 응답)) — 실행 코드 본(/api/bundle-entry)만 진짜다.
// 못 보는 것: 지은 묶음이 엔진에서 「추론 가능」 이 되는지(카드의 실측이 본다).

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })
const prop = (idShort: string, value: string) => ({ modelType: "Property", idShort, valueType: "xs:string", value })
const ref = (value: string) => ({ type: "ModelReference", keys: [{ type: "Submodel", value }] })
const environment = (framework: string, extension = "") => ({
  assetAdministrationShells: [
    { modelType: "AssetAdministrationShell", id: "urn:e2e:aas:b", idShort: "BundleShell", assetInformation: { assetKind: "Instance" }, submodels: [ref("urn:e2e:sm:ds"), ref("urn:e2e:sm:model")] },
  ],
  submodels: [
    { modelType: "Submodel", id: "urn:e2e:sm:ds", idShort: "AIDataset", submodelElements: [prop("DatasetName", "e2e-bundle-set"), prop("Version", "1.0")] },
    { modelType: "Submodel", id: "urn:e2e:sm:model", idShort: "AIModelNameplate", submodelElements: [prop("Version", "1.0"), prop("Framework", framework), prop("ProgrammingLanguage", "Python 3.12"), ...(extension ? [prop("FileExtension", extension)] : [])] },
  ],
  conceptDescriptions: [],
})

async function toStep2(page: Page, framework = "CatBoost", extension = "") {
  await mockDatasetUpload(page)
  await page.route(/\/api\/hub-instances(\?.*)?$/, (route) =>
    json(route, 200, {
      items: [{ instance_key: 501, name: "허브 회귀", aas_identifier: "urn:e2e:hub:aas", aas_id_short: "HubAAS", asset_id: "urn:e2e:hub:asset", platform: "ezAAS Hub", updated_at: "2026-11-13T05:10:23+00:00", submodel_count: 2, deleted: false, contains: ["AID", "AIMN"], status: "success" }],
      total: 1, total_not_deleted: 1, limit: 20, offset: 0,
      sync: { as_of: "2026-11-13T05:40:17+00:00", stalled: false, consecutive_failures: 0, last_attempt_at: "2026-11-23T08:13:53+00:00", last_error: null, newest_hub_updated_at: "2026-11-13T05:10:23+00:00" },
    }),
  )
  await page.route(/\/api\/hub-instances\/\d+\/environment$/, (route) => json(route, 200, { instance_key: 501, deleted: false, environment: environment(framework, extension) }))
  await page.goto("/register")
  await page.getByTestId("hub-row").first().getByRole("button", { name: /가져오기/ }).click()
  await expect(page.getByText("AAS 허브에서 가져왔습니다")).toBeVisible()
  await page.getByRole("button", { name: "다음", exact: true }).click()
}

/** A1 ~ A4 를 회귀 · 타깃 열 yield 로 채우고 모델 파일 물음을 연다. */
async function toModelQuestion(page: Page) {
  await answerA1(page)
  await answerModality(page)
  await expectOpen(page, "A3")
  await page.getByTestId("inference-target").fill("yield")
  await page.getByTestId("inference-names").fill("yield")
  await nextButton(page).click()
  await expectOpen(page, "A4")
  await page.getByTestId("inference-problem").click()
  await page.getByRole("option", { name: /회귀/ }).click()
  await nextButton(page).click()
  await expectOpen(page, "M1")
}

const pick = (page: Page, testId: string, name: string, text: string | Buffer) =>
  page.getByTestId(testId).locator('input[type="file"]').setInputFiles({ name, mimeType: "application/octet-stream", buffer: Buffer.from(text) })

/** zip 의 항목 이름(중앙 목록). */
function zipNames(zip: Buffer): string[] {
  const names: string[] = []
  let p = zip.readUInt32LE(zip.length - 6)
  while (zip.readUInt32LE(p) === 0x02014b50) {
    const length = zip.readUInt16LE(p + 28)
    names.push(zip.toString("utf8", p + 46, p + 46 + length))
    p += 46 + length
  }
  return names
}

/** 파이썬 · 제목 · 소개를 지나 데이터셋 파일을 올리고 기준 입력 물음(MI)을 연다. */
async function toReferenceInput(page: Page, name: string, text: string) {
  await expectOpen(page, "M2")
  await fillStep2(page, { from: "M2", stopAt: "D1", modelFile: "" })
  await answerDatasetFile(page, { name, mimeType: "application/octet-stream" }, Buffer.from(text))
  await expectOpen(page, "MI")
}

const shot = (page: Page, name: string) => page.screenshot({ path: `${process.env.E2E_SHOT_DIR ?? "test-results"}/${name}.png`, fullPage: true })

test("(가짜 응답) 파일을 하나씩: 물음마다 칸 하나이고 점검 글이 칸 아래에 뜨며, 맞으면 등록 몸통은 화면이 지은 zip 하나다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  const sent: { type: string; name: string; python: string | undefined; body: Buffer }[] = []
  await page.route("**/api/model-registrations", (route) => {
    const req = route.request()
    sent.push({ type: req.headers()["content-type"], python: req.headers()["x-python-version"], name: decodeURIComponent(req.headers()["x-file-name"] ?? ""), body: req.postDataBuffer()! })
    return json(route, 409, { error: { code: "registration.shell_exists", message: "같은 셸 · 판이 이미 등록되어 있다." } })
  })
  await toStep2(page)
  await toModelQuestion(page)
  await expect(page.getByTestId("bundle-limits")).toContainText("ONNX · 이미지 · 소리 모델은 아직 안 됩니다")
  await expect(nextButton(page)).toBeDisabled()
  // 고르기 전에는 파일 칸이 하나도 없다
  await expect(page.locator('input[type="file"]')).toHaveCount(0)

  await choosePath(page, "files")
  await expect(page.locator('input[type="file"]')).toHaveCount(1) // 물음마다 칸 하나
  await expect(nextButton(page)).toBeDisabled()
  await pick(page, "asset-file-weights", "pcb.cbm", "CBM-BYTES")
  await nextButton(page).click()
  await expectOpen(page, "ME")
  await expect(page.getByTestId("step2-skip")).toBeVisible()
  await page.getByTestId("step2-skip").click()
  // 실행 코드를 넘기면 라이브러리 목록은 안 묻는다. 기준 입력은 데이터셋 파일 첫 줄에서 타깃 열을 빼고 채워진다(올리지 않는다)
  await toReferenceInput(page, "data.csv", "temp,yield,speed\n1.5,0.5,2\n3,0.7,4\n9,0.9,9\n")
  await expect(page.getByTestId("bundle-auto-table")).toBeVisible()
  await expect(page.getByTestId("asset-file-ref-input")).toHaveCount(0)
  await expect(page.getByLabel("temp 1번째 줄")).toHaveValue("1.5")
  await expect(page.getByLabel("speed 1번째 줄")).toHaveValue("2")
  await expect(page.getByTestId("bundle-auto-source")).toHaveText("데이터셋 파일에서 · 타깃 열 〈yield〉 은 뺐습니다")
  await page.getByLabel("speed 1번째 줄").fill("5")
  await expect(page.getByTestId("bundle-auto-source")).toContainText("직접 고친 칸 1개")
  await expect(nextButton(page)).toBeEnabled()
  await nextButton(page).click()
  await expectOpen(page, "MO")
  // 기준 답은 선택이다 — 비워도 다음으로 갈 수 있고 맞대지 않는다고 한 줄로 알린다
  await expect(page.getByTestId("bundle-no-answer")).toContainText("값은 맞대지 않습니다")
  await expect(nextButton(page)).toBeEnabled()
  await expect(page.getByTestId("step2-skip")).toBeVisible()
  // 입력을 자동으로 채웠으면 처음 값은 「넘김」 이고 답 칸은 고르기 전에는 없다(검수 72)
  await expect(page.getByTestId("ref-answer-skip")).toHaveAttribute("aria-checked", "true")
  await expect(page.getByTestId("bundle-answer-rule")).toHaveText("기준 답은 이 기준 입력에 대한 모델 출력이어야 합니다 — 없으면 넘기세요")
  await expect(page.getByTestId("asset-file-ref-answer")).toHaveCount(0)
  await expect(page.getByTestId("asset-file-ref-input")).toHaveCount(0)
  await page.getByTestId("ref-answer-upload").click()
  // 기준 답이 두 줄이면 입력도 데이터셋 앞 두 줄이 되고, 고친 칸은 남는다
  await pick(page, "asset-file-ref-answer", "answer.csv", "yield\n0.5\n0.7\n")
  // 답을 올리면 짝인 기준 입력 파일을 권하고 칸을 연다. 올리면 자동 표를 대신하고, 「제거」 하면 표가 돌아온다
  await expect(page.getByTestId("bundle-pair-ask")).toContainText("이 답과 짝인 기준 입력 파일로 바꾸세요")
  await pick(page, "asset-file-ref-input", "pair.csv", "temp,speed\n1,2\n")
  await expect(page.getByTestId("bundle-pair-ask")).toHaveCount(0)
  await expect(page.getByTestId("asset-file-ref-answer-message")).toContainText("기준 입력은 1줄, 기준 답은 2줄")
  await expect(nextButton(page)).toBeDisabled()
  await page.getByTestId("asset-file-ref-input").getByRole("button", { name: "제거" }).click()
  await expect(page.getByTestId("bundle-auto-rows")).toContainText("앞 2줄")
  await expect(page.getByTestId("asset-file-ref-answer-message")).toHaveCount(0)
  await expect(nextButton(page)).toBeEnabled()
  await shot(page, "0237-하나씩-기준-답-1440")
  await nextButton(page).click()
  // AAS 명판이 파이썬 버전을 밝혔으면 고르는 칸 없이 값과 출처를 보인다
  await reopen(page, "M2")
  await expect(page.getByTestId("python-from-aas")).toContainText("3.12")
  await expect(page.getByTestId("python-origin")).toHaveText("AAS 에서")
  for (const id of ["M3", "M4", "D1", "MI", "MO", "D2"] as const) {
    await nextButton(page).click()
    await expectOpen(page, id)
  }
  await fillStep2(page, { from: "D2", modelFile: "" })

  await expect(page.getByTestId("register-answer-pair-note")).toContainText("업로드 검사가 실패합니다") // 알리기만 한다
  await page.getByTestId("register-final").click()
  await expect(page.getByTestId("reg-error")).toBeVisible()
  expect(sent).toHaveLength(1)
  expect(sent[0].type).toBe("application/zip")
  expect(sent[0].python).toBeUndefined() // 엔진이 AAS 값을 읽는다
  expect(sent[0].name).toBe("pcb.zip")
  expect(zipNames(sent[0].body)).toEqual(["entry.py", "meta.json", "model/model.cbm", "reference/input.json", "reference/output.json", "requirements.txt"])
  const text = sent[0].body.toString("utf8")
  expect(text).toContain("def load(model_dir: str)")
  expect(text).toContain('[{"yield":0.5},{"yield":0.7}]')
  expect(text).toContain('[{"temp":1.5,"speed":5},{"temp":3,"speed":4}]')
})

test("(가짜 응답) 기준 답 없이 등록: 넘기면 묶음에 reference/output.json 이 없고 기준 입력은 데이터셋 첫 줄 하나다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  const sent: Buffer[] = []
  await page.route("**/api/model-registrations", (route) => {
    sent.push(route.request().postDataBuffer()!)
    return json(route, 409, { error: { code: "registration.shell_exists", message: "같은 셸 · 판이 이미 등록되어 있다." } })
  })
  await toStep2(page)
  await toModelQuestion(page)
  await choosePath(page, "files")
  await pick(page, "asset-file-weights", "pcb.cbm", "CBM-BYTES")
  await nextButton(page).click()
  await expectOpen(page, "ME")
  await page.getByTestId("step2-skip").click()
  await toReferenceInput(page, "data.csv", "temp,yield,speed\n1.5,0.5,2\n3,0.7,4\n")
  await nextButton(page).click()
  await expectOpen(page, "MO")
  await shot(page, "0237-기준-답-없음-390")
  await page.getByTestId("step2-skip").click()
  await expectOpen(page, "D2")
  await fillStep2(page, { from: "D2", modelFile: "" })
  await page.getByTestId("register-final").click()
  await expect(page.getByTestId("reg-error")).toBeVisible()
  expect(zipNames(sent[0])).toEqual(["entry.py", "meta.json", "model/model.cbm", "reference/input.json", "requirements.txt"])
  const text = sent[0].toString("utf8")
  expect(text).toContain('[{"temp":1.5,"speed":2}]')
  expect(text).toContain('"outputs":null')
})

test("(가짜 응답) 앞 답과 파일 열이 다르면 뒤 물음에서 알린다: 기준 답 열 ↔ 출력 이름(한 번 눌러 바꿈) · 데이터셋 파일 열 ↔ 타깃 열 (0256 감사 6 · 7 · 14)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await toStep2(page)
  // 데이터셋 파일 요약: 타깃 열 yield 가 없는 열 둘(toStep2 의 가짜 요약보다 뒤에 걸어야 이긴다)
  await page.route("**/api/dataset-uploads", (route) =>
    json(route, 200, { summary: { format: "csv", size_bytes: 30, status: "read", rows: 2, columns: 2, column_names: ["temp", "speed"], column_types: ["number", "number"] } }),
  )
  await toModelQuestion(page) // 타깃 yield · 출력 이름 yield
  await choosePath(page, "files")
  await pick(page, "asset-file-weights", "pcb.cbm", "CBM-BYTES")
  await nextButton(page).click()
  await expectOpen(page, "ME")
  await page.getByTestId("step2-skip").click()
  await toReferenceInput(page, "data.csv", "temp,yield,speed\n1.5,0.5,2\n3,0.7,4\n")
  await nextButton(page).click()
  await expectOpen(page, "MO")
  // 같은 이름이면 알림 없음
  await page.getByTestId("ref-answer-upload").click()
  await pick(page, "asset-file-ref-answer", "answer.csv", "yield\n0.5\n0.7\n")
  await expect(page.getByTestId("bundle-auto-rows")).toContainText("앞 2줄")
  await expect(page.getByTestId("bundle-outputs-note")).toHaveCount(0)
  // 기준 답에 열이 더 있으면 두 값을 보이고, 눌러 출력 이름을 기준 답 열로 바꾸면 사라진다
  await pick(page, "asset-file-ref-answer", "answer2.csv", "yield,proba\n0.5,0.1\n0.7,0.2\n")
  await expect(page.getByTestId("bundle-outputs-note")).toContainText("기준 답의 열은 yield · proba, 적은 출력 이름은 yield 입니다")
  await shot(page, "0256-기준-답-열-알림-1440")
  await page.getByTestId("bundle-outputs-apply").click()
  await expect(page.getByTestId("bundle-outputs-note")).toHaveCount(0)
  await expect(page.getByTestId("answered-A3")).toContainText("yield · proba")
  await nextButton(page).click()
  // 데이터셋 파일에 타깃 열이 없으면 데이터셋 물음에서 알린다(막지는 않는다)
  await expectOpen(page, "D2")
  await expect(page.getByTestId("dataset-target-note")).toContainText("데이터셋 파일에 타깃 열 〈yield〉이 없습니다(파일의 열: temp · speed)")
  // 데이터셋 종류는 올린 파일 형식(csv)에서 정해지고, 입력 모달리티(표)와 같아 알림이 없다(감사 14)
  await expect(page.getByTestId("step2-question-title")).toContainText("데이터셋 종류")
  await expect(page.getByText("데이터셋 파일 형식에서")).toBeVisible()
  await expect(page.getByTestId("dataset-modality-note")).toHaveCount(0)
  await shot(page, "0256-타깃-열-알림-1440")
})

test("(가짜 응답) 실행 환경이 없는 도구는 고른 순간 막고, 모르는 파일 꼴은 실행 코드 물음을 넘길 수 없다 · 좁은 화면 넘침 없음", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await toStep2(page)
  await toModelQuestion(page)
  await shot(page, "0237-고르기-390")
  await choosePath(page, "files")
  await pick(page, "asset-file-weights", "net.onnx", "onnx")
  await expect(page.getByTestId("asset-file-weights-message")).toHaveText("ONNX 모델은 아직 안 됩니다")
  await expect(nextButton(page)).toBeDisabled()
  await pick(page, "asset-file-weights", "weights.bin", "bin")
  await expect(page.getByTestId("bundle-model-note")).toContainText("실행 코드(entry.py)가 있어야 합니다")
  await shot(page, "0237-하나씩-모델-파일-390")
  await nextButton(page).click()
  await expectOpen(page, "ME")
  await expect(page.getByTestId("asset-file-entry-help")).toHaveText("load(model_dir) 가 predict(rows) 를 가진 것을 돌려줘야 합니다.")
  await expect(page.getByTestId("step2-skip")).toHaveCount(0) // 꼭 필요하면 넘길 수 없다
  await expect(nextButton(page)).toBeDisabled()
  await pick(page, "asset-file-entry", "entry.py", "def load(d): pass\n")
  await nextButton(page).click()
  await expectOpen(page, "MR")
  await page.getByTestId("step2-skip").click()
  await toReferenceInput(page, "data.csv", `${"긴_열_이름_".repeat(12)},yield\n1,0.5\n`)
  await expect(page.getByTestId("bundle-auto-table")).toBeVisible()
  await expect(nextButton(page)).toBeEnabled()
  await shot(page, "0237-하나씩-기준-입력-390")
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

test("(가짜 응답) 올리기 방법을 바꾸면 앞에서 고른 파일은 비우고 한 줄로 알린다 (0237)", async ({ page }) => {
  await toStep2(page)
  await toModelQuestion(page)
  await choosePath(page, "files")
  await pick(page, "asset-file-weights", "pcb.cbm", "CBM-BYTES")
  await reopen(page, "M1")
  await expect(page.getByTestId("model-path-note")).toHaveCount(0)
  await page.getByTestId("model-path-zip").click()
  await expect(page.getByTestId("model-path-note")).toHaveText("올리기 방법을 바꿔서 앞에서 고른 파일은 비웠습니다: pcb.cbm")
  await page.getByTestId("model-path-files").click()
  await expect(page.getByTestId("model-path-note")).toHaveCount(0) // zip 쪽에는 고른 것이 없었다
  await nextButton(page).click()
  await expectOpen(page, "MF")
  await expect(page.getByTestId("asset-file-weights")).not.toContainText("pcb.cbm")
})

test("(가짜 응답) zip: 파일마다 역할을 보여 주고 빠진 필수 역할은 말한다, 표준 이름 zip 이면 체크하고 다음으로 간다", async ({ page }) => {
  await toStep2(page)
  await toModelQuestion(page)
  await choosePath(page, "zip")
  await expect(page.locator('input[type="file"]')).toHaveCount(1) // zip 칸 하나만
  const wrapped = Buffer.from(await (await storeZip([{ name: "mybundle/entry.py", data: new Blob(["x"]) }])).arrayBuffer())
  await pick(page, "asset-file-model", "wrapped.zip", wrapped)
  await expect(page.getByTestId("asset-file-model-message")).toContainText("묶음에 모델 파일(model/) · 기준 입력(reference/input.json) 이(가) 없습니다")
  await expect(page.getByTestId("bundle-zip-note").first()).toHaveText("mybundle/ 폴더 한 겹은 벗기고 보냅니다")
  await expect(nextButton(page)).toBeDisabled()
  await pick(page, "asset-file-model", "good.zip", await fakeBundle())
  await expect(page.getByTestId("asset-file-model-message")).toHaveCount(0)
  await expect(page.getByTestId("bundle-zip-row")).toHaveCount(4)
  await expect(page.getByTestId("bundle-zip-mark").filter({ hasText: "표준 이름" })).toHaveCount(4)
  await expect(page.getByLabel("entry.py 역할", { exact: true })).toHaveValue("entry")
  await expect(page.getByTestId("bundle-zip-meta-note")).toHaveCount(0) // meta.json 이 없으면 맞대지 않는다
  await expect(nextButton(page)).toBeEnabled()
  // 묶음 meta.json 이 앞 답(회귀 · 타깃 yield · 출력 yield)과 다르면 칸마다 두 값을 보이고, 한 번 눌러 앞 답을 바꾼다(0256 감사 5)
  const files = ["entry.py", "model/m.cbm", "reference/input.json", "reference/output.json"].map((name) => ({ name, data: new Blob(["x"]) }))
  const meta = JSON.stringify({ algorithm: "catboost", target: "y2", problem_type: "regression", outputs: ["y2"], classes: null })
  const withMeta = Buffer.from(await (await storeZip([...files, { name: "meta.json", data: new Blob([meta]) }])).arrayBuffer())
  await pick(page, "asset-file-model", "meta.zip", withMeta)
  const note = page.getByTestId("bundle-zip-meta-note")
  await expect(note).toContainText("타깃 열 (Target): 묶음 y2 · 적은 값 yield")
  await expect(note).toContainText("출력 이름 (Output): 묶음 y2 · 적은 값 yield")
  await expect(note).not.toContainText("문제 유형") // 같은 칸은 말하지 않는다
  await shot(page, "0256-zip-meta-알림-1440")
  await page.getByTestId("bundle-zip-meta-apply").click()
  await expect(note).toHaveCount(0)
  await expect(page.getByTestId("answered-A3")).toContainText("y2 / y2")
})

test("(가짜 응답) zip: 이름이 다른 파일은 역할을 골라 맞추고, 보내는 묶음은 표준 이름이다 (0237 4-2)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  const sent: { name: string; body: Buffer }[] = []
  await page.route("**/api/model-registrations", (route) => {
    sent.push({ name: decodeURIComponent(route.request().headers()["x-file-name"] ?? ""), body: route.request().postDataBuffer()! })
    return json(route, 409, { error: { code: "registration.shell_exists", message: "같은 셸 · 판이 이미 등록되어 있다." } })
  })
  await toStep2(page)
  await toModelQuestion(page)
  await choosePath(page, "zip")
  const names = ["predict.py", "weights/m.cbm", "sample.json", "README.md"]
  const odd = Buffer.from(await (await storeZip(names.map((name) => ({ name, data: new Blob([name]) })))).arrayBuffer())
  await pick(page, "asset-file-model", "odd.zip", odd)
  await expect(page.getByTestId("asset-file-model-message")).toContainText("실행 코드(entry.py)")
  await expect(nextButton(page)).toBeDisabled()
  await page.getByLabel("predict.py 역할").selectOption("entry")
  await page.getByLabel("weights/m.cbm 역할").selectOption("model")
  await expect(page.getByTestId("asset-file-model-message")).toContainText("묶음에 기준 입력(reference/input.json) 이(가) 없습니다")
  await page.getByLabel("sample.json 역할").selectOption("refInput")
  await expect(page.getByTestId("asset-file-model-message")).toHaveCount(0)
  await expect(page.getByTestId("bundle-zip-row").filter({ hasText: "predict.py" })).toContainText("→ entry.py")
  await expect(page.getByTestId("bundle-zip-row").filter({ hasText: "README.md" })).toContainText("보내지 않음")
  await expect(page.getByTestId("bundle-zip-mark").filter({ hasText: "선택됨" })).toHaveCount(3)
  await expect(nextButton(page)).toBeEnabled()
  await shot(page, "0237-zip-역할-390")
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  await nextButton(page).click()
  await expectOpen(page, "M2")
  await fillStep2(page, { from: "M2", modelFile: "" })
  await page.getByTestId("register-final").click()
  await expect(page.getByTestId("reg-error")).toBeVisible()
  expect(sent).toHaveLength(1)
  expect(sent[0].name).toBe("odd.zip")
  expect(zipNames(sent[0].body)).toEqual(["entry.py", "model/m.cbm", "reference/input.json"])
  expect(sent[0].body.toString("utf8")).toContain("weights/m.cbm") // 내용은 원래 파일 것 그대로
})

test("(가짜 응답) AAS 에 라벨이 없으면 라벨 물음에서 기준 답을 골라 타깃 열 고유값으로 채우고, 같은 파일이 모델 물음에 남는다 (0231)", async ({ page }) => {
  await toStep2(page)
  await answerA1(page)
  await answerModality(page)
  await expectOpen(page, "A3")
  await expect(page.getByTestId("inference-target-origin")).toHaveText("AAS 에 타깃 열이 없습니다 — 직접 적어 주세요")
  await page.getByTestId("inference-target").fill("label")
  await page.getByTestId("inference-names").fill("label")
  await nextButton(page).click()
  await page.getByTestId("inference-problem").click()
  await page.getByRole("option", { name: /분류/ }).click()
  const labels = page.getByTestId("inference-class-values")
  const origin = page.getByTestId("inference-class-values-origin")
  await expect(origin).toHaveText("AAS 에 라벨이 없습니다 — 모델이 내는 라벨을 적어 주세요")
  await pick(page, "asset-file-labels", "answer.csv", "label,p\nP,0.9\nO,0.1\nP,0.8\n")
  await expect(labels).toHaveValue("O;P")
  await expect(origin).toHaveText("기준 답 파일에서")
  await expect(page.getByTestId("labels-filled")).toBeVisible()
  await page.screenshot({ path: `${process.env.E2E_SHOT_DIR ?? "test-results"}/0231-라벨-기준-답.png`, fullPage: true })
  // 사람이 고치면 덮지 않고, 기준 답의 값을 함께 보인다
  await labels.fill("O;P;X")
  await expect(origin).toHaveText("직접 입력")
  await expect(page.getByTestId("labels-in-answer")).toHaveText("기준 답에 나온 값: O · P")
  await nextButton(page).click()
  await choosePath(page, "files")
  await pick(page, "asset-file-weights", "pcb.cbm", "CBM-BYTES")
  await nextButton(page).click()
  await page.getByTestId("step2-skip").click()
  await toReferenceInput(page, "data.xlsx", "not-csv")
  await expect(page.getByTestId("bundle-auto-failed")).toContainText("CSV 가 아니라")
  await pick(page, "asset-file-ref-input", "input.csv", "x\n1\n2\n3\n")
  await expect(page.getByTestId("bundle-columns")).toHaveText("이 열 1개가 추론 · 학습의 입력 칸이 됩니다: x")
  await nextButton(page).click()
  await expectOpen(page, "MO")
  await expect(page.getByTestId("asset-file-ref-answer")).toContainText("answer.csv")
})

test("(가짜 응답) 라벨을 기준 답에서 채웠으면 기준 답 물음에 「넘김」 이 없고 라벨이 남는다 (검수 72)", async ({ page }) => {
  await toStep2(page)
  await answerA1(page)
  await answerModality(page)
  await expectOpen(page, "A3")
  await page.getByTestId("inference-target").fill("label")
  await page.getByTestId("inference-names").fill("label")
  await nextButton(page).click()
  await page.getByTestId("inference-problem").click()
  await page.getByRole("option", { name: /분류/ }).click()
  await pick(page, "asset-file-labels", "answer.csv", "label\nP\nO\n")
  await expect(page.getByTestId("inference-class-values")).toHaveValue("O;P")
  await nextButton(page).click()
  await choosePath(page, "files")
  await pick(page, "asset-file-weights", "pcb.cbm", "CBM-BYTES")
  await nextButton(page).click()
  await page.getByTestId("step2-skip").click()
  await toReferenceInput(page, "data.csv", "x,label\n1,P\n2,O\n")
  await nextButton(page).click()
  await expectOpen(page, "MO")
  await expect(page.getByTestId("ref-answer-skip")).toHaveCount(0)
  await expect(page.getByTestId("bundle-answer-labels")).toContainText("라벨 칸도 비워집니다")
  await expect(page.getByTestId("bundle-pair-ask")).toBeVisible()
  await expect(page.getByTestId("asset-file-ref-answer")).toContainText("answer.csv")
  await expect(page.getByTestId("answered-A4")).toContainText("O · P")
})

test("(가짜 응답) 올리는 순간 어긋남: 확장자 · 출력 이름 · 전처리 뒤 열 이름을 알리고 막지는 않는다 (0237 4-3)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 })
  await toStep2(page, "CatBoost", ".cbm")
  await toModelQuestion(page)
  await choosePath(page, "zip")
  const zipOf = async (model: string, input: string, output: string) =>
    Buffer.from(
      await (
        await storeZip(
          [["entry.py", "x"], [model, "x"], ["reference/input.json", input], ["reference/output.json", output]].map(([name, text]) => ({ name, data: new Blob([text]) })),
        )
      ).arrayBuffer(),
    )
  await pick(page, "asset-file-model", "fit.zip", await zipOf("model/m.cbm", '[{"a":1}]', '[{"yield":0.5}]'))
  await expect(page.getByTestId("bundle-zip-row")).toHaveCount(4)
  await expect(page.getByTestId("bundle-extension-note")).toHaveCount(0)
  await expect(page.getByTestId("bundle-transformed-note")).toHaveCount(0)
  await expect(page.getByTestId("bundle-outputs-note")).toHaveCount(0)
  await pick(page, "asset-file-model", "other.zip", await zipOf("model/m.pkl", '[{"numeric__a":1}]', '[{"churn":0}]'))
  await expect(page.getByTestId("bundle-extension-note")).toContainText("이 AAS 의 모델이 아닌 것 같습니다 — 파일 · AAS 를 확인하세요. AAS 의 파일 확장자는 .cbm 인데 올린 모델 파일은 .pkl 입니다")
  await expect(page.getByTestId("bundle-transformed-note")).toContainText("모델 입력 전 원래 열로 만든 기준 입력을 올려 주세요")
  await expect(page.getByTestId("bundle-outputs-note")).toContainText("이 AAS 의 모델이 아닌 것 같습니다")
  await expect(nextButton(page)).toBeEnabled() // 알리기만 한다
  await shot(page, "0237-올리는-순간-어긋남-390")
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  // 파일을 하나씩: 모델 파일을 고른 순간
  await reopen(page, "M1")
  await choosePath(page, "files")
  await pick(page, "asset-file-weights", "m.pkl", "x")
  await expect(page.getByTestId("bundle-extension-note")).toContainText("올린 모델 파일은 .pkl 입니다")
  await pick(page, "asset-file-weights", "m.cbm", "x")
  await expect(page.getByTestId("bundle-extension-note")).toHaveCount(0)
})
