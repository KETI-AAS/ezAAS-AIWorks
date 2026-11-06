import { readFileSync } from "node:fs"
import path from "node:path"

import { expect, test, type APIRequestContext, type Page, type Response } from "@playwright/test"

// 결과 값 정확도 시험. 가짜 응답 없음. 실제 DE(8000) · 실제 모델 · 개발 서버가 떠 있어야 한다.
// 화면 글자를 읽어 같은 요청의 API 응답과 바로 비교한다. 어긋나면 시험을 고치지 않고 알린다.
const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000"
const DE = "http://127.0.0.1:8000"
const SAMPLES = path.join(process.cwd(), "dev-data", "samples")
const PM = "/models/predictive-maintenance/deploy"
const PM_VERSION = 3
const PM_COMPOSITION = 2

const RANK_NOTE = "확률은 소수 한 자리로 줄여 보입니다. 원값은 JSON 탭에 있습니다."
const PERCENT_NOTE = "확률은 소수 한 자리로 줄여 보입니다. 원값은 JSON 탭과 CSV 내려받기에 있습니다."
const TIME_NOTE = "시간은 소수 한 자리로 줄여 보입니다. 원값은 JSON 탭에 있습니다."

type Row = Record<string, unknown>
const KEYS = ["air_temperature_k", "process_temperature_k", "rotational_speed_rpm", "torque_nm", "tool_wear_min", "product_type"]
const MAP: Record<string, number> = { L: 0, M: 1, H: 2 }

// 모델이 꺼져 있으면 첫 시험이 깨우느라 25초쯤 걸린다.
test.beforeEach(() => {
  test.setTimeout(240_000)
})

async function stateOf(request: APIRequestContext, v: number): Promise<string> {
  const res = await request.get(`${BASE}/api/de/model-versions/${v}`)
  return (await res.json()).serving.state
}

// 시작할 때 꺼져 있던 표 모델만 마지막에 끈다. 이미지 · 음성 모델은 건드리지 않는다.
let pmWasOff = false
test.beforeAll(async ({ playwright }) => {
  const ctx = await playwright.request.newContext()
  try {
    pmWasOff = (await stateOf(ctx, PM_VERSION)) === "off"
  } finally {
    await ctx.dispose()
  }
})
test.afterAll(async ({ playwright }) => {
  if (!pmWasOff) return
  const ctx = await playwright.request.newContext()
  try {
    await ctx.post(`${BASE}/api/de/model-versions/${PM_VERSION}/sleep`)
  } catch {
    // 끄지 못하면 DE 가 유휴 시간 뒤 스스로 재운다.
  } finally {
    await ctx.dispose()
  }
})

// ---------- 시험 자료를 파일에서 읽는다 ----------
function rowsFromCsv(file: string): Row[] {
  const lines = readFileSync(path.join(SAMPLES, file), "utf8").split(/\r?\n/).filter((l) => l !== "")
  const head = lines[0].split(",")
  return lines.slice(1).map((l) => {
    const c = l.split(",")
    const o: Row = {}
    for (const k of KEYS) {
      const v = c[head.indexOf(k)]
      o[k] = k === "product_type" ? MAP[v] : Number(v)
    }
    return o
  })
}

// 손으로 쓴 입력. 모든 입력 길이가 이 줄과 같아야 한다.
// 뒤의 0 · 열네 자리 소수 · 아주 작은 수 · 안전 정수 끝 값.
const TYPED = [
  { air_temperature_k: "298.90", process_temperature_k: "308.8", rotational_speed_rpm: "1529", torque_nm: "0.1234567890123", tool_wear_min: "0", product_type: "L" },
  { air_temperature_k: "304.4999999999", process_temperature_k: "313.8", rotational_speed_rpm: "2886", torque_nm: "0.0000001", tool_wear_min: "9007199254740991", product_type: "H" },
  { air_temperature_k: "300.0", process_temperature_k: "310.000", rotational_speed_rpm: "1500", torque_nm: "40", tool_wear_min: "50", product_type: "M" },
]
const TYPED_EXPECTED: Row[] = [
  { air_temperature_k: 298.9, process_temperature_k: 308.8, rotational_speed_rpm: 1529, torque_nm: 0.1234567890123, tool_wear_min: 0, product_type: 0 },
  { air_temperature_k: 304.4999999999, process_temperature_k: 313.8, rotational_speed_rpm: 2886, torque_nm: 1e-7, tool_wear_min: 9007199254740991, product_type: 2 },
  { air_temperature_k: 300, process_temperature_k: 310, rotational_speed_rpm: 1500, torque_nm: 40, tool_wear_min: 50, product_type: 1 },
]

// ---------- 요청 · 응답 붙잡기 ----------
const isPredict = (r: { method(): string; url(): string }) =>
  r.method() === "POST" && /^\/api\/de\/model-versions\/\d+\/predict(-file)?$/.test(new URL(r.url()).pathname)
const isResultGet = (r: Response) =>
  r.request().method() === "GET" && /^\/api\/de\/inference-results\/\d+$/.test(new URL(r.url()).pathname) && r.status() === 200

type Captured = {
  requestBody: Record<string, unknown>
  requestText: string
  status: number
  resultId: number
  // 화면이 받은 결과 본문(큰 추론이면 마지막 결과 읽기, 바로 추론이면 predict 의 200)
  screenBody: { result_id: number; predictions: unknown[] } & Record<string, unknown>
  screenText: string
}

// 누르기 전에 기다릴 응답을 걸어 두고, 누른 뒤 요청 · 최종 응답을 모은다.
async function runAndCapture(page: Page, click: () => Promise<void>, timeout = 200_000): Promise<Captured> {
  const predRes = page.waitForResponse((r) => isPredict(r.request()) && (r.status() === 200 || r.status() === 202), { timeout })
  const resultGet = page.waitForResponse(isResultGet, { timeout })
  resultGet.catch(() => {})
  await click()
  const res = await predRes
  const req = res.request()
  const requestBody = req.postDataJSON() as Record<string, unknown>
  const requestText = req.postData() ?? ""
  if (res.status() === 200) {
    const screenText = await res.text()
    const screenBody = JSON.parse(screenText)
    return { requestBody, requestText, status: 200, resultId: screenBody.result_id, screenBody, screenText }
  }
  const got = await resultGet
  const screenText = await got.text()
  const screenBody = JSON.parse(screenText)
  return { requestBody, requestText, status: 202, resultId: screenBody.result_id, screenBody, screenText }
}

// 같은 결과를 중계 없이 DE 에서 바로 읽어, 화면이 받은 본문과 같은지 확인하고 돌려 준다.
async function deDirect(page: Page, cap: Captured) {
  const res = await page.request.get(`${DE}/inference-results/${cap.resultId}`)
  expect(res.status()).toBe(200)
  const text = await res.text()
  const direct = JSON.parse(text)
  expect(direct.result_id).toBe(cap.resultId)
  // 값이 같다: 화면이 받은 predictions 와 DE 가 바로 준 predictions.
  expect(cap.screenBody.predictions).toEqual(direct.predictions)
  // 출처: 화면이 받은 응답과 DE 가 바로 준 값이 같고, 화면 표시가 그 값을 따른다.
  expect(direct.provenance ?? null).toBe(cap.screenBody.provenance ?? null)
  await expectProvenanceShown(page, cap.screenBody.provenance)
  if (cap.status === 202) {
    // 큰 추론은 화면이 받은 본문 전체가 DE 본문과 글자까지 같아야 한다.
    expect(cap.screenText).toBe(text)
  }
  return direct as { result_id: number; predictions: Row[]; input_row_count: number; prediction_count: number; execution_ms: number | null }
}

// DE 가 준 출처 값을 화면 말로. 값이 없거나 모르는 값이면 unknown. 무엇이든 화면은 API 값을 따라야 한다.
const provOf = (v: unknown) => (v === "real" || v === "simulated" ? v : "unknown")
const PROV_WORD = { real: "실제", simulated: "대역", unknown: "모름" } as const

// 화면의 출처 표시가 API 응답의 provenance 와 같은지. real 인지는 묻지 않는다.
async function expectProvenanceShown(page: Page, apiValue: unknown) {
  const want = provOf(apiValue)
  await expect(page.getByTestId("provenance-badge")).toHaveAttribute("data-provenance", want)
  await expect(page.getByTestId("provenance-note")).toHaveCount(want === "real" ? 0 : 1)
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`
const runButton = (page: Page) => page.getByRole("button", { name: "추론 실행" })

async function readTable(page: Page): Promise<{ n: string; cells: string[]; titles: (string | null)[] }[]> {
  return page.getByTestId("result-table").locator("tbody tr").evaluateAll((trs) =>
    trs.map((tr) => {
      const tds = Array.from(tr.querySelectorAll("td"))
      return {
        n: tds[0].textContent ?? "",
        cells: tds.slice(1).map((td) => td.textContent ?? ""),
        titles: tds.slice(1).map((td) => td.getAttribute("title")),
      }
    }),
  )
}

async function downloadCsv(page: Page): Promise<{ header: string[]; rows: string[][] }> {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("result-csv").click()])
  const p = await dl.path()
  let text = readFileSync(p, "utf8")
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  const lines = text.split("\r\n")
  expect(lines[lines.length - 1]).toBe("")
  lines.pop()
  const all = lines.map((l) => l.split(","))
  return { header: all[0], rows: all.slice(1) }
}

function expectTablePage(
  shown: { n: string; cells: string[]; titles: (string | null)[] }[],
  preds: Row[],
  from: number,
) {
  for (let k = 0; k < shown.length; k++) {
    const i = from + k
    expect(shown[k].n).toBe(String(i + 1))
    expect(shown[k].cells[0]).toBe(String(preds[i].machine_failure))
    expect(shown[k].cells[1]).toBe(pct(preds[i].probability as number))
    expect(shown[k].titles[1]).toBe(JSON.stringify(preds[i].probability))
  }
}

function expectCsvMatches(csv: { header: string[]; rows: string[][] }, sent: Row[], preds: Row[]) {
  expect(csv.header).toEqual(["줄", ...KEYS, "machine_failure", "probability"])
  expect(csv.rows.length).toBe(preds.length)
  expect(csv.rows.length).toBe(sent.length)
  for (let i = 0; i < preds.length; i++) {
    const r = csv.rows[i]
    if (r[0] !== String(i + 1)) throw new Error(`CSV ${i + 1}번째 줄 번호 ${r[0]}`)
    KEYS.forEach((k, c) => {
      if (Number(r[1 + c]) !== sent[i][k]) throw new Error(`CSV ${i + 1}번째 줄 입력 ${k}: ${r[1 + c]} != ${String(sent[i][k])}`)
    })
    if (Number(r[7]) !== preds[i].machine_failure) throw new Error(`CSV ${i + 1}번째 줄 machine_failure: ${r[7]} != ${String(preds[i].machine_failure)}`)
    if (Number(r[8]) !== preds[i].probability) throw new Error(`CSV ${i + 1}번째 줄 probability: ${r[8]} != ${String(preds[i].probability)}`)
  }
}

// ---------- 출력 쪽 ----------
test("표 20줄: 줄 수 · 순서 · machine_failure · probability · JSON 탭 · 내려받은 CSV 가 API 와 같다", async ({ page }) => {
  await page.goto(PM)
  await page.getByTestId("load-sample").click()
  const cap = await runAndCapture(page, () => runButton(page).click())
  const de = await deDirect(page, cap)
  const preds = de.predictions
  expect(preds.length).toBe(20)

  // 입력: 시험 데이터 단추가 보낸 줄은 파일의 줄 순서 그대로다.
  const expectedRows = rowsFromCsv("predictive-maintenance.csv")
  expect(expectedRows.length).toBe(20)
  expect(expectedRows[0]).toEqual({ air_temperature_k: 298.9, process_temperature_k: 308.8, rotational_speed_rpm: 1529, torque_nm: 32.7, tool_wear_min: 53, product_type: 0 })
  expect(cap.requestBody.aas_composition_id).toBe(PM_COMPOSITION)
  expect(cap.requestBody.rows).toEqual(expectedRows)

  // 화면
  await expect(page.getByTestId("result-summary")).toContainText("20줄")
  const shown = await readTable(page)
  expect(shown.length).toBe(20)
  expectTablePage(shown, preds, 0)
  await expect(page.getByTestId("rounding-note")).toHaveText(PERCENT_NOTE)

  // JSON 탭: 원값 그대로
  await page.getByRole("tab", { name: "JSON" }).last().click()
  const jsonText = (await page.locator("pre").last().textContent()) ?? ""
  const json = JSON.parse(jsonText)
  expect(json.result_id).toBe(cap.resultId)
  expect(json.predictions).toEqual(preds)
  await page.getByRole("tab", { name: "미리보기" }).click()

  // 내려받은 CSV: 원값 전체 자리
  const csv = await downloadCsv(page)
  expectCsvMatches(csv, expectedRows, preds)
})

test("큰 추론 9000줄: 첫 쪽 · 줄 수 · 다음 쪽 · 내려받은 CSV 9000줄이 API 와 같다", async ({ page }) => {
  await page.goto(PM)
  await page.getByTestId("input-mode-csv").click()
  await page.getByTestId("csv-file").setInputFiles(path.join(SAMPLES, "predictive-maintenance-9000.csv"))
  await expect(page.getByTestId("csv-info")).toContainText("9000줄")
  const cap = await runAndCapture(page, () => runButton(page).click())
  expect(cap.status).toBe(202)
  const de = await deDirect(page, cap)
  const preds = de.predictions
  expect(preds.length).toBe(9000)

  const expectedRows = rowsFromCsv("predictive-maintenance-9000.csv")
  expect(expectedRows.length).toBe(9000)
  expect(cap.requestBody.rows).toEqual(expectedRows)

  await expect(page.getByTestId("result-summary")).toContainText("9000줄", { timeout: 60_000 })
  await expect(page.getByTestId("result-pager")).toContainText("9000줄 중 1~50줄")
  const first = await readTable(page)
  expect(first.length).toBe(50)
  expectTablePage(first, preds, 0)
  await expect(page.getByTestId("rounding-note")).toHaveText(PERCENT_NOTE)

  await page.getByRole("button", { name: "다음", exact: true }).click()
  await expect(page.getByTestId("result-pager")).toContainText("9000줄 중 51~100줄")
  expectTablePage(await readTable(page), preds, 50)

  const csv = await downloadCsv(page)
  expectCsvMatches(csv, expectedRows, preds)
})

test("이미지: 다섯 이름 · 순서 · 확률 글자와 원값 · width · height 가 API 와 같다", async ({ page }) => {
  await page.goto("/models/squeezenet-image-classification/deploy")
  const file = path.join(SAMPLES, "squeezenet-image-classification.png")
  const bytes = readFileSync(file)
  await page.getByLabel("파일 image").setInputFiles(file)
  // 올리는 본문은 Blob 이라 request 이벤트로는 안 보인다. 길을 지나가는 순간에 읽고 그대로 보낸다.
  let uploaded: Buffer | null = null
  await page.route("**/api/inference-inputs", async (route) => {
    uploaded = route.request().postDataBuffer()
    await route.continue()
  })
  const cap = await runAndCapture(page, () => runButton(page).click())
  // 올린 바이트가 고른 파일과 같다.
  expect(uploaded).not.toBeNull()
  expect(Buffer.compare(uploaded!, bytes)).toBe(0)

  const de = await deDirect(page, cap)
  const p = de.predictions[0] as { labels: { label: string; probability: number }[]; width: number; height: number }
  expect(p.labels.length).toBe(5)

  const items = page.getByTestId("result-ranked-labels").locator("li")
  await expect(items).toHaveCount(5)
  for (let i = 0; i < 5; i++) {
    const li = items.nth(i)
    await expect(li.locator("span").first()).toHaveText(p.labels[i].label)
    const num = li.locator("span.font-mono")
    await expect(num).toHaveText(pct(p.labels[i].probability))
    await expect(num).toHaveAttribute("title", JSON.stringify(p.labels[i].probability))
  }
  await expect(page.getByTestId("rounding-note")).toHaveText(RANK_NOTE)

  const cards = page.getByTestId("prediction-cards")
  for (const k of ["width", "height"] as const) {
    await expect(cards.locator(`xpath=.//p[normalize-space()='${k}']/following-sibling::p[1]`)).toHaveText(String(p[k]))
  }

  // JSON 탭에도 원값이 있다.
  await page.getByRole("tab", { name: "JSON" }).last().click()
  const json = JSON.parse((await page.locator("pre").last().textContent()) ?? "")
  expect(json.predictions).toEqual(de.predictions)
})

// 시각 글자 규칙: 소수 한 자리로 먼저 반올림한 뒤 m:ss.s
function clockExpected(s: number): string {
  const tenths = Math.round(s * 10)
  const m = Math.floor(tenths / 600)
  const sec = (tenths - m * 600) / 10
  return `${m}:${sec.toFixed(1).padStart(4, "0")}`
}

test("음성: 구간 시작 · 끝 글자와 원값 · speech_seconds · duration_seconds · sample_rate 가 API 와 같다", async ({ page }) => {
  await page.goto("/models/silero-voice-activity/deploy")
  await page.getByLabel("파일 audio").setInputFiles(path.join(SAMPLES, "silero-voice-activity.wav"))
  const cap = await runAndCapture(page, () => runButton(page).click())
  const de = await deDirect(page, cap)
  const p = de.predictions[0] as unknown as { segments: { start: number; end: number }[]; speech_seconds: number; duration_seconds: number; sample_rate: number }

  const rows = page.getByTestId("segment-row")
  await expect(rows).toHaveCount(p.segments.length)
  for (let i = 0; i < p.segments.length; i++) {
    const t = rows.nth(i).locator("span").first()
    await expect(t).toHaveText(`${clockExpected(p.segments[i].start)} – ${clockExpected(p.segments[i].end)}`)
    await expect(t).toHaveAttribute("title", `${p.segments[i].start} – ${p.segments[i].end}`)
  }
  if (p.segments.length > 0) await expect(page.getByTestId("rounding-note")).toHaveText(TIME_NOTE)

  const cards = page.getByTestId("prediction-cards")
  for (const k of ["speech_seconds", "duration_seconds", "sample_rate"] as const) {
    await expect(cards.locator(`xpath=.//p[normalize-space()='${k}']/following-sibling::p[1]`)).toHaveText(String(p[k]))
  }

  await page.getByRole("tab", { name: "JSON" }).last().click()
  const json = JSON.parse((await page.locator("pre").last().textContent()) ?? "")
  expect(json.predictions).toEqual(de.predictions)
})

test("이력 탭: 목록이 API 와 한 칸씩 같고, 줄을 고르면 그 결과의 예측이 같다", async ({ page }) => {
  const listRes = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === `/api/de/model-versions/${PM_VERSION}/inference-results`)
  await page.goto(PM)
  await page.getByRole("tab", { name: "이력" }).click()
  const relay = await listRes
  expect(relay.status()).toBe(200)
  const relayText = await relay.text()
  const q = new URL(relay.url()).search
  const direct = await page.request.get(`${DE}/model-versions/${PM_VERSION}/inference-results${q}`)
  expect(await direct.text()).toBe(relayText)
  const items = JSON.parse(relayText).items as {
    result_id: number
    inference_job_id: number | null
    continued_by_job: number | null
    input_row_count: number
    prediction_count: number
    execution_ms: number | null
    created_at: string
    provenance?: string | null
  }[]
  expect(items.length).toBeGreaterThan(0)

  const rows = page.getByTestId("history-row")
  await expect(rows).toHaveCount(items.length)
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    const cells = await rows.nth(i).locator("td").allTextContents()
    expect(cells[0]).toBe(String(it.result_id))
    expect(cells[1]).toBe(await page.evaluate((iso) => new Date(iso).toLocaleString("ko-KR", { hour12: false }), it.created_at))
    expect(cells[2]).toBe(String(it.input_row_count))
    expect(cells[3]).toBe(String(it.prediction_count))
    expect(cells[4]).toBe(it.execution_ms === null ? "-" : String(it.execution_ms))
    expect(cells[5]).toBe(it.inference_job_id !== null || it.continued_by_job !== null ? "큰 추론" : "바로")
    expect(cells[6]).toBe(PROV_WORD[provOf(it.provenance)])
  }

  // 줄 수가 50 이하인 결과 하나를 골라, 화면의 표와 DE 의 예측을 비교한다.
  const idx = items.findIndex((it) => it.prediction_count > 0 && it.prediction_count <= 50)
  expect(idx).toBeGreaterThanOrEqual(0)
  const pick = items[idx]
  await rows.nth(idx).click()
  await expect(page.getByTestId("picked-note")).toContainText(String(pick.result_id))
  const de = await (await page.request.get(`${DE}/inference-results/${pick.result_id}`)).json()
  expect(de.prediction_count).toBe(pick.prediction_count)
  expect(de.provenance ?? null).toBe(pick.provenance ?? null)
  await expectProvenanceShown(page, de.provenance)
  await expect(page.getByTestId("result-summary")).toContainText(`${de.predictions.length}줄`)
  const shown = await readTable(page)
  expect(shown.length).toBe(de.predictions.length)
  expectTablePage(shown, de.predictions, 0)
  await page.getByRole("tab", { name: "JSON" }).last().click()
  const json = JSON.parse((await page.locator("pre").last().textContent()) ?? "")
  expect(json.predictions).toEqual(de.predictions)
})

// ---------- 입력 쪽 ----------
async function typeRows(page: Page, rows: typeof TYPED) {
  for (let r = 0; r < rows.length; r++) {
    if (r > 0) await page.getByRole("button", { name: "줄 추가" }).click()
    const n = r + 1
    for (const k of KEYS.slice(0, 5)) await page.getByLabel(`${n}번째 줄 ${k}`).fill(rows[r][k as keyof (typeof rows)[0]])
    await page.getByLabel(`${n}번째 줄 product_type`).click()
    await page.getByRole("option", { name: rows[r].product_type, exact: true }).click()
  }
}

async function runAndExpectRows(page: Page, expected: Row[]) {
  const cap = await runAndCapture(page, () => runButton(page).click())
  expect(cap.requestBody.aas_composition_id).toBe(PM_COMPOSITION)
  expect(cap.requestBody.rows).toEqual(expected)
  await expect(runButton(page)).toBeEnabled({ timeout: 60_000 })
  return cap
}

test("입력 직접 입력 표: 손으로 친 값이 그대로 가고, 범주 L 은 0 이 된다", async ({ page }) => {
  await page.goto(PM)
  await typeRows(page, TYPED)
  const cap = await runAndExpectRows(page, TYPED_EXPECTED)
  // 글자 수준: 14자리 소수 · 뒤 0 이 없는 298.9 · 작은 수가 깎이지 않았다.
  expect(cap.requestText).toContain('"air_temperature_k":298.9,')
  expect(cap.requestText).toContain('"torque_nm":0.1234567890123,')
  expect(cap.requestText).toContain('"torque_nm":1e-7,')
  expect(cap.requestText).toContain('"tool_wear_min":9007199254740991,')
  expect(cap.requestText).toContain('"product_type":0}')
  await deDirect(page, cap)
})

test("입력 JSON 탭: 표에서 넘어온 줄 · 손으로 친 JSON · 다시 표로 돌아온 줄이 모두 같은 줄을 보낸다", async ({ page }) => {
  await page.goto(PM)
  await typeRows(page, TYPED)
  await page.getByRole("tab", { name: "JSON" }).first().click()
  const box = page.getByLabel("입력 JSON")
  // 표에서 넘어온 글자
  expect(JSON.parse(await box.inputValue())).toEqual(TYPED_EXPECTED)
  await runAndExpectRows(page, TYPED_EXPECTED)

  // 손으로 친 JSON (뒤 0 · 지수 표기)
  await box.fill(`[
  {"air_temperature_k": 298.90, "process_temperature_k": 308.8, "rotational_speed_rpm": 1529, "torque_nm": 0.1234567890123, "tool_wear_min": 0, "product_type": 0},
  {"air_temperature_k": 304.4999999999, "process_temperature_k": 313.8, "rotational_speed_rpm": 2886, "torque_nm": 1e-7, "tool_wear_min": 9007199254740991, "product_type": 2},
  {"air_temperature_k": 300.0, "process_temperature_k": 310.000, "rotational_speed_rpm": 1500, "torque_nm": 40, "tool_wear_min": 50, "product_type": 1}
]`)
  await runAndExpectRows(page, TYPED_EXPECTED)

  // 다시 표로 돌아와도 같다(0 은 L 로 보이고 다시 0 으로 간다).
  await page.getByRole("tab", { name: "직접 입력" }).click()
  await expect(page.getByLabel("1번째 줄 product_type")).toContainText("L")
  await expect(page.getByLabel("2번째 줄 product_type")).toContainText("H")
  await runAndExpectRows(page, TYPED_EXPECTED)
})

test("입력 CSV: 쓰지 않는 칸은 안 가고, 범주는 0 으로 바뀌고, 20줄 시험 파일은 파일 순서 그대로 간다", async ({ page }) => {
  await page.goto(PM)
  await page.getByTestId("input-mode-csv").click()
  const csvInput = page.getByTestId("csv-file")

  // 같은 값을 CSV 로: 뜻 없는 칸 둘이 섞여 있다.
  const head = "udi_source_row,air_temperature_k,process_temperature_k,rotational_speed_rpm,torque_nm,tool_wear_min,product_type,actual_machine_failure"
  const body = TYPED.map((r, i) => [i + 1, ...KEYS.map((k) => r[k as keyof typeof r]), 1].join(",")).join("\r\n")
  await csvInput.setInputFiles({ name: "typed.csv", mimeType: "text/csv", buffer: Buffer.from(`${head}\r\n${body}\r\n`) })
  await expect(page.getByTestId("csv-ignored")).toContainText("udi_source_row")
  await expect(page.getByTestId("csv-ignored")).toContainText("actual_machine_failure")
  const cap = await runAndExpectRows(page, TYPED_EXPECTED)
  expect(cap.requestText).not.toContain("udi_source_row")
  expect(cap.requestText).not.toContain("actual_machine_failure")

  // 20줄 시험 파일
  await csvInput.setInputFiles(path.join(SAMPLES, "predictive-maintenance.csv"))
  await expect(page.getByTestId("csv-info")).toContainText("20줄")
  await expect(page.getByTestId("csv-ignored")).toContainText("udi_source_row")
  const sampleExpected = rowsFromCsv("predictive-maintenance.csv")
  const cap2 = await runAndExpectRows(page, sampleExpected)
  expect(cap2.requestText).not.toContain("udi_source_row")
  expect(cap2.requestText).not.toContain("actual_machine_failure")
})
