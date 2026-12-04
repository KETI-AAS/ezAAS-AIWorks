import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"

import { expect, test, type APIRequestContext, type Page, type Response } from "@playwright/test"

import { provenanceWord } from "../lib/inference/provenance"

// 결과 값 정확도 시험. 가짜 응답 없음. 시험 스택(엔진) · 그 엔진을 가리키는 개발 서버가 떠 있어야 한다.
// 화면 글자를 읽어 같은 요청의 API 응답과 바로 비교한다. 어긋나면 시험을 고치지 않고 알린다.
// 사람 PoC 스택(8000 · 3000)에 대고 돌리지 않는다. 필요한 환경 변수가 없으면 건너뛰지 않고 실패한다.
//   E2E_BASE_URL  개발 서버   E2E_DE_URL  같은 엔진 API   E2E_ACTOR  엔진에 넘길 사용자 번호
//   E2E_FACTS     직접 예측 기준값 JSON({rows, predictions})
//   E2E_BIG_CSV   15만 줄 합성 CSV 경로(머리줄 = 엔진 입력 이름 순서)   E2E_BIG_FACTS  JSON({rows: 줄 수, predictions: 직접 예측})
//   E2E_PM_COMPOSITION  보낸 요청의 aas_composition_id 가 이 값이어야 한다(시험 스택이 찍은 묶음 번호)
// 판 번호는 화면의 data-version-id 에서, 칸 이름 · 출력 이름은 엔진 명세(input-contract)에서 읽는다.
// 파일 모델(그림 · 소리) 시험은 file-models-live.spec.ts 에, 견본 열이 명세와 다를 때의 알림은 engine-contract.spec.ts 에 있다.
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 이 시험은 시험 스택에서만 돈다`)
  return v
}
const BASE = process.env.E2E_BASE_URL?.trim() ?? ""
const deUrl = () => need("E2E_DE_URL").replace(/\/+$/, "")
const actorHeaders = () => ({ "x-actor-user-id": need("E2E_ACTOR") })
const PM = "/models/predictive-maintenance/deploy"

type Row = Record<string, unknown>
type Facts = { rows: Record<string, number>[]; predictions: number[] }
const loadFacts = (): Facts => JSON.parse(readFileSync(need("E2E_FACTS"), "utf-8")) as Facts
type Feature = { name: string; dtype: string }
type Contract = { features: Feature[]; output_contract: { element: string; outputs: { name: string }[] } }

// 판 번호 · 칸 이름 · 출력 이름을 화면과 엔진 명세에서 읽는다.
type Boot = { v: number; names: string[]; outs: string[] }
async function boot(page: Page): Promise<Boot> {
  await page.goto(PM)
  const v = await page.getByTestId("inference-workbench").getAttribute("data-version-id")
  expect(v, "화면이 엔진 판에 묶여 있어야 한다").toMatch(/^\d+$/)
  const res = await page.request.get(`${BASE}/api/de/model-versions/${v}/input-contract`)
  expect(res.status()).toBe(200)
  const c = (await res.json()) as Contract
  return { v: Number(v), names: c.features.map((f) => f.name), outs: c.output_contract.outputs.map((o) => o.name) }
}

// 한 줄의 답에서 출력 o 의 값. 낱값 답이면 그 값, 이름 붙은 답이면 그 이름의 값.
const valueOf = (pred: unknown, o: string): number =>
  typeof pred === "object" && pred !== null ? Number((pred as Row)[o]) : Number(pred)

// 모델이 꺼져 있으면 첫 시험이 깨우느라 25초쯤 걸린다.
test.beforeEach(() => {
  test.setTimeout(240_000)
  need("E2E_BASE_URL")
})

async function stateOf(request: APIRequestContext, v: string): Promise<string> {
  const res = await request.get(`${BASE}/api/de/model-versions/${v}`)
  return (await res.json()).serving.state
}

// 시작할 때 꺼져 있던 표 모델만 마지막에 끈다. 번호는 첫 쪽 HTML 에서 읽는다.
let pmWasOff = false
let pmVersion: string | undefined
test.beforeAll(async ({ playwright }) => {
  const ctx = await playwright.request.newContext()
  try {
    pmVersion = /data-version-id="(\d+)"/.exec(await (await ctx.get(`${BASE}${PM}`)).text())?.[1]
    if (pmVersion) pmWasOff = (await stateOf(ctx, pmVersion)) === "off"
  } finally {
    await ctx.dispose()
  }
})
test.afterAll(async ({ playwright }) => {
  if (!pmWasOff || !pmVersion) return
  const ctx = await playwright.request.newContext()
  try {
    await ctx.post(`${BASE}/api/de/model-versions/${pmVersion}/sleep`)
  } catch {
    // 끄지 못하면 엔진이 유휴 시간 뒤 스스로 재운다.
  } finally {
    await ctx.dispose()
  }
})

// 손으로 쓴 입력(칸 순서대로). 뒤의 0 · 열네 자리 소수 · 아주 작은 수 · 안전 정수 끝 값. 칸은 다섯 개(명세 순서).
const TYPED: string[][] = [
  ["298.90", "308.8", "1529", "0.1234567890123", "0"],
  ["304.4999999999", "313.8", "2886", "0.0000001", "9007199254740991"],
  ["300.0", "310.000", "1500", "40", "50"],
]
const TYPED_NUM: number[][] = [
  [298.9, 308.8, 1529, 0.1234567890123, 0],
  [304.4999999999, 313.8, 2886, 1e-7, 9007199254740991],
  [300, 310, 1500, 40, 50],
]
const typedRows = (names: string[], nums: number[][]): Row[] => nums.map((r) => Object.fromEntries(names.map((n, i) => [n, r[i]])))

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
  screenBody: { result_id: number; predictions: unknown[] } & Record<string, unknown>
  screenText: string
}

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

// 같은 결과를 중계 없이 엔진에서 바로 읽어, 화면이 받은 본문과 같은지 확인하고 돌려 준다.
async function deDirect(page: Page, cap: Captured, version: number) {
  const res = await page.request.get(`${deUrl()}/inference-results/${cap.resultId}`, { headers: actorHeaders() })
  expect(res.status()).toBe(200)
  const text = await res.text()
  const direct = JSON.parse(text)
  expect(direct.result_id).toBe(cap.resultId)
  expect(direct.ai_model_version_id).toBe(version)
  expect(cap.screenBody.predictions).toEqual(direct.predictions)
  expect(direct.provenance ?? null).toBe(cap.screenBody.provenance ?? null)
  await expectProvenanceShown(page, cap.screenBody.provenance)
  if (cap.status === 202) expect(cap.screenText).toBe(text)
  return direct as { result_id: number; predictions: unknown[]; input_row_count: number; prediction_count: number }
}

const provOf = (v: unknown) => (v === "real" || v === "simulated" ? v : "unknown")

type Scope = Pick<Page, "getByTestId">
async function expectProvenanceShown(page: Page, apiValue: unknown, scope: Scope = page) {
  const want = provOf(apiValue)
  await expect(scope.getByTestId("provenance-badge")).toHaveAttribute("data-provenance", want)
  await expect(scope.getByTestId("provenance-note")).toHaveCount(want === "real" ? 0 : 1)
}

const runButton = (page: Page) => page.getByRole("button", { name: "입력값으로 추론하기" })

type Shown = { heads: string[]; rows: { n: string; cells: string[]; titles: (string | null)[] }[] }
async function readTable(page: Scope): Promise<Shown> {
  const table = page.getByTestId("result-table")
  const heads = (await table.locator("thead th").allTextContents()).map((h) => h.trim())
  const rows = await table.locator("tbody tr").evaluateAll((trs) =>
    trs.map((tr) => {
      const tds = Array.from(tr.querySelectorAll("td"))
      return { n: tds[0].textContent ?? "", cells: tds.slice(1).map((td) => td.textContent ?? ""), titles: tds.slice(1).map((td) => td.getAttribute("title")) }
    }),
  )
  return { heads, rows }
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

// 명세의 출력마다 결과 표에 그 칸이 있고, 줄 번호 · 값이 엔진 답과 같다. 확률(%) 칸은 없다.
function expectTablePage(shown: Shown, outs: string[], preds: unknown[], from: number) {
  expect(shown.heads.some((h) => h.includes("%") || /probability|확률/.test(h)), `확률 칸이 없다: ${shown.heads.join(" | ")}`).toBe(false)
  for (const o of outs) {
    const col = shown.heads.findIndex((h) => h.startsWith(o))
    expect(col, `결과 표에 ${o} 칸: ${shown.heads.join(" | ")}`).toBeGreaterThanOrEqual(0)
    for (let k = 0; k < shown.rows.length; k++) {
      const i = from + k
      expect(shown.rows[k].n).toBe(String(i + 1))
      const cell = shown.rows[k].cells[col - 1]
      expect(Number(cell)).toBe(valueOf(preds[i], o))
      expect(cell).not.toContain("%")
    }
  }
}

function expectCsvMatches(csv: { header: string[]; rows: string[][] }, names: string[], outs: string[], sent: Row[], preds: unknown[]) {
  expect(csv.header).toEqual(["줄", ...names, ...outs])
  expect(csv.rows.length).toBe(preds.length)
  expect(csv.rows.length).toBe(sent.length)
  for (let i = 0; i < preds.length; i++) {
    const r = csv.rows[i]
    if (r[0] !== String(i + 1)) throw new Error(`CSV ${i + 1}번째 줄 번호 ${r[0]}`)
    names.forEach((k, c) => {
      if (Number(r[1 + c]) !== sent[i][k]) throw new Error(`CSV ${i + 1}번째 줄 입력 ${k}: ${r[1 + c]} != ${String(sent[i][k])}`)
    })
    outs.forEach((o, c) => {
      if (Number(r[1 + names.length + c]) !== valueOf(preds[i], o)) throw new Error(`CSV ${i + 1}번째 줄 ${o}: ${r[1 + names.length + c]} != ${String(valueOf(preds[i], o))}`)
    })
  }
}

// 보낸 요청의 묶음 번호는 시험 스택이 찍은 그 판의 묶음 번호여야 한다(옛 시험의 정확한 값 단언을 유지).
function expectComposition(body: Record<string, unknown>) {
  expect(body.aas_composition_id).toBe(Number(need("E2E_PM_COMPOSITION")))
}

// ---------- 출력 쪽 ----------
test("표 20줄: 줄 수 · 순서 · 명세 출력 칸 · JSON 탭 · 내려받은 CSV 가 API 와 같다", async ({ page }) => {
  const facts = loadFacts()
  const rowsIn = facts.rows.slice(0, 20)
  const { v, names, outs } = await boot(page)
  await page.getByTestId("input-mode-json").click()
  await page.getByLabel("입력 JSON").fill(JSON.stringify(rowsIn))
  const cap = await runAndCapture(page, () => runButton(page).click())
  const de = await deDirect(page, cap, v)
  const preds = de.predictions
  expect(preds.length).toBe(20)
  // 엔진 답 = 직접 예측(줄마다, 순서 그대로)
  expect(preds.map(Number)).toEqual(facts.predictions.slice(0, 20))

  // 입력: 보낸 줄은 기준 입력의 줄 순서 그대로다.
  expectComposition(cap.requestBody)
  expect(cap.requestBody.rows).toEqual(rowsIn)

  await expect(page.getByTestId("result-summary")).toContainText("20줄")
  const shown = await readTable(page)
  expect(shown.rows.length).toBe(20)
  expectTablePage(shown, outs, preds, 0)
  // 확률 칸이 없으므로 확률 반올림 안내도 없다.
  await expect(page.getByTestId("rounding-note")).toHaveCount(0)

  await page.getByTestId("result-step").getByText("받은 그대로 보기").click()
  const json = JSON.parse((await page.getByTestId("raw-json").locator("pre").last().textContent()) ?? "")
  expect(json.result_id).toBe(cap.resultId)
  expect(json.predictions).toEqual(preds)

  const csv = await downloadCsv(page)
  expectCsvMatches(csv, names, outs, rowsIn, preds)
})

test("큰 추론 9000줄: 첫 쪽 · 줄 수 · 다음 쪽 · 내려받은 CSV 9000줄이 API 와 같다", async ({ page }) => {
  const facts = loadFacts()
  const N = 9000
  const { v, names, outs } = await boot(page)
  const expectedRows = Array.from({ length: N }, (_, i) => facts.rows[i % facts.rows.length])
  const csvText = [names.join(","), ...expectedRows.map((r) => names.map((n) => r[n]).join(","))].join("\n") + "\n"
  await page.getByTestId("input-mode-csv").click()
  await page.getByTestId("csv-file").setInputFiles({ name: "big.csv", mimeType: "text/csv", buffer: Buffer.from(csvText) })
  await expect(page.getByTestId("csv-info")).toContainText("9000줄")
  const cap = await runAndCapture(page, () => runButton(page).click())
  expect(cap.status).toBe(202)
  const de = await deDirect(page, cap, v)
  const preds = de.predictions
  expect(preds.length).toBe(N)
  // 엔진 답 = 직접 예측을 되풀이한 것
  expect(preds.map(Number)).toEqual(expectedRows.map((_, i) => facts.predictions[i % facts.predictions.length]))
  expect(cap.requestBody.rows).toEqual(expectedRows)

  await expect(page.getByTestId("result-summary")).toContainText("9000줄", { timeout: 60_000 })
  await expect(page.getByTestId("result-pager")).toContainText("9000줄 중 1~50줄")
  const first = await readTable(page)
  expect(first.rows.length).toBe(50)
  expectTablePage(first, outs, preds, 0)

  await page.getByRole("button", { name: "다음", exact: true }).click()
  await expect(page.getByTestId("result-pager")).toContainText("9000줄 중 51~100줄")
  expectTablePage(await readTable(page), outs, preds, 50)

  const csv = await downloadCsv(page)
  expectCsvMatches(csv, names, outs, expectedRows, preds)
})

const isFileGet = (r: Response) =>
  r.request().method() === "GET" && /^\/api\/de\/inference-results\/\d+$/.test(new URL(r.url()).pathname) && r.status() === 200
const sha256 = (b: Buffer | string) => createHash("sha256").update(b).digest("hex")

test("큰 추론 15만 줄(파일 결과): 앞 1000줄 표 · 전체 CSV · 결과 파일 sha256 · 행위자", async ({ page }) => {
  test.setTimeout(900_000)
  const facts = JSON.parse(readFileSync(need("E2E_BIG_FACTS"), "utf-8")) as { rows: number; predictions: unknown[] }
  const N = facts.predictions.length
  expect(N).toBe(150000)
  const csvPath = need("E2E_BIG_CSV")
  const { names, outs } = await boot(page)

  // ① 합성 CSV: 머리줄은 엔진 입력 이름 순서, 줄마다 숫자로 바꾼 입력
  const csvText = readFileSync(csvPath, "utf-8")
  const lines = csvText.split(/\r?\n/).filter((l) => l !== "")
  expect(lines[0].split(",")).toEqual(names)
  expect(lines.length - 1).toBe(N)
  const sent: Row[] = lines.slice(1).map((l) => {
    const cells = l.split(",")
    return Object.fromEntries(names.map((n, i) => [n, Number(cells[i])]))
  })

  // ② 파일 그대로 올림
  await page.getByTestId("input-mode-csv").click()
  await page.getByTestId("csv-file").setInputFiles({ name: "big150k.csv", mimeType: "text/csv", buffer: Buffer.from(csvText) })
  await expect(page.getByTestId("csv-info")).toContainText("150000줄")

  // ③ 큰 추론으로 간다(predict 로 가면 실패). 결과 읽기에서 결과 번호를 얻는다.
  const jobRes = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/de/inference-jobs" && r.status() === 202, { timeout: 200_000 })
  const resultGet = page.waitForResponse(isFileGet, { timeout: 400_000 })
  resultGet.catch(() => {})
  await runButton(page).click()
  await jobRes
  const rid = (await (await resultGet).json()).result_id as number

  // ④ 앞 1000줄 표
  await expect(page.getByTestId("result-file-head-note")).toHaveText("앞 1000줄만 보임 · 전체 150000줄", { timeout: 180_000 })
  await expect(page.getByTestId("result-file")).toHaveCount(0)
  const first = await readTable(page)
  expect(first.rows.length).toBe(50)
  expectTablePage(first, outs, facts.predictions, 0)
  await expect(page.getByTestId("result-pager")).toContainText("1000줄 중 1~50줄")
  await page.getByRole("button", { name: "다음", exact: true }).click()
  await expect(page.getByTestId("result-pager")).toContainText("1000줄 중 51~100줄")
  expectTablePage(await readTable(page), outs, facts.predictions, 50)

  // ⑤ 전체 CSV
  const csv = await downloadCsv(page)
  expectCsvMatches(csv, names, outs, sent, facts.predictions)

  // ⑥ 엔진 직접: 결과 파일의 해시 · 길이 · 내용
  const info = await (await page.request.get(`${deUrl()}/inference-results/${rid}`, { headers: actorHeaders() })).json()
  expect(info.result_file.purged).toBe(false)
  const direct = await page.request.get(`${deUrl()}/inference-results/${rid}/file`, { headers: actorHeaders() })
  expect(direct.status()).toBe(200)
  const body = await direct.body()
  expect(sha256(body)).toBe(direct.headers()["x-content-sha256"])
  expect(sha256(body)).toBe(info.result_file.content_hash)
  expect(body.length).toBe(info.result_file.size_bytes)
  expect(body.length).toBe(Number(direct.headers()["content-length"]))
  const answers = JSON.parse(body.toString("utf-8")) as unknown[]
  expect(answers.length).toBe(N)
  for (let i = 0; i < N; i++) for (const o of outs) if (valueOf(answers[i], o) !== valueOf(facts.predictions[i], o)) throw new Error(`결과 파일 ${i + 1}번째 줄 ${o}`)
  const relayed = await page.request.get(`${BASE}/api/de/inference-results/${rid}/file`)
  expect(relayed.status()).toBe(200)
  expect(sha256(await relayed.body())).toBe(info.result_file.content_hash)

  // ⑦ 다른 행위자는 404, 행위자 머리글이 없으면 400
  const other = await page.request.get(`${deUrl()}/inference-results/${rid}/file`, { headers: { "x-actor-user-id": String(Number(need("E2E_ACTOR")) + 1000) } })
  expect(other.status()).toBe(404)
  expect((await other.json()).error.code).toBe("inference.result_not_found")
  const none = await page.request.get(`${deUrl()}/inference-results/${rid}/file`)
  expect(none.status()).toBe(400)
  expect((await none.json()).error.code).toBe("request.invalid")
})

test("지난 결과: 목록이 API 와 한 칸씩 같고, 줄을 고르면 그 결과의 예측이 같다", async ({ page }) => {
  const facts = loadFacts()
  // 이력에 고를 수 있는 결과가 있게 먼저 한 번 돌린다(기준 입력 5줄).
  const { v, outs } = await boot(page)
  await page.getByTestId("input-mode-json").click()
  await page.getByLabel("입력 JSON").fill(JSON.stringify(facts.rows.slice(0, 5)))
  await runAndCapture(page, () => runButton(page).click())

  await page.goto(PM)
  // 「지난 결과」 는 펼칠 때만 이력을 읽는다(걸음 ① 맨 아래 접힘). 펼치는 걸음이 목록 요청을 부른다.
  const listRes = page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === `/api/de/model-versions/${v}/inference-results`)
  await page.getByTestId("input-past-fold").locator("summary").click()
  const relay = await listRes
  expect(relay.status()).toBe(200)
  const relayText = await relay.text()
  const q = new URL(relay.url()).search
  const direct = await page.request.get(`${deUrl()}/model-versions/${v}/inference-results${q}`, { headers: actorHeaders() })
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
    expect(cells[5]).toBe(it.inference_job_id !== null || it.continued_by_job !== null ? "작업으로 처리" : "바로 처리")
    expect(cells[6]).toBe(provenanceWord(it.provenance)) // 낱말은 화면과 같은 표(provenance.ts)에서 — 시험이 따로 적지 않는다
  }

  // 줄 수가 50 이하인 결과 하나를 골라, 화면의 표와 엔진의 예측을 비교한다.
  const idx = items.findIndex((it) => it.prediction_count > 0 && it.prediction_count <= 50)
  expect(idx).toBeGreaterThanOrEqual(0)
  const pick = items[idx]
  await rows.nth(idx).click()
  await expect(page.getByTestId("picked-note")).toContainText(String(pick.result_id))
  const de = await (await page.request.get(`${deUrl()}/inference-results/${pick.result_id}`, { headers: actorHeaders() })).json()
  expect(de.prediction_count).toBe(pick.prediction_count)
  expect(de.provenance ?? null).toBe(pick.provenance ?? null)
  // 고른 결과는 지난 결과 안에 그려진다(걸음 ① 에는 결과 카드가 없다).
  const past = page.getByTestId("past-results")
  await expectProvenanceShown(page, de.provenance, past)
  await expect(past.getByTestId("result-summary")).toContainText(`${de.predictions.length}줄`)
  const shown = await readTable(past)
  expect(shown.rows.length).toBe(de.predictions.length)
  expectTablePage(shown, outs, de.predictions, 0)
  await past.getByText("받은 그대로 보기").click()
  const json = JSON.parse((await past.getByTestId("picked-raw-json").locator("pre").last().textContent()) ?? "")
  expect(json.predictions).toEqual(de.predictions)
})

// ---------- 입력 쪽 ----------
async function typeRows(page: Page, names: string[], rows: string[][]) {
  for (let r = 0; r < rows.length; r++) {
    if (r > 0) await page.getByRole("button", { name: "줄 추가" }).click()
    for (const [c, k] of names.entries()) await page.getByLabel(`${r + 1}번째 줄 ${k}`).fill(rows[r][c])
  }
}

// 걸음 ③ 결과 카드에서 입력 카드(걸음 ①)로 돌아온다. 입력 값은 남아 있다.
async function backToInput(page: Page) {
  await page.getByTestId("result-rerun").click()
  await expect(runButton(page)).toBeEnabled({ timeout: 60_000 })
}

// 보낸 줄을 확인하고 결과 카드가 뜰 때까지 기다린다(결과 카드를 보는 단언이 이어서 있을 수 있어 입력으로 돌아가지 않는다).
async function runAndExpectRows(page: Page, expected: Row[]) {
  const cap = await runAndCapture(page, () => runButton(page).click())
  expectComposition(cap.requestBody)
  expect(cap.requestBody.rows).toEqual(expected)
  await expect(page.getByTestId("prediction-result")).toBeVisible({ timeout: 60_000 })
  return cap
}

test("입력 직접 입력 표: 손으로 친 값이 그대로 간다", async ({ page }) => {
  const { v, names } = await boot(page)
  await typeRows(page, names, TYPED)
  const cap = await runAndExpectRows(page, typedRows(names, TYPED_NUM))
  // 글자 수준: 14자리 소수 · 뒤 0 이 없는 298.9 · 작은 수가 깎이지 않았다.
  expect(cap.requestText).toContain(`${JSON.stringify(names[0])}:298.9,`)
  expect(cap.requestText).toContain(`${JSON.stringify(names[3])}:0.1234567890123,`)
  expect(cap.requestText).toContain(`${JSON.stringify(names[3])}:1e-7,`)
  expect(cap.requestText).toContain(`${JSON.stringify(names[4])}:9007199254740991}`)
  await deDirect(page, cap, v)
})

test("입력 JSON 탭: 표에서 넘어온 줄 · 손으로 친 JSON · 다시 표로 돌아온 줄이 모두 같은 줄을 보낸다", async ({ page }) => {
  const { names } = await boot(page)
  const expected = typedRows(names, TYPED_NUM)
  await typeRows(page, names, TYPED)
  await page.getByTestId("input-mode-json").click()
  const box = page.getByLabel("입력 JSON")
  // 표에서 넘어온 글자
  expect(JSON.parse(await box.inputValue())).toEqual(expected)
  await runAndExpectRows(page, expected)
  await backToInput(page)

  // 손으로 친 JSON (뒤 0 · 지수 표기)
  const k = (i: number) => JSON.stringify(names[i])
  await box.fill(`[
  {${k(0)}: 298.90, ${k(1)}: 308.8, ${k(2)}: 1529, ${k(3)}: 0.1234567890123, ${k(4)}: 0},
  {${k(0)}: 304.4999999999, ${k(1)}: 313.8, ${k(2)}: 2886, ${k(3)}: 1e-7, ${k(4)}: 9007199254740991},
  {${k(0)}: 300.0, ${k(1)}: 310.000, ${k(2)}: 1500, ${k(3)}: 40, ${k(4)}: 50}
]`)
  await runAndExpectRows(page, expected)
  await backToInput(page)

  // 다시 표로 돌아와도 같다.
  await page.getByRole("tab", { name: "직접 입력" }).click()
  await expect(page.getByLabel(`1번째 줄 ${names[0]}`)).toHaveValue("298.9")
  await expect(page.getByLabel(`2번째 줄 ${names[0]}`)).toHaveValue("304.4999999999")
  await runAndExpectRows(page, expected)
})

test("입력 CSV: 쓰지 않는 칸은 안 가고, 20줄 기준 입력 파일은 파일 순서 그대로 간다", async ({ page }) => {
  const facts = loadFacts()
  const { names } = await boot(page)
  await page.getByTestId("input-mode-csv").click()
  const csvInput = page.getByTestId("csv-file")

  // 같은 값을 CSV 로: 뜻 없는 칸 둘이 섞여 있다.
  const head = ["udi_source_row", ...names, "actual_machine_failure"].join(",")
  const body = TYPED.map((r, i) => [i + 1, ...r, 1].join(",")).join("\r\n")
  await csvInput.setInputFiles({ name: "typed.csv", mimeType: "text/csv", buffer: Buffer.from(`${head}\r\n${body}\r\n`) })
  await expect(page.getByTestId("csv-ignored")).toContainText("udi_source_row")
  await expect(page.getByTestId("csv-ignored")).toContainText("actual_machine_failure")
  const cap = await runAndExpectRows(page, typedRows(names, TYPED_NUM))
  expect(cap.requestText).not.toContain("udi_source_row")
  expect(cap.requestText).not.toContain("actual_machine_failure")
  await backToInput(page)

  // 20줄 기준 입력(명세 이름) 파일
  const rows20 = facts.rows.slice(0, 20)
  const body20 = rows20.map((r, i) => [i + 1, ...names.map((n) => r[n]), 0].join(",")).join("\r\n")
  await csvInput.setInputFiles({ name: "rows20.csv", mimeType: "text/csv", buffer: Buffer.from(`${head}\r\n${body20}\r\n`) })
  await expect(page.getByTestId("csv-info")).toContainText("20줄")
  await expect(page.getByTestId("csv-ignored")).toContainText("udi_source_row")
  const cap2 = await runAndExpectRows(page, rows20)
  expect(cap2.requestText).not.toContain("udi_source_row")
  expect(cap2.requestText).not.toContain("actual_machine_failure")
})
