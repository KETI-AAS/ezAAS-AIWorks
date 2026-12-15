// registry 0269 — v1 화면(feat/v1front-pcb) 학습 한 바퀴: 1단계 모델 고름 → 2~5단계(데이터셋 엔진 주소 빔 → 화면 흉내) → 6단계 학습 시작
// → 7단계 학습 끝 → 「등록」(R11) → 새 판 준비(실패면 「다시 준비」 R6) → 새 판 기준 입력(R10) → 추론 화면에서 작은 표 추론.
//
// 출발 판(V1_TRAIN_FROM)은 데이터셋이 이어진 판이다(0267 등록 대본이 만든 PCB 판). 회사 자료는 이 대본이 읽지 않는다 —
// 2단계에 고르는 파일은 대본이 V1_OUT 에 만드는 두 줄짜리 가짜 CSV 다(화면이 어디에도 보내지 않는다).
// 원문(엔진 · 서비스 응답 · 화면 글)은 V1_OUT(리포 밖)에만 쓴다. 칸 이름 · 값을 요약에 쓰지 않는다 — 번호 · 상태 · 수 · 해시만.
//
// 깨우기: 학습으로 생긴 판은 꺼진 채로 추론 화면에 간다. 화면의 첫 추론은 엔진 깨우기 503 을 콘솔 오류로 찍는다(0268 문제 · 0271 몫).
//         V1_PREWAKE=1(a8 기본값 12-08)이면 대본이 엔진 API 로 먼저 깨우고 서빙이 뜰 때까지 기다린 뒤 화면 추론을 한다.
// 환경: V1_BASE · V1_REG · V1_DEPLOY_ENGINE · V1_ACTOR · V1_TRAIN_FROM · V1_OUT · V1_PREWAKE
import { expect, test, type ConsoleMessage, type Page, type Response } from "@playwright/test"
import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { directHeaders } from "./relay"

const need = (name: string) => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다`)
  return v
}
const REG = need("V1_REG")
const DEPLOY_ENGINE = need("V1_DEPLOY_ENGINE")
const ACTOR = need("V1_ACTOR")
const FROM = Number(need("V1_TRAIN_FROM"))
const OUT = need("V1_OUT")
const PREWAKE = process.env.V1_PREWAKE === "1"
fs.mkdirSync(OUT, { recursive: true })
const RUN = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)

// 콘솔 오류 중 알려진 예외 — 이 둘뿐이다(a8 기본값 · 관제 받아들임 12-08 · 0270 이 저장소 읽기 길을 두어 R13 예외를 뺌). 그 밖은 하나라도 실패.
const KNOWN_404 = [
  { name: "vercel-insights", match: (u: string) => u.includes("/_vercel/insights") },
  { name: "favicon", match: (u: string) => new URL(u).pathname === "/favicon.ico" },
]

type Seen = { kept: string[]; filtered: Record<string, number>; failed: string[] }
function watch(page: Page): Seen {
  const seen: Seen = { kept: [], filtered: {}, failed: [] }
  page.on("console", (msg: ConsoleMessage) => {
    if (msg.type() !== "error") return
    const url = msg.location()?.url ?? ""
    const known = /404/.test(msg.text()) && url ? KNOWN_404.find((k) => k.match(url)) : undefined
    if (known) seen.filtered[known.name] = (seen.filtered[known.name] ?? 0) + 1
    else seen.kept.push(`${msg.text().slice(0, 300)} @ ${url}`)
  })
  page.on("pageerror", (err) => seen.kept.push(`pageerror: ${err.message.slice(0, 300)}`))
  page.on("response", (r: Response) => {
    if (r.status() >= 400 && !KNOWN_404.some((k) => k.match(r.url()))) seen.failed.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`)
  })
  return seen
}

async function call(base: string, p: string, method = "GET") {
  const r = await fetch(`${base}${p}`, { method, headers: directHeaders(`${base}${p}`, ACTOR) })
  const text = await r.text()
  let body: unknown = text
  try {
    body = JSON.parse(text)
  } catch {
    /* JSON 아님 */
  }
  return { status: r.status, body: body as Record<string, any> }
}

/** 원문은 리포 밖 V1_OUT 에만. */
function saveRaw(name: string, data: unknown) {
  fs.writeFileSync(path.join(OUT, `${RUN}-train-${name}`), typeof data === "string" ? data : JSON.stringify(data, null, 2))
}
const digest = (v: unknown) => (v == null ? null : createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 16))

async function until<T>(what: string, ms: number, step: () => Promise<T | null>): Promise<T> {
  const end = Date.now() + ms
  for (;;) {
    const v = await step()
    if (v !== null) return v
    if (Date.now() > end) throw new Error(`${what} 를 ${ms / 1000}초 안에 못 봄`)
    await new Promise((r) => setTimeout(r, 3000))
  }
}

const summary: Record<string, unknown> = { run: RUN, from: FROM, prewake: PREWAKE }
const t0 = Date.now()
const mark = (k: string) => (summary[`t_${k}`] = Math.round((Date.now() - t0) / 1000))

test("v1 학습 1 → 6 → 7 → 등록 → 새 판 준비 → 기준 입력 → 추론(콘솔 0 · 엔진 GET = 화면)", async ({ page }) => {
  test.setTimeout(30 * 60_000)
  const seen = watch(page)

  // 출발 판: 등록 행 · 엔진 판정 · 이어진 데이터셋
  const fromReg = await call(REG, `/model-registrations/${FROM}`)
  expect(fromReg.status, "출발 판 등록 행").toBe(200)
  const fromDs = await call(DEPLOY_ENGINE, `/ai-ready-datasets?ai_model_version_id=${FROM}&limit=5`)
  const dsItems = (fromDs.body.items ?? []) as { ai_ready_dataset_id: number; record_count: number }[]
  expect(dsItems.length, "출발 판에 이어진 학습 데이터셋").toBeGreaterThan(0)
  const dsId = dsItems[0].ai_ready_dataset_id
  summary.from_dataset = { id: dsId, rows: dsItems[0].record_count }
  const modelName = String(fromReg.body.name)

  // 1단계 — 모델 카드 고르기
  await page.goto("/training/start", { waitUntil: "networkidle" })
  await page.locator("[aria-pressed]").filter({ hasText: modelName }).first().click()
  await page.getByRole("button", { name: "선택한 모델로 진행하기" }).click()

  // 2단계 — 가짜 CSV(화면이 보내지 않음). 3 · 4 · 5단계는 화면 흉내
  const dummy = path.join(OUT, `${RUN}-train-가짜-2단계.csv`)
  fs.writeFileSync(dummy, "a,b\n1,2\n")
  await page.locator('input[type="file"]').first().setInputFiles(dummy)
  await page.getByRole("button", { name: "다음: 열 맞추기" }).click()
  await page.getByRole("button", { name: "다음: 데이터 검증" }).click()
  await page.getByRole("button", { name: "다음: 자동 전처리 실행" }).click()
  const next5 = page.getByRole("button", { name: "다음: 학습 설정" })
  await expect(next5).toBeEnabled({ timeout: 60_000 })
  await next5.click()
  mark("step6")

  // 6단계 — 데이터셋은 화면이 미리 고르지 못한다(5단계 결과 없음) → 출발 판에 이어진 것을 고른다. 문턱은 끈다(판정 not_set).
  const dsSelect = page.getByTestId("train-dataset")
  await expect(dsSelect).toBeVisible({ timeout: 30_000 })
  // shadcn Select(ui/select) — 칸을 열고 값으로 항목을 누른다(항목 testid 는 `<칸>-option-<값>`)
  await dsSelect.click()
  await page.getByTestId(`train-dataset-option-${dsId}`).click()
  await expect(dsSelect).not.toHaveText("고른다")
  const vOn = page.getByTestId("train-validation-on")
  if (await vOn.isChecked()) await vOn.uncheck()
  // 7단계 프로그램 출력(0275): 누른 뒤 3초 안에 첫 줄 또는 「학습 준비 중」(「읽는 중」 은 치지 않는다)
  const startButton = page.getByRole("button", { name: "학습 시작" })
  await expect(startButton).toBeEnabled({ timeout: 30_000 })
  const output = page.getByTestId("train-output")
  const lines = output.getByTestId("train-output-line")
  const preparing = output.getByTestId("train-output-empty").filter({ hasText: "학습 준비 중" })
  const clickedAt = Date.now()
  await startButton.click()
  await expect(lines.first().or(preparing)).toBeVisible({ timeout: 3_000 })
  summary.output_first_ms = Date.now() - clickedAt
  const jobText = await page.getByTestId("train-job-id").textContent({ timeout: 60_000 })
  const jobId = Number(jobText)
  expect(jobId).toBeGreaterThan(0)
  summary.train_run_id = jobId
  mark("train_started")

  // 도는 동안 줄 > 0 이고 늘어난다(수만 적는다)
  await expect.poll(() => lines.count(), { timeout: 5 * 60_000, intervals: [500] }).toBeGreaterThan(0)
  const firstLines = await lines.count()
  await expect.poll(() => lines.count(), { timeout: 10 * 60_000, intervals: [1000] }).toBeGreaterThan(firstLines)
  const grownLines = await lines.count()
  const atGrowth = await call(DEPLOY_ENGINE, `/train-runs/${jobId}`)
  summary.output_lines = { first: firstLines, grown: grownLines, status_at_growth: atGrowth.body.status }
  expect(["succeeded", "failed", "canceled"], "줄이 늘 때 학습은 아직 끝나지 않았다").not.toContain(String(atGrowth.body.status))
  await expect(output, "도는 동안 출력 칸은 펼쳐져 있다").toHaveAttribute("open", "")
  mark("output_grown")

  // 7단계 — 엔진이 끝날 때까지(화면 낱말 「완료」 = 엔진 succeeded)
  const run = await until("학습 끝", 20 * 60_000, async () => {
    const r = await call(DEPLOY_ENGINE, `/train-runs/${jobId}`)
    return ["succeeded", "failed", "canceled"].includes(String(r.body.status)) ? r : null
  })
  saveRaw("train-run.json", run.body)
  summary.train_run = { status: run.body.status, provenance: run.body.provenance ?? null }
  expect(run.body.status, "엔진 학습 상태").toBe("succeeded")
  await expect(page.getByTestId("train-state")).toHaveText("완료", { timeout: 60_000 })
  mark("train_done")
  const report = await call(DEPLOY_ENGINE, `/train-runs/${jobId}/report`)
  saveRaw("report.json", report.body)
  summary.report = { status: report.status, verdict: report.body?.result?.validation_verdict ?? null }

  // 끝나면 결과 지표(대표 지표 값)가 보이고, 출력 줄은 접힌 채 남는다
  const metric = page.getByTestId("report-row-312")
  await expect(metric).toBeVisible({ timeout: 60_000 })
  await expect(metric).not.toHaveAttribute("data-missing", "true")
  await expect(output).not.toHaveAttribute("open", "")
  const endLines = await lines.count()
  expect(endLines, "끝난 뒤에도 줄이 남는다").toBeGreaterThanOrEqual(grownLines)
  summary.output_lines_end = endLines

  // 「등록」(R11) → 새 판
  const regBtn = page.getByTestId("train-register")
  await expect(regBtn).toBeEnabled({ timeout: 60_000 })
  await regBtn.click()
  const registered = page.getByTestId("train-registered")
  await expect(registered).toBeVisible({ timeout: 5 * 60_000 })
  const regText = (await registered.textContent()) ?? ""
  const newVersion = Number(/모델 버전 (\d+)/.exec(regText)?.[1])
  expect(newVersion).toBeGreaterThan(0)
  summary.new_version = newVersion
  summary.prepare_started_text = regText.includes("추론 준비를 시작했습니다")
  mark("registered")

  // 준비 시작이 안 받아졌으면 「다시 준비」(R6 · retryPrepare)
  if (await page.getByTestId("train-register-prepare-error").isVisible()) {
    summary.retry_prepare = true
    await page.getByTestId("train-register-retry").click()
    await expect(page.getByTestId("train-register-prepare-error")).toBeHidden({ timeout: 60_000 })
  } else summary.retry_prepare = false

  // 엔진 GET: 새 판 준비 끝 · 판정
  const mv = await until("새 판 준비 끝", 10 * 60_000, async () => {
    const r = await call(DEPLOY_ENGINE, `/model-versions/${newVersion}`)
    const prep = r.body?.prepare?.status
    return prep && !["queued", "starting", "running"].includes(String(prep)) ? r : null
  })
  saveRaw("model-version-after-prepare.json", mv.body)
  const readiness = mv.body?.readiness?.state ?? null
  summary.new_version_engine = { prepare: mv.body?.prepare?.status ?? null, serving: mv.body?.serving?.state ?? null, readiness }
  const runAfter = await call(DEPLOY_ENGINE, `/train-runs/${jobId}/report`)
  summary.report_link = runAfter.body?.result?.produced_model_version_id ?? null
  expect(summary.report_link, "엔진 보고의 만든 판 = 화면이 말한 판").toBe(newVersion)
  mark("prepared")

  // 새 판 등록 행 · 기준 입력(R10)
  const newReg = await call(REG, `/model-registrations/${newVersion}`)
  summary.new_registration = { status: newReg.status, later_version: newReg.body?.later_version ?? null, registered_version_id: newReg.body?.registered_version_id ?? null }
  const ref = await call(REG, `/model-registrations/${newVersion}/reference-input`)
  saveRaw("reference-input.json", ref.body)
  summary.reference_input = { status: ref.status, state: ref.body?.state ?? null, rows: Array.isArray(ref.body?.rows) ? ref.body.rows.length : null, read_from_version_id: ref.body?.read_from_version_id ?? null }
  expect(ref.status, "새 판 기준 입력 GET").toBe(200)
  expect(ref.body.state).toBe("ready")

  // 상세 화면 「추론 가능」 = 엔진 ready
  await page.goto(`/models/reg-${newVersion}`, { waitUntil: "networkidle" })
  const detail = (await page.locator("main").textContent()) ?? ""
  summary.detail = { ready_word: detail.includes("추론 가능"), not_ready_word: detail.includes("추론 준비 안 됨") }
  expect(readiness, "엔진 판정").toBe("ready")
  expect(summary.detail).toEqual({ ready_word: true, not_ready_word: false })

  // 깨우기(a8 기본값: 대본이 API 로 · 0271 몫)
  if (PREWAKE) {
    const w = await call(DEPLOY_ENGINE, `/model-versions/${newVersion}/wake`, "POST")
    summary.prewake = { status: w.status }
    await until("서빙 뜸", 5 * 60_000, async () => {
      const r = await call(DEPLOY_ENGINE, `/model-versions/${newVersion}`)
      return r.body?.serving?.state === "on" ? r : null
    })
    mark("awake")
  }

  // 추론 화면 — 기준 입력(테스트 데이터 불러오기) → 추론해 보기. 화면이 받은 예측 = 엔진 결과 GET
  const predicts: { status: number; body: any }[] = []
  page.on("response", async (r) => {
    if (r.request().method() === "POST" && /\/api\/de\/model-versions\/\d+\/predict(\?|$)/.test(r.url())) {
      let body = null
      try {
        body = await r.json()
      } catch {
        /* 몸 없음 */
      }
      predicts.push({ status: r.status(), body })
    }
  })
  await page.goto(`/models/reg-${newVersion}/deploy`, { waitUntil: "networkidle" })
  await page.getByTestId("inference-workbench").waitFor({ timeout: 30_000 })
  await page.getByTestId("load-sample").click({ timeout: 30_000 })
  await page.getByRole("button", { name: "추론해 보기" }).click()
  await page.getByTestId("prediction-result").or(page.getByTestId("result-table")).first().waitFor({ timeout: 180_000 })
  await page.waitForTimeout(1500)
  const last = predicts.filter((p) => p.status === 200).pop()
  summary.predict_calls = predicts.map((p) => p.status)
  expect(last, "predict 200").toBeTruthy()
  const resultId = last!.body?.result_id
  const eng = await call(DEPLOY_ENGINE, `/inference-results/${resultId}`)
  saveRaw("inference-result.json", eng.body)
  summary.inference = {
    result_id: resultId,
    provenance: last!.body?.provenance ?? null,
    relay_predictions: digest(last!.body?.predictions),
    engine_predictions: digest(eng.body?.predictions),
    engine_input_rows: eng.body?.input_row_count ?? null,
  }
  expect(digest(last!.body?.predictions)).toBe(digest(eng.body?.predictions))
  mark("inferred")

  summary.console = { kept: seen.kept.length, filtered: seen.filtered }
  summary.failed_responses = seen.failed
  saveRaw("summary.json", summary)
  saveRaw("console.json", seen)
  console.log(JSON.stringify(summary, null, 2))
  expect(seen.kept, "콘솔 오류(예외 둘 밖)").toEqual([])
})
