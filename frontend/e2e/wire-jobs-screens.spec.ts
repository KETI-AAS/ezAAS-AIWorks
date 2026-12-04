import { expect, test, type Page } from "@playwright/test"

// 0130: 추론 · 학습 화면의 남은 연결(입력 표 줄 고르기 · 남은 시간 · 결과 한 장 · 학습 로그).
// 엔진 답은 page.route 로 흉내 낸다(가짜 응답). 추론 화면의 계약(칸 이름 · 출력 이름)은 서버가 엔진에서 읽으므로,
// 이 시험이 도는 화면 서버는 엔진 명세가 준비된 판에 묶여 있어야 한다(DE_BINDINGS 의 predictive-maintenance).
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 이 시험은 엔진 명세를 읽는 화면 서버가 필요하다`)
  return v
}
test.beforeEach(() => {
  need("E2E_BASE_URL")
})

const PAGE = "/models/predictive-maintenance/deploy"
// 결과 한 장(분류 판정)은 문제 종류가 분류인 판에서만 나온다 — 가짜 엔진을 regress 인자로 띄우면 주는 판 24(fake-engine.mjs 머리말).
const CLASS_PAGE = "/models/reg-24/deploy"
const SSE = { "content-type": "text/event-stream", "cache-control": "no-cache" }
const notFound = { status: 404, json: { error: { code: "http.404", message: "Not Found", retryable: false } } }

type Feature = { name: string; allowed_values: unknown[] | null }
type Contract = { features: Feature[]; output_contract: { element: string; outputs: { name: string }[] } }

async function contractOf(page: Page): Promise<{ v: string; c: Contract }> {
  const v = await page.getByTestId("inference-workbench").getAttribute("data-version-id")
  expect(v, "화면이 엔진 판에 묶여 있어야 한다").toMatch(/^\d+$/)
  const res = await page.request.get(`${need("E2E_BASE_URL")}/api/de/model-versions/${v}/input-contract`)
  expect(res.status()).toBe(200)
  return { v: v as string, c: (await res.json()) as Contract }
}

async function mockBase(page: Page) {
  await page.route(/\/api\/de\/model-versions\/\d+$/, (r) =>
    r.fulfill({ json: { ai_model_version_id: 1, prepare: null, serving: { state: "on", desired_state: "on", changed_at: null } } }),
  )
  await page.route(/\/api\/de\/model-versions\/\d+\/inference-results/, (r) => r.fulfill(notFound))
}

// 칸마다 값 하나. 허용 값이 있으면 그 첫 값, 아니면 숫자 1 — 입력은 DE 로 가지 않고 흉내 낸 답이 돌아온다.
async function fillRow(page: Page, c: Contract, row = 1): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const f of c.features) {
    const v = f.allowed_values && f.allowed_values.length > 0 ? String(f.allowed_values[0]) : "1"
    await page.getByLabel(`${row}번째 줄 ${f.name}`).fill(v)
    out[f.name] = v
  }
  return out
}

const dataRows = (page: Page) => page.getByTestId("input-table").locator("tbody tr")

test("입력 표: 줄을 골라 한꺼번에 지우고, 전체 선택 · 줄 수가 바뀌면 고른 것이 풀린다 (가짜 응답)", async ({ page }) => {
  await mockBase(page)
  await page.goto(PAGE)
  const add = page.getByRole("button", { name: "줄 추가" })
  await add.click()
  await add.click()
  await add.click()
  await expect(dataRows(page)).toHaveCount(4)
  const del = page.getByTestId("delete-picked")
  await expect(del).toBeDisabled()

  // 둘째 · 넷째 줄을 골라 지운다.
  await page.getByLabel("2번째 줄 선택").check()
  await page.getByLabel("4번째 줄 선택").check()
  await expect(del).toContainText("(2)")
  await del.click()
  await expect(dataRows(page)).toHaveCount(2)
  await expect(del).toBeDisabled()
  await expect(page.getByLabel("1번째 줄 선택")).not.toBeChecked()

  // 전체 선택 → 전부 지우면 빈 줄 하나가 남는다.
  await page.getByTestId("pick-all").check()
  await expect(page.getByLabel("1번째 줄 선택")).toBeChecked()
  await expect(page.getByLabel("2번째 줄 선택")).toBeChecked()
  await expect(del).toContainText("(2)")
  await del.click()
  await expect(dataRows(page)).toHaveCount(1)
  await expect(page.getByTestId("pick-all")).not.toBeChecked()

  // 고른 뒤 줄을 더하면 번호가 가리키는 줄이 달라지므로 고른 것이 풀린다. 줄마다 지우기는 그대로 있다.
  await page.getByLabel("1번째 줄 선택").check()
  await add.click()
  await expect(page.getByLabel("1번째 줄 선택")).not.toBeChecked()
  await expect(page.getByRole("button", { name: "2번째 줄 삭제" })).toBeEnabled()
  await page.screenshot({ path: "test-results/wire-입력표-줄고르기.png" })
})

test("큰 추론: 남은 시간은 셈한 값이라고 밝히고, 끝나면 결과 한 장에 판정과 입력한 값이 나온다 (가짜 응답)", async ({ page }) => {
  await mockBase(page)
  let done = false
  await page.route(/\/api\/de\/model-versions\/\d+\/predict$/, (r) =>
    r.fulfill({ status: 202, json: { job_id: 77, kind: "inference", status: "queued", done_result_id: null, done_predictions: [] } }),
  )
  await page.route(/\/api\/de\/inference-jobs\/77\/events$/, (r) =>
    r.fulfill({
      headers: SSE,
      body:
        `event: state\nid: 1\ndata: {"from_status":"queued","to_status":"running","reason":"claimed","at":"2026-11-05T05:01:00+00:00"}\n\n` +
        `event: progress\ndata: {"job_id":77,"kind":"inference","status":"running","processed":40,"total":100,"attempt":1}\n\n` +
        `event: end\ndata: {}\n\n`,
    }),
  )
  await page.route(/\/api\/de\/inference-jobs\/77$/, (r) =>
    r.fulfill({
      json: { job_id: 77, kind: "inference", status: done ? "succeeded" : "running", processed: done ? 100 : 40, total: 100, attempt: 1, provenance: done ? "real" : null },
    }),
  )
  await page.route(/\/api\/de\/inference-jobs\/77\/result$/, (r) => r.fulfill({ json: { result_id: 501, provenance: "real" } }))

  await page.goto(CLASS_PAGE)
  const { c } = await contractOf(page)
  const sent = await fillRow(page, c)
  const outputs = c.output_contract.outputs
  const prediction = c.output_contract.element === "object" ? Object.fromEntries(outputs.map((o, i) => [o.name, i === 0 ? "정상" : 0.25])) : 0
  await page.route(/\/api\/de\/inference-results\/501$/, (r) =>
    r.fulfill({
      json: {
        result_id: 501, ai_model_version_id: 1, inference_job_id: 77, continued_by_job: null, input_row_count: 1, prediction_count: 1,
        predictions: [prediction], storage_object_id: null, execution_ms: 12, created_at: "2026-11-05T05:01:00+00:00", provenance: "real",
      },
    }),
  )

  await page.getByRole("button", { name: "입력값으로 추론하기" }).click()
  await expect(page.getByTestId("job-numbers")).toContainText("40 / 100 줄")
  // 경과가 1초를 넘고 처리한 줄이 있으면 남은 시간 한 줄이 생기고, 센 값이라는 말이 같은 줄에 붙는다.
  const left = page.getByTestId("job-remaining")
  await expect(left).toContainText("남은 시간 약", { timeout: 15_000 })
  await expect(page.getByTestId("job-remaining-note")).toContainText("셈한 값")
  await expect(page.getByTestId("job-remaining-note")).toContainText("AI 엔진이 준 값이 아닙니다")
  await page.screenshot({ path: "test-results/wire-남은시간.png" })

  done = true
  const result = page.getByTestId("prediction-result")
  await expect(result).toBeVisible({ timeout: 20_000 })
  const sheet = page.getByTestId("class-single")
  await expect(sheet).toBeVisible()
  await expect(sheet.getByTestId("result-sheet-verdict")).toContainText("최종 판정")
  await expect(sheet.getByTestId("result-sheet-verdict")).toContainText(outputs[0].name)
  if (c.output_contract.element === "object") await expect(sheet.getByTestId("result-sheet-verdict")).toContainText("정상")
  // 입력한 값은 사용자가 쓴 값 그대로다.
  const inputs = sheet.getByTestId("result-sheet-inputs")
  for (const [name, value] of Object.entries(sent)) {
    await expect(inputs).toContainText(name)
    await expect(inputs).toContainText(value)
  }
  // 9월 화면의 지어낸 칸이 없다.
  for (const fake of ["이상 점수", "예상 잔여 수명", "42 ms"]) await expect(sheet).not.toContainText(fake)
  // 끝난 뒤에는 남은 시간이 없다.
  await expect(left).toHaveCount(0)
  await page.screenshot({ path: "test-results/wire-결과한장.png" })
})

test("학습 잡 화면: 학습 로그에 상태 바뀜 줄이 시각 순으로 나오고 학습 출력이 아니라고 밝힌다 (가짜 응답)", async ({ page }) => {
  await page.route(/\/api\/de\/train-runs\/5\/events$/, (r) => r.fulfill({ headers: SSE, body: `event: end\ndata: {}\n\n` }))
  await page.route(/\/api\/de\/train-runs\/5$/, (r) =>
    r.fulfill({ json: { job_id: 5, kind: "train", status: "failed", processed: 2, total: 10, error: { code: "train.oom", message: "메모리 부족" } } }),
  )
  await page.route(/\/api\/de\/train-runs\/5\/report$/, (r) =>
    r.fulfill({
      json: {
        run: { status: "failed" }, recipe: {}, result: null, model_file: null, container: null, log: null,
        events: [
          { train_run_event_id: 3, from_status: "starting", to_status: "running", reason: "claimed", detail: { attempt: 1, worker_id: "train-w1" }, created_at: "2026-11-23T01:00:10Z", train_run_id: 5 },
          { train_run_event_id: 2, from_status: "queued", to_status: "starting", reason: null, detail: null, created_at: "2026-11-23T01:00:05Z", train_run_id: 5 },
          { train_run_event_id: 4, from_status: "running", to_status: "failed", reason: "failed", detail: "메모리 부족", created_at: "2026-11-23T01:02:00Z", train_run_id: 5 },
        ],
      },
    }),
  )
  await page.goto("/training/runs/5")
  const log = page.getByTestId("train-log")
  await expect(log).toBeVisible()
  await expect(page.getByTestId("train-log-note")).toContainText("학습 프로그램의 출력은 아닙니다")
  await expect(page.getByTestId("train-log-note")).toContainText("아닙니다")
  const lines = log.getByTestId("train-log-lines").locator("li")
  await expect(lines).toHaveCount(3)
  await expect(lines.nth(0)).toContainText("대기 중 → 시작하는 중")
  await expect(lines.nth(1)).toContainText("시작하는 중 → 실행 중 · 실행기가 맡음 · 1번째 시도")
  await expect(lines.nth(2)).toContainText("실행 중 → 실패 · 메모리 부족")
  // 엔진 기록 표(이벤트 묶음)는 그대로 있다.
  await expect(page.getByTestId("report-events")).toBeVisible()
  await page.screenshot({ path: "test-results/wire-학습로그.png" })
})
