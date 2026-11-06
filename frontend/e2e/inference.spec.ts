import { expect, test, type APIRequestContext, type Page } from "@playwright/test"

// 실제 DE(8000) · 개발 서버(3000)가 떠 있어야 한다. 연결 번호는 화면의 data-version-id 에서 읽는다.
// 제목에 (가짜 응답) 이 붙은 시험은 DE 를 쓰지 않고 page.route 로 DE 의 답을 흉내 낸다.
const PAGE = "/models/predictive-maintenance/deploy"
const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000"

async function stateOf(request: APIRequestContext, v: string): Promise<string> {
  const res = await request.get(`/api/de/model-versions/${v}`)
  return (await res.json()).serving.state
}

async function ensureOff(request: APIRequestContext, v: string) {
  if ((await stateOf(request, v)) === "off") return
  await request.post(`/api/de/model-versions/${v}/sleep`)
  await expect.poll(() => stateOf(request, v), { timeout: 120_000 }).toBe("off")
}

// 실제 DE 시험이 켠 모델을 마지막에 끈다.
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
    // 끄지 못하면 DE 가 유휴 시간 뒤 스스로 재운다.
  } finally {
    await ctx.dispose()
  }
})

test("계약대로 6칸이 그려진다: 칸 이름 · 단위 · 범위 · 범주 선택", async ({ page }) => {
  await page.goto(PAGE)
  await expect(page.getByTestId("contract-blocked")).toHaveCount(0)
  const names = [
    "air_temperature_k",
    "process_temperature_k",
    "rotational_speed_rpm",
    "torque_nm",
    "tool_wear_min",
    "product_type",
  ]
  for (const n of names) await expect(page.getByLabel(`1번째 줄 ${n}`)).toBeVisible()
  await expect(page.getByTestId("input-table").getByText("단위 Nm")).toBeVisible()
  await expect(page.getByTestId("input-table").getByText("학습 범위 3.8~76.6")).toBeVisible()

  await page.getByLabel("1번째 줄 product_type").click()
  for (const o of ["L", "M", "H"]) await expect(page.getByRole("option", { name: o, exact: true })).toBeVisible()
})

test("막힌 계약과 파일 칸: 빠진 항목을 말하고, 이미지 칸은 실행이 막힌다", async ({ page }) => {
  await page.goto("/models/ocr-text-recognition/deploy")
  const blocked = page.getByTestId("contract-blocked")
  await expect(blocked).toContainText("이 모델은 아직 추론할 수 없습니다")
  await expect(blocked).toContainText("InferenceInterface/Inputs[0]/dtype")
  await expect(page.getByRole("button", { name: "추론 실행" })).toHaveCount(0)

  await page.goto("/models/yolov8-car-inspection/deploy")
  await expect(page.getByTestId("file-field")).toHaveAttribute("data-dtype", "image")
  await expect(page.getByTestId("unsupported-field")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "추론 실행" })).toBeDisabled()
})

async function fillValid(page: Page, torque = "40") {
  await page.getByLabel("1번째 줄 air_temperature_k").fill("300")
  await page.getByLabel("1번째 줄 process_temperature_k").fill("310")
  await page.getByLabel("1번째 줄 rotational_speed_rpm").fill("1500")
  await page.getByLabel("1번째 줄 torque_nm").fill(torque)
  await page.getByLabel("1번째 줄 tool_wear_min").fill("50")
  await page.getByLabel("1번째 줄 product_type").click()
  await page.getByRole("option", { name: "M", exact: true }).click()
}

const SSE = { "content-type": "text/event-stream", "cache-control": "no-cache" }
const notFound = { status: 404, json: { error: { code: "http.404", message: "Not Found", retryable: false } } }
const RESULT = (id: number, p: number) => ({
  result_id: id,
  ai_model_version_id: 1,
  inference_job_id: null,
  continued_by_job: null,
  input_row_count: 1,
  prediction_count: 1,
  predictions: [{ machine_failure: 0, probability: p }],
  storage_object_id: null,
  execution_ms: 12,
  created_at: "2026-11-05T05:01:00+00:00",
  provenance: "real",
})

// 화면만 보는 시험이라 모델은 켜져 있다고 답하고, 새 입력 계약 경로는 없는 것으로 둔다.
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
  await expect(status).toContainText("사라졌다")
})

test("(가짜 응답) 202 로 잡이 시작되면 진행 숫자가 보이고, 끝나면 결과 표가 나온다", async ({ page }) => {
  await mockBase(page)
  let t0 = 0
  await page.route(/\/api\/de\/model-versions\/\d+\/predict$/, (r) =>
    r.fulfill({ status: 202, json: { job_id: 77, kind: "inference", status: "queued", done_result_id: null, done_predictions: [] } }),
  )
  await page.route(/\/api\/de\/inference-jobs\/77\/events$/, (r) => {
    t0 = Date.now()
    r.fulfill({
      headers: SSE,
      body:
        `event: state\nid: 1\ndata: {"from_status":"queued","to_status":"running","reason":"claimed","at":"2026-11-05T05:01:00+00:00"}\n\n` +
        `event: progress\ndata: {"job_id":77,"kind":"inference","status":"running","processed":40,"total":100}\n\n` +
        `event: end\ndata: {}\n\n`,
    })
  })
  await page.route(/\/api\/de\/inference-jobs\/77$/, (r) => {
    const running = Date.now() - t0 < 2500
    r.fulfill({ json: { job_id: 77, kind: "inference", status: running ? "running" : "succeeded", processed: running ? 40 : 100, total: 100, provenance: running ? null : "real" } })
  })
  await page.route(/\/api\/de\/inference-jobs\/77\/result$/, (r) => r.fulfill({ json: { result_id: 501, provenance: "real" } }))
  await page.route(/\/api\/de\/inference-results\/501$/, (r) => r.fulfill({ json: { ...RESULT(501, 0.25), inference_job_id: 77 } }))
  await page.route(/\/api\/de\/model-versions\/\d+\/inference-results/, (r) => r.fulfill(notFound))

  await page.goto(PAGE)
  await fillValid(page)
  await page.getByRole("button", { name: "추론 실행" }).click()
  const progress = page.getByTestId("job-progress")
  await expect(progress).toBeVisible()
  await expect(page.getByTestId("job-numbers")).toContainText("40 / 100 줄")
  await expect(page.getByTestId("job-steps")).toContainText("대기 중 → 실행 중")
  await expect(page).toHaveURL(/[?&]job=77/)
  await expect(page.getByTestId("prediction-result")).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId("result-summary")).toContainText("결과 번호 501")
  await expect(page.getByTestId("prediction-result")).toContainText("추론 실행 완료")
  await expect(page.getByTestId("provenance-note")).toHaveCount(0)
  await expect(page.getByTestId("job-status")).toHaveText("성공")
  await expect(page.getByRole("columnheader", { name: /probability/ })).toBeVisible()
  await expect(progress).toHaveAttribute("data-status", "succeeded")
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
  await page.getByRole("button", { name: "추론 실행" }).click()
  await expect(page.getByTestId("job-numbers")).toContainText("10 / 100 줄")
  await page.getByRole("button", { name: "취소", exact: true }).click()
  await expect(page.getByTestId("job-progress")).toHaveAttribute("data-status", "canceled", { timeout: 10_000 })
  await expect(page.getByTestId("job-status")).toHaveText("취소됨")
  await expect(page.getByTestId("canceled-note")).toBeVisible()
  await expect(page.getByRole("button", { name: "취소", exact: true })).toHaveCount(0)
})

test("(가짜 응답) 이력 탭에서 줄을 고르면 그 결과가 미리보기에 뜨고, 더 보기는 다음 쪽을 붙인다", async ({ page }) => {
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
  await page.route(/\/api\/de\/inference-results\/602$/, (r) => r.fulfill({ json: RESULT(602, 0.5) }))

  await page.goto(PAGE)
  await page.getByRole("tab", { name: "이력" }).click()
  const history = page.getByTestId("run-history")
  await expect(history.getByTestId("history-row")).toHaveCount(2)
  await history.getByRole("button", { name: "더 보기" }).click()
  await expect(history.getByTestId("history-row")).toHaveCount(3)
  await expect(history.getByTestId("history-provenance")).toHaveText(["실제", "대역", "모름"])
  await history.getByTestId("history-row").first().click()
  await expect(page.getByTestId("picked-note")).toContainText("602")
  await expect(page.getByTestId("result-summary")).toContainText("결과 번호 602")
  await expect(page.getByRole("columnheader", { name: /probability/ })).toBeVisible()
  await page.getByRole("tab", { name: "JSON" }).last().click()
  await expect(page.getByText('"probability": 0.5')).toBeVisible()
})

// 출처가 real 이 아닌 결과는 완료로 보이지 않고 말이 붙는다. 값은 그대로 보인다.
test("(가짜 응답) 앞 조각이 대역이면 합친 결과는 대역 결과로 보이고 완료 글자가 없다", async ({ page }) => {
  await mockBase(page)
  await page.route(/\/api\/de\/model-versions\/\d+\/predict$/, (r) =>
    r.fulfill({
      status: 202,
      json: { job_id: 79, kind: "inference", status: "queued", done_result_id: 500, done_predictions: [{ machine_failure: 1, probability: 0.9 }], done_provenance: "simulated" },
    }),
  )
  await page.route(/\/api\/de\/inference-jobs\/79\/events$/, (r) => r.fulfill({ headers: SSE, body: `event: end
data: {}

` }))
  await page.route(/\/api\/de\/inference-jobs\/79$/, (r) =>
    r.fulfill({ json: { job_id: 79, kind: "inference", status: "succeeded", processed: 1, total: 1, provenance: "real" } }),
  )
  await page.route(/\/api\/de\/inference-jobs\/79\/result$/, (r) => r.fulfill({ json: { result_id: 502, provenance: "real" } }))
  await page.route(/\/api\/de\/inference-results\/502$/, (r) => r.fulfill({ json: { ...RESULT(502, 0.25), inference_job_id: 79 } }))
  await page.route(/\/api\/de\/model-versions\/\d+\/inference-results/, (r) => r.fulfill(notFound))

  await page.goto(PAGE)
  await fillValid(page)
  await page.getByRole("button", { name: "추론 실행" }).click()
  const result = page.getByTestId("prediction-result")
  await expect(result).toBeVisible({ timeout: 15_000 })
  await expect(result).toContainText("대역 결과")
  await expect(result).not.toContainText("추론 실행 완료")
  await expect(page.getByTestId("provenance-note")).toHaveText("실제 모델이 낸 값이 아닙니다. 시뮬레이션이나 가짜 모델의 결과입니다.")
  await expect(page.getByTestId("provenance-note")).toHaveAttribute("data-provenance", "simulated")
  await expect(page.getByTestId("job-status")).toHaveText("성공 · 대역")
  await expect(page.getByRole("columnheader", { name: /probability/ })).toBeVisible()
})

test("(가짜 응답) 바로 추론 응답에 출처가 없으면 출처를 모르는 결과로 보이고 완료 글자가 없다", async ({ page }) => {
  await mockBase(page)
  await page.route(/\/api\/de\/model-versions\/\d+\/predict$/, (r) =>
    r.fulfill({ status: 200, json: { result_id: 503, predictions: [{ machine_failure: 0, probability: 0.1 }] } }),
  )
  await page.route(/\/api\/de\/model-versions\/\d+\/inference-results/, (r) => r.fulfill(notFound))

  await page.goto(PAGE)
  await fillValid(page)
  await page.getByRole("button", { name: "추론 실행" }).click()
  const result = page.getByTestId("prediction-result")
  await expect(result).toBeVisible({ timeout: 15_000 })
  await expect(result).toContainText("출처를 모르는 결과")
  await expect(result).not.toContainText("추론 실행 완료")
  await expect(page.getByTestId("provenance-note")).toHaveText("실제 모델이 낸 값인지 확인되지 않았습니다.")
  await expect(page.getByTestId("provenance-note")).toHaveAttribute("data-provenance", "unknown")
  await expect(page.getByRole("columnheader", { name: /probability/ })).toBeVisible()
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
  const run = page.getByRole("button", { name: "추론 실행" })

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

  await page.getByRole("button", { name: "추론 실행" }).click()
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
  await page.getByRole("button", { name: "추론 실행" }).click()
  await expect(page.getByTestId("de-error")).toContainText("파일을 올리는 Registry 경로가 아직 없습니다. 객체 저장소를 설치한 뒤 잇습니다.")
  await expect(page.getByTestId("file-chosen")).toContainText("car.png")
  await expect(page.getByRole("button", { name: "추론 실행" })).toBeEnabled()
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
  await page.getByRole("button", { name: "추론 실행" }).click()
  await expect(page.getByTestId("de-error")).toBeVisible()
  await expect(page.getByTestId("file-chosen")).toContainText("car.png")
  await expect(page.getByRole("button", { name: "추론 실행" })).toBeEnabled()
  expect(predictCalls).toBe(0)
})

test("실제 DE: 꺼진 모델에 범위 밖 값을 넣어 실행하면 준비 중 뒤에 진짜 결과가 온다", async ({ page, request }) => {
  test.setTimeout(300_000)
  await page.goto(PAGE)
  const version = await page.getByTestId("inference-workbench").getAttribute("data-version-id")
  expect(version).toMatch(/^\d+$/)
  await ensureOff(request, version!)
  try {
    await page.reload()
    await expect(page.getByTestId("serving-status")).toHaveAttribute("data-state", "off")

    await fillValid(page, "200")
    await expect(page.getByTestId("range-notice")).toBeVisible()

    await page.getByRole("button", { name: "추론 실행" }).click()
    await expect(page.getByTestId("preparing")).toBeVisible()
    const result = page.getByTestId("prediction-result")
    await expect(result).toBeVisible({ timeout: 120_000 })
    await expect(page.getByTestId("result-summary")).toContainText(/결과 번호 \d+/)
    await expect(page.getByTestId("output-mismatch")).toHaveCount(0)
    await expect(page.getByRole("columnheader", { name: /machine_failure/ })).toBeVisible()
    await expect(page.getByRole("columnheader", { name: /probability/ })).toBeVisible()
    await expect(result.locator("tbody tr").first()).not.toContainText("—")
    await expect(page.getByText("가짜 모델 응답")).toHaveCount(0)

    await page.getByRole("tab", { name: "JSON" }).last().click()
    await expect(page.getByText("result_id")).toBeVisible()
  } finally {
    await ensureOff(request, version!)
  }
})

test("실제 DE: 테스트 데이터 20줄을 불러와 실행하면 결과 20줄이 나온다", async ({ page }) => {
  test.setTimeout(300_000)
  await page.goto(PAGE)
  await page.getByTestId("load-sample").click()
  await expect(page.getByLabel("20번째 줄 torque_nm")).toBeVisible()
  await page.getByRole("button", { name: "추론 실행" }).click()
  const result = page.getByTestId("prediction-result")
  await expect(result).toBeVisible({ timeout: 150_000 })
  await expect(page.getByTestId("result-summary")).toContainText("20줄")
  await expect(page.getByRole("columnheader", { name: /machine_failure/ })).toBeVisible()
  await expect(page.getByRole("columnheader", { name: /probability/ })).toBeVisible()
  await expect(result.locator("tbody tr").first()).not.toContainText("—")
  await expect(page.getByText("가짜 모델 응답")).toHaveCount(0)
})

test("실제 DE · 실제 저장소: 이미지를 올리면 SqueezeNet 의 순위 라벨이 나오고 머리글이 켜짐으로 바뀐다", async ({ page }) => {
  test.setTimeout(300_000)
  await page.goto("/models/squeezenet-image-classification/deploy")
  await page.getByLabel("파일 image").setInputFiles("dev-data/samples/squeezenet-image-classification.png")
  await page.getByRole("button", { name: "추론 실행" }).click()
  await expect(page.getByTestId("prediction-result")).toBeVisible({ timeout: 180_000 })
  await expect(page.getByTestId("result-ranked-labels").locator("li")).toHaveCount(5)
  await expect(page.getByTestId("de-error")).toHaveCount(0)
  await expect(page.getByText("가짜 모델 응답")).toHaveCount(0)
  await expect(page.getByTestId("serving-status")).toHaveAttribute("data-state", "on", { timeout: 30_000 })
})

test("실제 DE · 실제 저장소: WAV 를 올리면 Silero 의 말소리 구간이 나온다", async ({ page }) => {
  test.setTimeout(300_000)
  await page.goto("/models/silero-voice-activity/deploy")
  await page.getByLabel("파일 audio").setInputFiles("dev-data/samples/silero-voice-activity.wav")
  await page.getByRole("button", { name: "추론 실행" }).click()
  await expect(page.getByTestId("prediction-result")).toBeVisible({ timeout: 180_000 })
  await expect(page.getByTestId("segment-row").first()).toBeVisible()
  await expect(page.getByTestId("prediction-result")).toContainText("speech_seconds")
  await expect(page.getByTestId("de-error")).toHaveCount(0)
  await expect(page.getByText("가짜 모델 응답")).toHaveCount(0)
})

test("실제 DE: 1 MB 넘는 표는 202 로 잡이 되어 진행이 보이고 끝난다", async ({ page }) => {
  test.setTimeout(300_000)
  await page.goto(PAGE)
  const row = { air_temperature_k: 300, process_temperature_k: 310, rotational_speed_rpm: 1500, torque_nm: 40, tool_wear_min: 50, product_type: 1 }
  const json = JSON.stringify(Array.from({ length: 9000 }, () => row))
  await page.getByRole("tab", { name: "JSON" }).first().click()
  await page.getByLabel("입력 JSON").fill(json)
  await page.getByRole("button", { name: "추론 실행" }).click()
  const progress = page.getByTestId("job-progress")
  await expect(progress).toBeVisible({ timeout: 60_000 })
  await expect(progress).toHaveAttribute("data-status", /succeeded|failed|canceled/, { timeout: 200_000 })
  await expect(page.getByText("가짜 모델 응답")).toHaveCount(0)
  console.log("job final:", await progress.getAttribute("data-status"), (await progress.innerText()).replace(/\s+/g, " "))
})

test("실제 DE: 목록의 추론 표시는 실제 연결을 따른다", async ({ page }) => {
  await page.goto("/models")
  const badgeOf = (id: string) => page.locator(`a[href="/models/${id}"]`).getByTestId("inference-badge")
  await expect(badgeOf("predictive-maintenance")).toHaveText("추론 가능")
  await expect(badgeOf("ocr-text-recognition")).not.toHaveText("추론 가능")
  await expect(badgeOf("ocr-text-recognition")).toHaveText("추론 준비 안 됨")
})
