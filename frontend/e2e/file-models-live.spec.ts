import { readFileSync } from "node:fs"
import path from "node:path"

import { expect, test, type Page, type Response } from "@playwright/test"

// 파일 모델(SqueezeNet · Silero)과 파일 저장소(input-files)가 있는 스택에서만 도는 실제 시험.
// 엔진 시험 스택(표 모델만 있음)에서는 돌지 않는다 — 필요한 환경 변수가 없으면 건너뛰지 않고 실패한다.
//   E2E_BASE_URL  파일 모델 · 저장소가 연결된 개발 서버
//   E2E_IMAGE_MODEL_PATH  이미지 모델의 화면 주소(예: /models/reg-41)
//   E2E_VOICE_MODEL_PATH  음성 모델의 화면 주소(예: /models/reg-42)
// 이 시험들의 내용은 inference.spec.ts · result-fidelity.spec.ts 에서 옮겼을 뿐 바꾸지 않았다.
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 이 시험은 파일 모델 · input-files 가 있는 스택에서만 돈다`)
  return v
}
test.beforeEach(() => {
  test.setTimeout(240_000)
  need("E2E_BASE_URL")
})

const SAMPLES = path.join(process.cwd(), "dev-data", "samples")
const RANK_NOTE = "확률은 소수 한 자리로 줄여 보입니다. 원값은 「받은 그대로 보기」 에 있습니다."
const TIME_NOTE = "시간은 소수 한 자리로 줄여 보입니다. 원값은 「받은 그대로 보기」 에 있습니다."

// ---- inference.spec.ts 에서 옮김 ----
test("실제 DE · 실제 저장소: 이미지를 올리면 SqueezeNet 의 순위 라벨이 나오고 머리글이 켜짐으로 바뀐다", async ({ page }) => {
  test.setTimeout(300_000)
  await page.goto(`${need("E2E_IMAGE_MODEL_PATH")}/deploy`)
  await page.getByLabel("파일 image").setInputFiles("dev-data/samples/squeezenet-image-classification.png")
  await page.getByRole("button", { name: "입력값으로 추론하기" }).click()
  await expect(page.getByTestId("prediction-result")).toBeVisible({ timeout: 180_000 })
  await expect(page.getByTestId("result-ranked-labels").locator("li")).toHaveCount(5)
  await expect(page.getByTestId("de-error")).toHaveCount(0)
  await expect(page.getByText("예시 자료(실제 아님)")).toHaveCount(0)
  await expect(page.getByTestId("serving-status")).toHaveAttribute("data-state", "on", { timeout: 30_000 })
})

test("실제 DE · 실제 저장소: WAV 를 올리면 Silero 의 말소리 구간이 나온다", async ({ page }) => {
  test.setTimeout(300_000)
  await page.goto(`${need("E2E_VOICE_MODEL_PATH")}/deploy`)
  await page.getByLabel("파일 audio").setInputFiles("dev-data/samples/silero-voice-activity.wav")
  await page.getByRole("button", { name: "입력값으로 추론하기" }).click()
  await expect(page.getByTestId("prediction-result")).toBeVisible({ timeout: 180_000 })
  await expect(page.getByTestId("segment-row").first()).toBeVisible()
  await expect(page.getByTestId("prediction-result")).toContainText("speech_seconds")
  await expect(page.getByTestId("de-error")).toHaveCount(0)
  await expect(page.getByText("예시 자료(실제 아님)")).toHaveCount(0)
})

// ---- result-fidelity.spec.ts 에서 옮김 (엔진 주소 · 사용자 번호는 환경 변수) ----
type Row = Record<string, unknown>
const isPredict = (r: { method(): string; url(): string }) =>
  r.method() === "POST" && /^\/api\/de\/model-versions\/\d+\/predict(-file)?$/.test(new URL(r.url()).pathname)
const isResultGet = (r: Response) =>
  r.request().method() === "GET" && /^\/api\/de\/inference-results\/\d+$/.test(new URL(r.url()).pathname) && r.status() === 200

type Captured = {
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
  if (res.status() === 200) {
    const screenText = await res.text()
    const screenBody = JSON.parse(screenText)
    return { status: 200, resultId: screenBody.result_id, screenBody, screenText }
  }
  const got = await resultGet
  const screenText = await got.text()
  const screenBody = JSON.parse(screenText)
  return { status: 202, resultId: screenBody.result_id, screenBody, screenText }
}

const provOf = (v: unknown) => (v === "real" || v === "simulated" ? v : "unknown")

async function expectProvenanceShown(page: Page, apiValue: unknown) {
  const want = provOf(apiValue)
  await expect(page.getByTestId("provenance-badge")).toHaveAttribute("data-provenance", want)
  await expect(page.getByTestId("provenance-note")).toHaveCount(want === "real" ? 0 : 1)
}

async function deDirect(page: Page, cap: Captured) {
  const de = need("E2E_DE_URL").replace(/\/+$/, "")
  const res = await page.request.get(`${de}/inference-results/${cap.resultId}`, { headers: { "x-actor-user-id": need("E2E_ACTOR") } })
  expect(res.status()).toBe(200)
  const text = await res.text()
  const direct = JSON.parse(text)
  expect(direct.result_id).toBe(cap.resultId)
  expect(cap.screenBody.predictions).toEqual(direct.predictions)
  expect(direct.provenance ?? null).toBe(cap.screenBody.provenance ?? null)
  await expectProvenanceShown(page, cap.screenBody.provenance)
  if (cap.status === 202) expect(cap.screenText).toBe(text)
  return direct as { result_id: number; predictions: Row[] }
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`
const runButton = (page: Page) => page.getByRole("button", { name: "입력값으로 추론하기" })

test("이미지: 다섯 이름 · 순서 · 확률 글자와 원값 · width · height 가 API 와 같다", async ({ page }) => {
  await page.goto(`${need("E2E_IMAGE_MODEL_PATH")}/deploy`)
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

  // 「받은 그대로 보기」 에도 원값이 있다.
  await page.getByTestId("result-step").getByText("받은 그대로 보기", { exact: true }).click()
  const json = JSON.parse((await page.getByTestId("raw-json").locator("pre").last().textContent()) ?? "")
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
  await page.goto(`${need("E2E_VOICE_MODEL_PATH")}/deploy`)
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

  await page.getByTestId("result-step").getByText("받은 그대로 보기", { exact: true }).click()
  const json = JSON.parse((await page.getByTestId("raw-json").locator("pre").last().textContent()) ?? "")
  expect(json.predictions).toEqual(de.predictions)
})
