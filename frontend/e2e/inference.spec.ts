import { readFileSync } from "node:fs"

import { expect, test, type APIRequestContext, type Page } from "@playwright/test"

// 시험 스택(엔진) · 그 엔진을 가리키는 개발 서버가 떠 있어야 한다. 사람 PoC 스택(8000 · 3000)에 대고 돌리지 않는다.
// 필요한 환경 변수가 없으면 건너뛰지 않고 실패한다.
//   E2E_BASE_URL  개발 서버(DE_BINDINGS 로 predictive-maintenance 를 시험 스택의 판에 묶은 것)
//   E2E_DE_URL    같은 엔진 API
//   E2E_ACTOR     엔진에 넘길 사용자 번호
//   E2E_FACTS     엔진 밖에서 같은 모델로 직접 예측한 기준값 JSON({rows, predictions})
// 판 번호는 화면의 data-version-id 에서, 칸 이름 · 출력 이름은 엔진 명세(input-contract)에서 읽는다.
// 제목에 (가짜 응답) 이 붙은 시험은 엔진을 쓰지 않고 page.route 로 /api/de 의 답만 흉내 낸다(계약은 서버가 엔진에서 읽는다).
// 파일 모델(그림 · 소리)이 필요한 실제 시험은 file-models-live.spec.ts 에 있다.
const need = (name: string): string => {
  const v = process.env[name]?.trim()
  if (!v) throw new Error(`${name} 가 없다 — 이 시험은 시험 스택에서만 돈다`)
  return v
}

const PAGE = "/models/predictive-maintenance/deploy"
const BASE = process.env.E2E_BASE_URL?.trim() ?? ""

test.beforeEach(() => {
  need("E2E_BASE_URL")
})

type Facts = { rows: Record<string, number>[]; predictions: number[] }
const loadFacts = (): Facts => JSON.parse(readFileSync(need("E2E_FACTS"), "utf-8")) as Facts

type Feature = { name: string; dtype: string; unit: string | null; train_min: number | null; train_max: number | null; allowed_values: unknown[] | null }
type Contract = { features: Feature[]; output_contract: { element: string; outputs: { name: string; dtype: string }[] } }

async function versionOf(page: Page): Promise<string> {
  const v = await page.getByTestId("inference-workbench").getAttribute("data-version-id")
  expect(v, "화면이 엔진 판에 묶여 있어야 한다").toMatch(/^\d+$/)
  return v as string
}

// 화면이 쓰는 것과 같은 엔진 명세를 중계로 읽는다.
async function contractOf(page: Page): Promise<{ v: string; c: Contract }> {
  const v = await versionOf(page)
  const res = await page.request.get(`${BASE}/api/de/model-versions/${v}/input-contract`)
  expect(res.status()).toBe(200)
  return { v, c: (await res.json()) as Contract }
}

// 결과 표(한 줄 분류면 판정 카드)에 명세의 출력 칸만 있고 확률 % 칸은 없다(엔진 명세가 확률 출력을 주지 않을 때).
// scope: 결과 표가 둘 보일 때(결과 카드와 지난 결과 안) 어느 쪽인지 좁힌다. 기본은 화면 전체.
async function expectOutputOnly(page: Page, scope: Pick<Page, "getByTestId" | "getByRole"> = page) {
  const { c } = await contractOf(page)
  // 결과가 그려진 뒤에 어느 꼴인지 가른다. 한 줄 결과는 표 대신 카드 하나다 — 분류는 「최종 판정」 카드,
  // 회귀는 큰 숫자 하나 + 출력 칸 이름 카드(문제 종류는 엔진 명세가 정한다).
  const single = scope.getByTestId("class-single")
  const regression = scope.getByTestId("regression-single")
  await expect(scope.getByTestId("result-table").or(single).or(regression)).toBeVisible()
  if (await single.isVisible()) {
    const names = await single.getByTestId("result-sheet-verdict").locator("dt").allTextContents()
    for (const o of c.output_contract.outputs) expect(names.some((n) => n.trim().startsWith(o.name)), `${o.name} 판정 칸`).toBe(true)
    await expect(single.getByTestId("class-probabilities")).toHaveCount(0)
    await expect(single).not.toContainText("%")
    return
  }
  if (await regression.isVisible()) {
    // 주 출력은 「출력 칸 <이름>」 줄에, 나머지 출력은 그 아래 이름 · 값 줄에 보인다.
    for (const o of c.output_contract.outputs) await expect(regression, `${o.name} 출력 칸`).toContainText(o.name)
    await expect(regression.getByTestId("regression-value")).not.toHaveText("")
    await expect(regression).not.toContainText("%")
    return
  }
  const heads = await scope.getByTestId("result-table").locator("thead th").allTextContents()
  for (const o of c.output_contract.outputs) expect(heads.some((h) => h.trim().startsWith(o.name)), `${o.name} 칸`).toBe(true)
  await expect(scope.getByRole("columnheader", { name: /probability|확률/ })).toHaveCount(0)
  await expect(scope.getByTestId("result-table")).not.toContainText("%")
}

async function stateOf(request: APIRequestContext, v: string): Promise<string> {
  const res = await request.get(`/api/de/model-versions/${v}`)
  return (await res.json()).serving.state
}

async function ensureOff(request: APIRequestContext, v: string) {
  if ((await stateOf(request, v)) === "off") return
  await request.post(`/api/de/model-versions/${v}/sleep`)
  await expect.poll(() => stateOf(request, v), { timeout: 120_000 }).toBe("off")
}

// 실제 엔진 시험이 켠 모델을 마지막에 끈다.
test.afterAll(async ({ playwright }) => {
  const ctx = await playwright.request.newContext({ baseURL: BASE })
  try {
    const live = await ctx.get("/api/de/healthz")
    if (live.status() !== 200) return
    // 번호는 화면에서 읽어야 하지만 afterAll 에는 화면이 없어 첫 쪽 HTML 에서 읽는다.
    const html = await (await ctx.get(PAGE)).text()
    const v = /data-version-id="(\d+)"/.exec(html)?.[1]
    if (v) await ensureOff(ctx, v)
  } catch {
    // 끄지 못하면 엔진이 유휴 시간 뒤 스스로 재운다.
  } finally {
    await ctx.dispose()
  }
})

test("엔진 명세대로 칸이 그려진다: 칸 이름 · (엔진이 주는 것만) 단위 · 범위 · 허용 값", async ({ page }) => {
  await page.goto(PAGE)
  await expect(page.getByTestId("contract-blocked")).toHaveCount(0)
  const { c } = await contractOf(page)
  expect(c.features.length).toBeGreaterThan(0)
  for (const f of c.features) await expect(page.getByLabel(`1번째 줄 ${f.name}`)).toBeVisible()
  const table = page.getByTestId("input-table")
  // 엔진이 주는 단위 · 학습 범위 · 허용 값은 보이고, null 로 주면 화면에 그 안내가 없다.
  for (const f of c.features) {
    if (f.unit) await expect(table.getByText(`단위 ${f.unit}`).first()).toBeVisible()
    if (f.train_min != null && f.train_max != null) await expect(table.getByText(`학습 범위 ${f.train_min}~${f.train_max}`).first()).toBeVisible()
  }
  if (c.features.every((f) => f.unit == null)) await expect(table).not.toContainText("단위")
  if (c.features.every((f) => f.train_min == null && f.train_max == null)) await expect(table).not.toContainText("학습 범위")
  if (c.features.every((f) => f.allowed_values == null)) await expect(page.getByRole("combobox")).toHaveCount(0)
  else {
    const f = c.features.find((x) => x.allowed_values)!
    await page.getByLabel(`1번째 줄 ${f.name}`).click()
    for (const o of f.allowed_values!) await expect(page.getByRole("option", { name: String(o), exact: true })).toBeVisible()
  }
})

test("막힌 계약과 파일 칸: 빠진 항목을 말하고, 이미지 칸은 실행이 막힌다", async ({ page }) => {
  await page.goto("/models/ocr-text-recognition/deploy")
  const blocked = page.getByTestId("contract-blocked")
  await expect(blocked).toContainText("이 모델은 아직 추론할 수 없습니다")
  await expect(blocked).toContainText("InferenceInterface/Inputs[0]/dtype")
  await expect(page.getByRole("button", { name: "입력값으로 추론하기" })).toHaveCount(0)

  await page.goto("/models/yolov8-car-inspection/deploy")
  await expect(page.getByTestId("file-field")).toHaveAttribute("data-dtype", "image")
  await expect(page.getByTestId("unsupported-field")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "입력값으로 추론하기" })).toBeDisabled()
})

// 입력 칸을 명세 이름으로 채운다. 값은 기준 입력 첫 줄. first 를 주면 첫 칸만 그 값으로 채운다.
async function fillValid(page: Page, first?: string) {
  const { c } = await contractOf(page)
  const row = loadFacts().rows[0]
  for (const [i, f] of c.features.entries()) {
    const v = i === 0 && first !== undefined ? first : String(row[f.name] ?? 1)
    await page.getByLabel(`1번째 줄 ${f.name}`).fill(v)
  }
}

const SSE = { "content-type": "text/event-stream", "cache-control": "no-cache" }
const notFound = { status: 404, json: { error: { code: "http.404", message: "Not Found", retryable: false } } }
// 엔진 답은 줄마다 낱값이다(output_contract.element 가 number). 화면이 하나뿐인 출력 칸에 짝지어 보인다.
const RESULT = (id: number, v: number) => ({
  result_id: id,
  ai_model_version_id: 1,
  inference_job_id: null,
  continued_by_job: null,
  input_row_count: 1,
  prediction_count: 1,
  predictions: [v],
  storage_object_id: null,
  execution_ms: 12,
  created_at: "2026-11-05T05:01:00+00:00",
  provenance: "real",
})
// 가짜 답 한 줄을 명세 꼴에 맞춘다. element 가 object 면 {첫 출력 이름: 값}(진짜 엔진 회귀 판처럼 기준 답이 객체인 판),
// 아니면 낱값(판 2 · 24 의 number).
const answerFor =
  (c: Contract) =>
  (v: number): unknown =>
    c.output_contract.element === "object" ? { [c.output_contract.outputs[0].name]: v } : v

// 화면만 보는 시험이라 모델은 켜져 있다고 답한다. 계약은 서버가 엔진(시험 스택)에서 읽으므로 브라우저 쪽 흉내는 계약에 영향이 없다.
async function mockBase(page: Page) {
  await page.route(/\/api\/de\/model-versions\/\d+$/, (r) =>
    r.fulfill({ json: { ai_model_version_id: 1, prepare: null, serving: { state: "on", desired_state: "on", changed_at: null } } }),
  )
  await page.route(/\/api\/de\/model-versions\/\d+\/input-contract$/, (r) => r.fulfill(notFound))
}

test("(가짜 응답) 켜는 중 모델이 실패하면 일반 문구가 아니라 그 까닭을 보인다", async ({ page }) => {
  await page.route(/\/api\/de\/model-versions\/\d+$/, (r) =>
    r.fulfill({ json: { ai_model_version_id: 1, prepare: null, serving: { state: "waking", desired_state: "on", changed_at: null } } }),
  )
  await page.route(/\/api\/de\/model-versions\/\d+\/input-contract$/, (r) => r.fulfill(notFound))
  const failed = { ai_model_version_id: 1, state: "failed", desired_state: "on", error_code: "agent.image_not_allowed", changed_at: null }
  await page.route(/\/api\/de\/model-versions\/\d+\/events$/, (r) =>
    r.fulfill({ status: 200, contentType: "text/event-stream", body: `event: state\ndata: ${JSON.stringify(failed)}\n\n` }),
  )
  await page.goto(PAGE)
  const status = page.getByTestId("serving-status")
  await expect(status).toHaveAttribute("data-state", "failed")
  await expect(status).toContainText("허용 목록")
  await expect(status).not.toContainText("서버 안에서 오류가 났다")
})

test("(가짜 응답) 이미 실패한 모델의 화면을 새로 열어도 상태 조회의 까닭을 보인다", async ({ page }) => {
  await page.route(/\/api\/de\/model-versions\/\d+$/, (r) =>
    r.fulfill({
      json: {
        ai_model_version_id: 1,
        prepare: null,
        serving: { state: "failed", desired_state: "on", error_code: "agent.container_gone", changed_at: null },
      },
    }),
  )
  await page.route(/\/api\/de\/model-versions\/\d+\/input-contract$/, (r) => r.fulfill(notFound))
  await page.goto(PAGE)
  const status = page.getByTestId("serving-status")
  await expect(status).toHaveAttribute("data-state", "failed")
  await expect(status).toContainText("사라졌습니다")
})

test("(가짜 응답) 202 로 잡이 시작되면 진행 숫자가 보이고, 끝나면 결과 표가 나온다", async ({ page }) => {
  await mockBase(page)
  let reads = 0
  await page.route(/\/api\/de\/model-versions\/\d+\/predict$/, (r) =>
    r.fulfill({ status: 202, json: { job_id: 77, kind: "inference", status: "queued", done_result_id: null, done_predictions: [] } }),
  )
  await page.route(/\/api\/de\/inference-jobs\/77\/events$/, (r) => {
    r.fulfill({
      headers: SSE,
      body:
        `event: state\nid: 1\ndata: {"from_status":"queued","to_status":"running","reason":"claimed","at":"2026-11-05T05:01:00+00:00"}\n\n` +
        `event: progress\ndata: {"job_id":77,"kind":"inference","status":"running","processed":40,"total":100,"attempt":1}\n\n` +
        `event: progress\ndata: {"job_id":77,"kind":"inference","status":"running","processed":10,"total":100,"attempt":2,"restarted":true,"silent_seconds":70}\n\n` +
        `event: end\ndata: {}\n\n`,
    })
  })
  await page.route(/\/api\/de\/inference-jobs\/77$/, (r) => {
    // 읽은 차례로 단계를 나눈다(시각으로 나누면 2초 폴링이 둘째 단계를 건너뛸 수 있다).
    // 첫 읽기는 첫 시도(40줄), 둘째는 다시 시작한 둘째 시도(10줄 · 소식 없음 70초), 그 뒤는 성공.
    reads += 1
    const running = reads <= 2
    const again = reads === 2
    r.fulfill({
      json: {
        job_id: 77,
        kind: "inference",
        status: running ? "running" : "succeeded",
        processed: running ? (again ? 10 : 40) : 100,
        total: 100,
        attempt: again ? 2 : 1,
        restarted: again,
        silent_seconds: again ? 70 : null,
        provenance: running ? null : "real",
      },
    })
  })
  await page.route(/\/api\/de\/inference-jobs\/77\/result$/, (r) => r.fulfill({ json: { result_id: 501, provenance: "real" } }))
  await page.route(/\/api\/de\/inference-results\/501$/, (r) => r.fulfill({ json: { ...RESULT(501, 0), inference_job_id: 77 } }))
  await page.route(/\/api\/de\/model-versions\/\d+\/inference-results/, (r) => r.fulfill(notFound))

  await page.goto(PAGE)
  await fillValid(page)
  await page.getByRole("button", { name: "입력값으로 추론하기" }).click()
  const progress = page.getByTestId("job-progress")
  await expect(progress).toBeVisible()
  await expect(page.getByTestId("job-numbers")).toContainText("40 / 100 줄")
  await expect(page.getByTestId("job-steps")).toContainText("대기 중 → 추론 중")
  await expect(page).toHaveURL(/[?&]job=77/)
  // 다시 시도: 진행 숫자가 줄어도 까닭(다시 시작 · 소식 없음)이 같이 보인다.
  await expect(page.getByTestId("job-restart")).toContainText("다시 시작(시도 2)", { timeout: 10_000 })
  await expect(page.getByTestId("job-silent")).toContainText("70초 동안 소식 없음")
  await expect(page.getByTestId("prediction-result")).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId("result-summary")).toContainText("결과 번호 501")
  await expect(page.getByTestId("prediction-result")).toContainText("추론 완료")
  await expect(page.getByTestId("provenance-note")).toHaveCount(0)
  await expectOutputOnly(page)
  // 끝나면 걸음 ② 의 진행 칸은 결과 카드로 바뀐다(「완료」 글자는 결과 카드의 출처 배지가 말한다).
  await expect(progress).toHaveCount(0)
})

test("(가짜 응답) 진행 중 취소를 누르면 요청을 보냈다는 말이 나오고 상태가 취소됨이 된다", async ({ page }) => {
  await mockBase(page)
  let canceled = false
  await page.route(/\/api\/de\/model-versions\/\d+\/predict$/, (r) =>
    r.fulfill({ status: 202, json: { job_id: 78, kind: "inference", status: "running", done_result_id: null, done_predictions: [] } }),
  )
  await page.route(/\/api\/de\/inference-jobs\/78\/events$/, (r) =>
    r.fulfill({
      headers: SSE,
      body: canceled
        ? `event: state\nid: 2\ndata: {"from_status":"running","to_status":"canceled","reason":"user","at":"2026-11-05T05:02:00+00:00"}\n\nevent: end\ndata: {}\n\n`
        : `retry: 300\n\nevent: progress\ndata: {"job_id":78,"status":"running","processed":10,"total":100}\n\n`,
    }),
  )
  await page.route(/\/api\/de\/inference-jobs\/78$/, (r) =>
    r.fulfill({ json: { job_id: 78, kind: "inference", status: canceled ? "canceled" : "running", processed: 10, total: 100 } }),
  )
  await page.route(/\/api\/de\/inference-jobs\/78\/cancel$/, (r) => {
    canceled = true
    r.fulfill({ status: 202, json: { job_id: 78, kind: "inference", status: "running" } })
  })
  await page.route(/\/api\/de\/model-versions\/\d+\/inference-results/, (r) => r.fulfill(notFound))

  await page.goto(PAGE)
  await fillValid(page)
  await page.getByRole("button", { name: "입력값으로 추론하기" }).click()
  await expect(page.getByTestId("job-numbers")).toContainText("10 / 100 줄")
  await page.getByRole("button", { name: "취소", exact: true }).click()
  await expect(page.getByTestId("job-progress")).toHaveAttribute("data-status", "canceled", { timeout: 10_000 })
  await expect(page.getByTestId("job-status")).toHaveText("취소됨")
  await expect(page.getByTestId("canceled-note")).toBeVisible()
  await expect(page.getByRole("button", { name: "취소", exact: true })).toHaveCount(0)
})

test("(가짜 응답) 지난 결과에서 줄을 고르면 그 결과가 그 안에 뜨고, 더 보기는 다음 쪽을 붙인다", async ({ page }) => {
  await mockBase(page)
  const item = (id: number) => ({
    result_id: id,
    inference_job_id: null,
    continued_by_job: null,
    input_row_count: 1,
    prediction_count: 1,
    execution_ms: 12,
    created_at: "2026-11-05T05:01:00+00:00",
    provenance: id === 601 ? "simulated" : id === 600 ? null : "real",
  })
  await page.route(/\/api\/de\/model-versions\/\d+\/inference-results/, (r) => {
    const first = !new URL(r.request().url()).searchParams.has("before")
    r.fulfill({ json: first ? { items: [item(602), item(601)], next_before: 601 } : { items: [item(600)], next_before: null } })
  })
  await page.route(/\/api\/de\/inference-results\/602$/, (r) => r.fulfill({ json: RESULT(602, 1) }))

  await page.route(/\/api\/de\/model-versions\/\d+\/predict$/, (r) => r.fulfill({ status: 200, json: { result_id: 603, predictions: [0], provenance: "real" } }))

  // 한 번 실행해 걸음 ③ 으로 간 뒤 접힘 「지난 결과」 를 연다(그 접힘은 연 뒤에만 이력을 읽는다).
  await page.goto(PAGE)
  await fillValid(page)
  await page.getByRole("button", { name: "입력값으로 추론하기" }).click()
  await expect(page.getByTestId("result-step")).toBeVisible({ timeout: 15_000 })
  await page.getByTestId("past-results-fold").getByText("지난 결과").click()
  const past = page.getByTestId("past-results")
  const history = past.getByTestId("run-history")
  await expect(history.getByTestId("history-row")).toHaveCount(2)
  await history.getByRole("button", { name: "더 보기" }).click()
  await expect(history.getByTestId("history-row")).toHaveCount(3)
  await expect(history.getByTestId("history-provenance")).toHaveText(["실제 모델", "예시", "모름"])
  await history.getByTestId("history-row").first().click()
  // 고른 결과는 지난 결과 안에 그려져 결과 요약 · 출처 배지가 화면에 두 벌이다 — 안쪽으로 좁혀 본다.
  await expect(past.getByTestId("picked-note")).toContainText("602")
  await expect(past.getByTestId("result-summary")).toContainText("결과 번호 602")
  await expectOutputOnly(page, past.getByTestId("picked-result"))
  await past.getByText("받은 그대로 보기").click()
  await expect(past.getByTestId("picked-raw-json")).toContainText(/"result_id": 602/)
})

// 출처가 real 이 아닌 결과는 완료로 보이지 않고 말이 붙는다. 값은 그대로 보인다.
test("(가짜 응답) 앞 조각이 대역이면 합친 결과는 대역 결과로 보이고 완료 글자가 없다", async ({ page }) => {
  await mockBase(page)
  // 합치면 두 줄이라 표 화면이다. 가짜 답은 엔진 명세의 꼴(element)대로 낸다 — 명세를 읽은 뒤(아래 goto 다음) 정해진다.
  let answer: (v: number) => unknown = (v) => v
  await page.route(/\/api\/de\/model-versions\/\d+\/predict$/, (r) =>
    r.fulfill({
      status: 202,
      json: { job_id: 79, kind: "inference", status: "queued", done_result_id: 500, done_predictions: [answer(1)], done_provenance: "simulated" },
    }),
  )
  await page.route(/\/api\/de\/inference-jobs\/79\/events$/, (r) => r.fulfill({ headers: SSE, body: `event: end
data: {}

` }))
  await page.route(/\/api\/de\/inference-jobs\/79$/, (r) =>
    r.fulfill({ json: { job_id: 79, kind: "inference", status: "succeeded", processed: 1, total: 1, provenance: "real" } }),
  )
  await page.route(/\/api\/de\/inference-jobs\/79\/result$/, (r) => r.fulfill({ json: { result_id: 502, provenance: "real" } }))
  await page.route(/\/api\/de\/inference-results\/502$/, (r) =>
    r.fulfill({ json: { ...RESULT(502, 0), predictions: [answer(0)], inference_job_id: 79 } }),
  )
  await page.route(/\/api\/de\/model-versions\/\d+\/inference-results/, (r) => r.fulfill(notFound))

  await page.goto(PAGE)
  answer = answerFor((await contractOf(page)).c)
  await fillValid(page)
  await page.getByRole("button", { name: "입력값으로 추론하기" }).click()
  const result = page.getByTestId("prediction-result")
  await expect(result).toBeVisible({ timeout: 15_000 })
  await expect(result).toContainText("예시 결과(실제 모델 값 아님)")
  await expect(result).not.toContainText("추론 완료")
  await expect(page.getByTestId("provenance-note")).toHaveText("실제 모델이 낸 값이 아닙니다. 예시 결과입니다.")
  await expect(page.getByTestId("provenance-note")).toHaveAttribute("data-provenance", "simulated")
  await expectOutputOnly(page)
})

test("(가짜 응답) 바로 추론 응답에 출처가 없으면 출처를 모르는 결과로 보이고 완료 글자가 없다", async ({ page }) => {
  await mockBase(page)
  await page.route(/\/api\/de\/model-versions\/\d+\/predict$/, (r) =>
    r.fulfill({ status: 200, json: { result_id: 503, predictions: [0] } }),
  )
  await page.route(/\/api\/de\/model-versions\/\d+\/inference-results/, (r) => r.fulfill(notFound))

  await page.goto(PAGE)
  await fillValid(page)
  await page.getByRole("button", { name: "입력값으로 추론하기" }).click()
  const result = page.getByTestId("prediction-result")
  await expect(result).toBeVisible({ timeout: 15_000 })
  await expect(result).toContainText("실제 모델 값인지 모름")
  await expect(result).not.toContainText("추론 완료")
  await expect(page.getByTestId("provenance-note")).toHaveText("실제 모델이 낸 값인지 확인되지 않았습니다.")
  await expect(page.getByTestId("provenance-note")).toHaveAttribute("data-provenance", "unknown")
  await expectOutputOnly(page)
})

// ---- 파일 입력 (가짜 응답) ----
// 연결 번호는 서버가 환경 값에서 읽어 화면에 넘긴다. 시험에서는 화면 안 이동(RSC) 응답의 binding 만 바꿔 연결된 모델처럼 연다.
// 첫 문서(HTML)를 고치면 서버가 그린 글과 어긋나 화면이 다시 불려 와서, 이동 응답만 고친다.
async function openBound(page: Page, modelId: string) {
  await page.route(
    (url) => url.pathname === `/models/${modelId}/deploy` && url.searchParams.has("_rsc"),
    async (r) => {
      const res = await r.fetch()
      const text = (await res.text()).replace('"binding":null', '"binding":{"versionId":1,"compositionId":1}')
      await r.fulfill({ status: res.status(), contentType: "text/x-component", body: text })
    },
  )
  await page.goto("/")
  await page.waitForFunction(() => !!(window as unknown as { next?: { router?: unknown } }).next?.router)
  await page.waitForLoadState("networkidle")
  await page.evaluate((id) => (window as unknown as { next: { router: { push: (u: string) => void } } }).next.router.push(`/models/${id}/deploy`), modelId)
  await expect(page.getByTestId("inference-workbench")).toHaveAttribute("data-version-id", "1")
}

const PNG_64x48 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAEAAAAAwCAIAAAAuKetIAAAAZUlEQVR4nO3PUQkAIBTAwNc/mSEMYQRD+HEIgwW4zdrn64YLGtCCBrSgAS1oQAsa0IIGtKABLWhACxrQgga0oAEtaEALGtCCBrSgAS1oQAsa0IIGtKABLWhACxrQgga0oAEteOwCkpvxw4ndetAAAAAASUVORK5CYII=",
  "base64",
)

// 8000 Hz · 16비트 · 한 채널 · 1초짜리 사인파.
function wav1s(): Buffer {
  const rate = 8000
  const n = rate
  const b = Buffer.alloc(44 + n * 2)
  b.write("RIFF", 0)
  b.writeUInt32LE(36 + n * 2, 4)
  b.write("WAVEfmt ", 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * 2, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write("data", 36)
  b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 12000), 44 + i * 2)
  return b
}

async function mockFileBase(page: Page, predictions: unknown[]) {
  await mockBase(page)
  await page.route(/\/api\/de\/model-versions\/\d+\/inference-results/, (r) => r.fulfill(notFound))
  await page.route(/\/api\/inference-inputs$/, (r) => r.fulfill({ status: 200, json: { storage_object_id: 7 } }))
  const sent: unknown[] = []
  await page.route(/\/api\/de\/model-versions\/\d+\/predict-file$/, (r) => {
    sent.push(r.request().postDataJSON())
    r.fulfill({ status: 200, json: { result_id: 901, predictions, provenance: "real" } })
  })
  return sent
}

test("(가짜 응답) 이미지: 고르면 미리보기가 나오고, 틀린 형식은 막히고, 결과의 상자가 이미지 위에 그려진다", async ({ page }) => {
    const sent = await mockFileBase(page, [
    { boxes: [{ x1: 4, y1: 6, x2: 40, y2: 30, label: "scratch", score: 0.91 }, { x: 10, y: 10, width: 20, height: 10, class: "dent", confidence: 0.5 }] },
  ])
  await openBound(page, "yolov8-car-inspection")
  const pick = page.getByLabel("파일 image")
  const run = page.getByRole("button", { name: "입력값으로 추론하기" })

  await pick.setInputFiles({ name: "a.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") })
  await expect(page.getByTestId("file-format-error")).toContainText("jpg, png")
  await expect(run).toBeDisabled()

  await pick.setInputFiles({ name: "car.png", mimeType: "image/png", buffer: PNG_64x48 })
  await expect(page.getByTestId("file-format-error")).toHaveCount(0)
  await expect(page.getByTestId("image-preview")).toBeVisible()
  await expect(page.getByTestId("image-size")).toContainText("64×48")
  await expect(page.getByTestId("image-size-notice")).toContainText("640×640")
  await expect(run).toBeEnabled()

  await run.click()
  await expect(page.getByTestId("box-drawn")).toHaveCount(2)
  await expect(page.getByTestId("boxes-overlay")).toContainText("scratch 91.0%")
  expect(sent).toEqual([{ aas_composition_id: 1, input_storage_object_id: 7 }])
})

test("(가짜 응답) 음성: 고르면 재생기와 파형이 나오고, 결과의 구간을 누르면 그 위치부터 재생된다", async ({ page }) => {
    await mockFileBase(page, [
    {
      text: "안녕하세요 반갑습니다",
      segments: [
        { start: 0, end: 0.5, text: "안녕하세요" },
        { start: 0.5, end: 1, text: "반갑습니다" },
      ],
    },
  ])
  await openBound(page, "speech-transcription")
  await page.getByLabel("파일 audio").setInputFiles({ name: "s.wav", mimeType: "audio/wav", buffer: wav1s() })
  await expect(page.getByTestId("audio-player")).toBeVisible()
  await expect(page.getByTestId("audio-duration")).toContainText("길이 1.0초")
  // 브라우저가 풀지 못하면 파형 대신 정직한 안내가 나온다. 둘 중 하나는 반드시 보인다.
  await expect(page.getByTestId("waveform").or(page.getByTestId("waveform-unavailable"))).toBeVisible()

  await page.getByRole("button", { name: "입력값으로 추론하기" }).click()
  await expect(page.getByTestId("result-transcript")).toContainText("안녕하세요 반갑습니다")
  await page.getByTestId("segment-row").nth(1).click()
  const t = await page.getByTestId("segments-audio").evaluate((a: HTMLAudioElement) => a.currentTime)
  expect(t).toBeGreaterThanOrEqual(0.5)
})

test("(가짜 응답) 파일을 올리는 경로가 없으면 그 말이 나오고 고른 파일은 그대로 남는다", async ({ page }) => {
    await mockBase(page)
  // 이제 경로가 있으므로 없는 경우는 응답을 흉내 내어 본다.
  await page.route(/\/api\/inference-inputs$/, (r) => r.fulfill(notFound))
  let predictCalls = 0
  await page.route(/\/api\/de\/model-versions\/\d+\/predict-file$/, (r) => {
    predictCalls += 1
    r.fulfill(notFound)
  })
  await openBound(page, "yolov8-car-inspection")
  await page.getByLabel("파일 image").setInputFiles({ name: "car.png", mimeType: "image/png", buffer: PNG_64x48 })
  await page.getByRole("button", { name: "입력값으로 추론하기" }).click()
  await expect(page.getByTestId("de-error")).toContainText("파일로 추론하는 기능은 아직 준비 중입니다.")
  await expect(page.getByTestId("file-chosen")).toContainText("car.png")
  await expect(page.getByRole("button", { name: "입력값으로 추론하기" })).toBeEnabled()
  expect(predictCalls).toBe(0)
})

test("(가짜 응답) 저장소가 응답하지 않으면 다시 시도하라고 하고 고른 파일은 그대로 남는다", async ({ page }) => {
  await mockBase(page)
  await page.route(/\/api\/inference-inputs$/, (r) =>
    r.fulfill({
      status: 503,
      contentType: "application/json",
      headers: { "Retry-After": "5" },
      body: JSON.stringify({ error: { code: "input.store_unavailable", message: "저장소에 닿지 못했다", retryable: true } }),
    }),
  )
  let predictCalls = 0
  await page.route(/\/api\/de\/model-versions\/\d+\/predict-file$/, (r) => {
    predictCalls += 1
    r.fulfill(notFound)
  })
  await openBound(page, "yolov8-car-inspection")
  await page.getByLabel("파일 image").setInputFiles({ name: "car.png", mimeType: "image/png", buffer: PNG_64x48 })
  await page.getByRole("button", { name: "입력값으로 추론하기" }).click()
  await expect(page.getByTestId("de-error")).toBeVisible()
  await expect(page.getByTestId("file-chosen")).toContainText("car.png")
  await expect(page.getByRole("button", { name: "입력값으로 추론하기" })).toBeEnabled()
  expect(predictCalls).toBe(0)
})

// 결과 표에서 이름이 wanted 로 시작하는 칸의 글자(줄마다).
async function outputColumn(page: Page, wanted: string): Promise<string[]> {
  return page.getByTestId("result-table").evaluate((table, w) => {
    const heads = Array.from(table.querySelectorAll("thead th")).map((th) => (th.textContent ?? "").trim())
    const col = heads.findIndex((h) => h.startsWith(w))
    if (col < 0) throw new Error(`결과 표에 ${w} 칸이 없다: ${heads.join(" | ")}`)
    return Array.from(table.querySelectorAll("tbody tr")).map((tr) => (tr.querySelectorAll("td")[col]?.textContent ?? "").trim())
  }, wanted)
}

test("실제 DE: 꺼진 모델에 값을 넣어 실행하면 준비 중 뒤에 진짜 결과가 온다", async ({ page, request }) => {
  test.setTimeout(300_000)
  await page.goto(PAGE)
  const { v, c } = await contractOf(page)
  const out = c.output_contract.outputs
  await ensureOff(request, v)
  try {
    await page.reload()
    await expect(page.getByTestId("serving-status")).toHaveAttribute("data-state", "off")

    // 엔진이 학습 범위를 주면 범위 밖 값에 안내가 뜨고, 주지 않으면(null) 안내가 없다.
    await fillValid(page, "200")
    const ranged = c.features[0].train_min != null || c.features[0].train_max != null
    await expect(page.getByTestId("range-notice")).toHaveCount(ranged ? 1 : 0)

    await page.getByRole("button", { name: "입력값으로 추론하기" }).click()
    await expect(page.getByTestId("preparing")).toBeVisible()
    const result = page.getByTestId("prediction-result")
    await expect(result).toBeVisible({ timeout: 120_000 })
    await expect(page.getByTestId("result-summary")).toContainText(/결과 번호 \d+/)
    await expect(page.getByTestId("output-mismatch")).toHaveCount(0)
    // 한 줄 결과는 v1 처럼 표가 아니라 카드 하나(분류 「최종 판정」 · 회귀 숫자 하나)다. 출력 칸마다 이름과 받은 값이 보이고,
    // 확률 칸 · % 는 없고(출력만), 값 자리에 「—」 가 없다 — 표였을 때 칸 머리 · 첫 줄을 보던 것과 같은 뜻.
    const card = result.getByTestId(/^(class-single|regression-single)$/)
    await expect(card).toBeVisible()
    await expect(result.getByTestId("result-table")).toHaveCount(0)
    for (const o of out) await expect(card).toContainText(o.name)
    await expect(card.getByTestId("class-probabilities")).toHaveCount(0)
    await expect(card).not.toContainText("%")
    await expect(card).not.toContainText("—")
    await expect(page.getByText("예시 자료(실제 아님)")).toHaveCount(0)

    await page.getByTestId("result-step").getByText("받은 그대로 보기").click()
    await expect(page.getByTestId("raw-json")).toContainText("result_id")
  } finally {
    await ensureOff(request, v)
  }
})

test("실제 DE: 테스트 데이터 20줄(명세 이름)을 넣어 실행하면 결과 20줄이 나오고 값이 엔진 답 · 직접 예측과 같다", async ({ page }) => {
  test.setTimeout(300_000)
  const facts = loadFacts()
  const rows = facts.rows.slice(0, 20)
  await page.goto(PAGE)
  const { v, c } = await contractOf(page)
  await page.getByTestId("input-mode-json").click()
  await page.getByLabel("입력 JSON").fill(JSON.stringify(rows))
  const predicted = page.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().endsWith(`/api/de/model-versions/${v}/predict`) && r.status() === 200,
    { timeout: 150_000 },
  )
  await page.getByRole("button", { name: "입력값으로 추론하기" }).click()
  const body = (await (await predicted).json()) as { predictions: unknown[] }
  const result = page.getByTestId("prediction-result")
  await expect(result).toBeVisible({ timeout: 150_000 })
  await expect(page.getByTestId("result-summary")).toContainText("20줄")
  await expectOutputOnly(page)
  await expect(result.locator("tbody tr").first()).not.toContainText("—")
  await expect(page.getByText("예시 자료(실제 아님)")).toHaveCount(0)
  const name = c.output_contract.outputs[0].name
  expect(body.predictions.map(Number)).toEqual(facts.predictions.slice(0, 20))
  expect((await outputColumn(page, name)).map(Number)).toEqual(facts.predictions.slice(0, 20))
})

test("실제 DE: 1 MB 넘는 표(CSV 9000줄)는 202 로 잡이 되어 진행이 보이고 끝나며 값이 엔진 답 · 직접 예측을 되풀이한 것과 같다", async ({ page }) => {
  test.setTimeout(300_000)
  const facts = loadFacts()
  const de = need("E2E_DE_URL").replace(/\/+$/, "")
  const actor = need("E2E_ACTOR")
  const N = 9000
  await page.goto(PAGE)
  const { v, c } = await contractOf(page)
  const names = c.features.map((f) => f.name)
  const csv = [names.join(","), ...Array.from({ length: N }, (_, i) => names.map((n) => facts.rows[i % facts.rows.length][n]).join(","))].join("\n") + "\n"
  await page.getByTestId("input-mode-csv").click()
  await page.getByTestId("csv-file").setInputFiles({ name: "big.csv", mimeType: "text/csv", buffer: Buffer.from(csv) })
  await expect(page.getByTestId("csv-info")).toContainText("9000줄")
  const queued = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith(`/api/de/model-versions/${v}/predict`) && r.status() === 202, { timeout: 60_000 })
  const resultGet = page.waitForResponse(
    (r) => r.request().method() === "GET" && /^\/api\/de\/inference-results\/\d+$/.test(new URL(r.url()).pathname) && r.status() === 200,
    { timeout: 250_000 },
  )
  resultGet.catch(() => {})
  await page.getByRole("button", { name: "입력값으로 추론하기" }).click()
  const sent = (await queued).request().postDataJSON() as { rows: Record<string, number>[] }
  expect(sent.rows.length).toBe(N)
  expect(sent.rows.every((r, i) => names.every((n) => r[n] === facts.rows[i % facts.rows.length][n]))).toBe(true)

  const progress = page.getByTestId("job-progress")
  await expect(progress).toBeVisible({ timeout: 60_000 })
  // 끝나면 진행 칸은 결과 카드(걸음 ③)로 바뀐다.
  await expect(page.getByTestId("result-step")).toBeVisible({ timeout: 200_000 })
  await expect(page.getByText("예시 자료(실제 아님)")).toHaveCount(0)
  const expected = Array.from({ length: N }, (_, i) => facts.predictions[i % facts.predictions.length])
  const got = (await (await resultGet).json()) as { result_id: number; predictions: unknown[] }
  const direct = await page.request.get(`${de}/inference-results/${got.result_id}`, { headers: { "x-actor-user-id": actor } })
  expect(direct.status()).toBe(200)
  const dj = (await direct.json()) as { predictions: unknown[] }
  expect(dj.predictions.map(Number)).toEqual(expected)
  expect(got.predictions).toEqual(dj.predictions)
  await expect(page.getByTestId("result-pager")).toContainText("9000줄 중 1~50줄")
  expect((await outputColumn(page, c.output_contract.outputs[0].name)).map(Number)).toEqual(expected.slice(0, 50))
})

test("실제 DE: 목록의 추론 표시는 실제 연결을 따른다", async ({ page }) => {
  // 서버 판정(실제 연결 · 엔진 판정): 연결된 견본은 준비됨, 연결 안 된 견본은 아님 — 예전 목록 단언과 같은 두 사실.
  const judged = (await (await page.request.get("/api/inference-readiness")).json()).models as Record<string, { ready: boolean }>
  expect(judged["predictive-maintenance"]?.ready).toBe(true)
  expect(judged["ocr-text-recognition"]?.ready).toBe(false)

  // 기본 판의 목록은 견본 줄을 숨긴다(사람 11-25). 보이는 진짜 줄마다 배지가 그 판정을 따른다 — 준비된 줄이 하나는 있어야 한다.
  await page.goto("/models")
  await expect(page.locator('a[href="/models/predictive-maintenance"]')).toHaveCount(0)
  const cards = page.locator('a[href^="/models/reg-"]').filter({ has: page.getByTestId("inference-badge") })
  await expect(cards.first()).toBeVisible()
  let ready = 0
  for (let i = 0; i < (await cards.count()); i++) {
    const card = cards.nth(i)
    const id = ((await card.getAttribute("href")) ?? "").replace(/^\/models\//, "").split(/[?#]/)[0]
    expect(judged[id], `${id} 의 서버 판정`).toBeDefined()
    if (judged[id].ready) ready++
    await expect(card.getByTestId("inference-badge"), id).toHaveText(judged[id].ready ? "추론 가능" : "추론 준비 안 됨")
  }
  expect(ready, "준비된 진짜 줄").toBeGreaterThan(0)
})
