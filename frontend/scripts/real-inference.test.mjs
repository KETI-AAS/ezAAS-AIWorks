// 표 추론 — 실제 출처: 읽기(모델 상세 + 입력 명세 + 판 상태) · 실제 포트(깨움 → 보냄 → 결과 · 끄기) · 중계 허용 목록. 가짜 fetch, 지어낸 값. 화면 그리기 시험은 inference.test.mjs 끝에 있다(부품 읽는 비용을 나누려고).
// 의존 없음:  node --test scripts/real-inference.test.mjs
import assert from "node:assert/strict"
import { existsSync, statSync } from "node:fs"
import { registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

import { ENGINE, datasetDetail, fakeFetch, modelDetail, modelRow, readyContract, registration, setEnv } from "./real-support.mjs"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")

// node 24 는 .ts 를 그대로 읽는다. 더하는 것은 「@/」 · 확장자 없는 경로뿐이다(이 파일은 화면 부품을 그리지 않는다).
registerHooks({
  resolve(spec, context, next) {
    let base = null
    if (spec.startsWith("@/")) base = join(root, spec.slice(2))
    else if (spec.startsWith(".") && context.parentURL?.startsWith("file:") && !context.parentURL.includes("node_modules"))
      base = resolve(dirname(fileURLToPath(context.parentURL)), spec)
    if (base)
      for (const c of [`${base}.ts`, join(base, "index.ts")])
        if (existsSync(c) && statSync(c).isFile()) return { url: pathToFileURL(c).href, shortCircuit: true }
    return next(spec, context)
  },
})

const load = (path) => import(pathToFileURL(join(root, path)).href)
const { realInference } = await load("lib/data-source/real/inference-page.ts")
const { realPort } = await load("lib/works/table-infer/real-port.ts")
const { inferencePort } = await load("lib/works/table-infer/port.ts")
const { runTable, sleepModel, idleView } = await load("lib/works/table-infer/run.ts")
const { prepareInput, initialRows, rowsToJsonText } = await load("lib/works/table-infer/fields.ts")
const { messageForError } = await load("lib/deploy-engine/messages.ts")

// ---- 읽기 ------------------------------------------------------------------

const version = (state, readiness = "ready", more = {}) => ({
  ai_model_version_id: 5,
  prepare: null,
  serving: { state, desired_state: state, error_code: null, changed_at: "2026-01-05T09:00:00+09:00" },
  readiness: readiness === null ? null : { state: readiness, missing: null, conflicts: null },
  review: null,
  ...more,
})
const pageRoutes = (over = {}) => ({
  "/catalog/models/5": modelDetail(),
  "/catalog/datasets/9": datasetDetail(),
  "/catalog/models?limit=200": { items: [modelRow()] },
  "/model-registrations/5": registration(),
  "/model-versions/5/input-contract": readyContract(),
  "/model-versions/5": version("off"),
  ...over,
})
async function read(routes, id = "reg-5") {
  setEnv()
  const f = fakeFetch(routes)
  try {
    return { r: await realInference(id), calls: f.calls }
  } finally {
    f.restore()
  }
}

test("읽기: 입력 명세는 엔진 응답 그대로, 보여 줄 값 · 저장해 둔 답 · 기준 입력은 null, 짝 번호는 카탈로그 짝에서", async () => {
  const { r } = await read(pageRoutes())
  assert.equal(r.state, "ok")
  const d = r.data
  assert.equal(d.entry.state, "ready")
  assert.equal(d.model.id, "reg-5")
  assert.equal(d.detailHref, "/models/reg-5")
  assert.equal(d.dataset.name, "시험 데이터 A")
  assert.equal(d.demo, null)
  assert.equal(d.table.replay, null)
  assert.equal(d.table.compositionId, 3)
  assert.deepEqual(d.table.spec.features, readyContract().features)
  assert.equal(d.table.spec.modality, "tabular")
  assert.deepEqual(d.table.extra, { baseline: null, answerCheck: false, expectedReadySeconds: null, stages: null, sampleCsv: null, note: null })
  assert.ok(d.models.some((m) => m.id === d.model.id), "다른 AI 고르기에 지금 모델이 들어 있다")
})

test("읽기: 판정이 ready 가 아니거나 명세가 준비 전이면 막고 까닭을 적는다 — 표 재료는 명세가 준비됐을 때만", async () => {
  const pending = (await read(pageRoutes({ "/model-versions/5": version("off", "pending") }))).r.data
  assert.equal(pending.entry.state, "no_contract")
  assert.match(pending.entry.detail, /추론 준비가 끝났다고 알려 주지 않았다/)
  assert.doesNotMatch(pending.entry.detail, /pending|ready/, "엔진 판정 낱말은 글에 없다")
  assert.equal(pending.table.spec.prepared, true)

  const notPrepared = (
    await read(pageRoutes({ "/model-versions/5/input-contract": { ...readyContract(), prepared: false, features: null }, "/model-versions/5": { prepare: { status: "running" } } }))
  ).r.data
  assert.equal(notPrepared.entry.state, "no_contract")
  assert.match(notPrepared.entry.detail, /진행 중/)
  assert.equal(notPrepared.table, null)

  const down = (await read(pageRoutes({ "/model-versions/5/input-contract": "throw" }))).r.data
  assert.equal(down.entry.state, "no_contract")
  assert.equal(down.table, null)
})

test("읽기: 없는 번호는 null 인 ok, 꼴이 아닌 번호는 서비스를 부르지 않고, 등록 서비스가 못 답하면 아직 없음", async () => {
  const none = await read(pageRoutes({ "/catalog/models/5": { status: 404, body: { error: { code: "registration.not_found", message: "x" } } } }))
  assert.deepEqual(none.r, { state: "ok", data: null })
  const bad = await read({}, "abc")
  assert.deepEqual(bad.r, { state: "ok", data: null })
  assert.equal(bad.calls.length, 0)
  const down = await read(pageRoutes({ "/catalog/models/5": { status: 503, body: {} } }))
  assert.deepEqual(down.r, { state: "unavailable" })
})

// ---- 실제 포트 ---------------------------------------------------------------

/** 중계(/api/deploy-engine/…)를 흉내 내는 가짜 fetch. 부른 순서 · 방법 · 머리글 · 몸통이 쌓인다. */
function relayNet(answer) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    const call = { method: init.method ?? "GET", path: String(url).replace("/api/deploy-engine/", ""), headers: Object.fromEntries(new Headers(init.headers ?? {}).entries()), body: init.body ?? null }
    calls.push(call)
    const r = (await answer(call)) ?? { status: 404, body: { error: { code: "not_found", message: "x" } } }
    return new Response(JSON.stringify(r.body), { status: r.status, headers: r.headers ?? {} })
  }
  return { calls, steps: () => calls.map((c) => `${c.method} ${c.path}`), restore: () => void (globalThis.fetch = original) }
}
/** 상태가 차례로 바뀌는 판 한 줄 + 나머지 길 */
const script = (states, rest = {}) => {
  const queue = [...states]
  const at = (state, n) => ({ state, desired_state: "on", changed_at: `2026-01-05T09:00:0${n}+09:00` })
  return ({ method, path, body }) => {
    if (path === "model-versions/5" && method === "GET") {
      const s = queue.length > 1 ? queue.shift() : queue[0]
      return { status: 200, body: { ai_model_version_id: 5, prepare: null, serving: at(s, states.indexOf(s)) } }
    }
    if (path === "model-versions/5/wake") return { status: 202, body: { ai_model_version_id: 5, state: "waking" } }
    return typeof rest === "function" ? rest({ method, path, body }) : rest[`${method} ${path}`]
  }
}
const features = [
  { name: "a", dtype: "float" },
  { name: "b", dtype: "int" },
]
const direct = () => {
  const p = prepareInput(features, null, { tab: "direct", rows: [{ a: "1.5", b: "2" }], jsonText: "[]", csv: null })
  assert.equal(p.ok, true)
  return p.input
}
const resultBody = (id, extra = {}) => ({ result_id: id, inference_job_id: null, input_row_count: 1, prediction_count: 1, predictions: [1.25], storage_object_id: null, execution_ms: 12, created_at: "2026-01-05T09:00:09Z", ...extra })
async function drive(port, input = direct()) {
  const seen = []
  await runTable(port, input, idleView, (v) => seen.push(v), () => false)
  return { seen, last: seen.at(-1) }
}
const mkPort = (over = {}) => {
  const paused = []
  return { paused, port: realPort({ versionId: 5, compositionId: 3, pause: async (s) => void paused.push(s), newKey: () => "k-1", ...over }) }
}

test("실행 차례: 꺼져 있으면 깨우고 → 켜질 때까지 묻고 → 보내고 → 결과를 읽는다", async () => {
  const net = relayNet(script(["off", "waking", "on"], { "POST model-versions/5/predict": { status: 200, body: { result_id: 11, predictions: [1.25] } }, "GET inference-results/11": { status: 200, body: resultBody(11) } }))
  try {
    const { port, paused } = mkPort()
    const { seen, last } = await drive(port)
    assert.deepEqual(net.steps(), ["GET model-versions/5", "POST model-versions/5/wake", "GET model-versions/5", "GET model-versions/5", "POST model-versions/5/predict", "GET inference-results/11"])
    assert.deepEqual([...new Set(seen.map((v) => v.phase))], ["waking", "sending", "done"])
    assert.deepEqual(last.steps.map((s) => s.state), ["off", "waking", "on"])
    assert.deepEqual(last.result.predictions, [1.25])
    assert.deepEqual(paused, [2], "켜지는 동안 한 번 쉬고 다시 묻는다")
  } finally {
    net.restore()
  }
})

test("단계 기록: 실제 포트의 시계로 단계마다 걸린 시간을 잰다 — 켜짐은 깨우기 요청부터, 쉰 시간 포함. 시계는 포트에만 있고 엔진은 지난 기록을 주지 않는다", async () => {
  const net = relayNet(script(["off", "waking", "on"], { "POST model-versions/5/predict": { status: 200, body: { result_id: 15, predictions: [1.25] } }, "GET inference-results/15": { status: 200, body: resultBody(15, { execution_ms: 41 }) } }))
  try {
    let t = 9_000
    const { port } = mkPort({ now: () => t, pause: async (s) => void (t += s * 1000) })
    const { seen, last } = await drive(port)
    // 시계는 쉴 때만 흐른다: 깨운 뒤 한 번 쉼(2초) → 켜짐 2.0초, 나머지 단계는 0ms
    assert.deepEqual(last.log.map((s) => `${s.id}:${s.status}:${s.took}`), ["check:done:0", "wake:done:0", "ready:done:2000", "send:done:0", "answer:done:0"])
    assert.equal(last.log.at(-1).note, "엔진 처리 41ms")
    assert.equal(last.finishedAt - last.startedAt, 2000)
    assert.ok(seen.some((v) => v.log.at(-1)?.id === "ready" && v.log.at(-1).status === "running"), "켜지는 동안 진행 중으로 보인다")
    const off = port.watch(() => {})
    assert.equal(typeof off, "function", "1초마다 부르기는 포트가 주고, 멈추는 길도 같이 준다")
    off()
  } finally {
    net.restore()
  }
  const live = mkPort().port
  const before = Date.now()
  assert.ok(live.now() >= before, "시계를 안 끼우면 실제 시각")
  let ticks = 0
  const stop = live.watch(() => void (ticks += 1))
  stop()
  assert.equal(ticks, 0, "멈추면 더 부르지 않는다")
})

test("보내는 몸통: {aas_composition_id, rows}, 숫자는 숫자로, 요청 열쇠 하나 — 이미 켜져 있으면 깨우지 않는다", async () => {
  const net = relayNet(script(["on"], { "POST model-versions/5/predict": { status: 200, body: { result_id: 12, predictions: [1.25] } }, "GET inference-results/12": { status: 200, body: resultBody(12) } }))
  try {
    await drive(mkPort().port)
    assert.equal(net.steps().some((s) => s.endsWith("/wake")), false)
    const sent = net.calls.find((c) => c.method === "POST")
    const body = JSON.parse(sent.body)
    assert.deepEqual(Object.keys(body), ["aas_composition_id", "rows"])
    assert.deepEqual(body, { aas_composition_id: 3, rows: [{ a: 1.5, b: 2 }] })
    assert.deepEqual(body.rows.map((r) => [typeof r.a, typeof r.b]), [["number", "number"]])
    assert.equal(sent.headers["content-type"], "application/json")
    assert.equal(sent.headers["idempotency-key"], "k-1")
  } finally {
    net.restore()
  }
})

test("큰 추론: 잡 번호를 받으면 잡을 묻고, 끝나면 잡의 결과 번호로 결과 본문을 읽는다", async () => {
  let jobAsks = 0
  const net = relayNet(
    script(["on"], ({ path }) => {
      if (path === "model-versions/5/predict") return { status: 202, body: { job_id: 21, kind: "batch", status: "queued" } }
      if (path === "inference-jobs/21") return { status: 200, body: { job_id: 21, status: ++jobAsks === 1 ? "running" : "succeeded", processed: jobAsks, total: 2 } }
      if (path === "inference-jobs/21/result") return { status: 200, body: { result_id: 31 } }
      if (path === "inference-results/31") return { status: 200, body: resultBody(31, { inference_job_id: 21 }) }
      return undefined
    }),
  )
  try {
    const { seen, last } = await drive(mkPort().port)
    assert.deepEqual(net.steps().filter((s) => !s.includes("/logs")).slice(-5), ["POST model-versions/5/predict", "GET inference-jobs/21", "GET inference-jobs/21", "GET inference-jobs/21/result", "GET inference-results/31"])
    assert.ok(seen.some((v) => v.phase === "job"))
    assert.equal(last.phase, "done")
    assert.equal(last.result.result_id, 31)
  } finally {
    net.restore()
  }
})

test("끄기: 끄라고 보낸 뒤 상태를 다시 읽어 기록에 한 줄을 더한다", async () => {
  const net = relayNet(
    ({ method, path }) =>
      path === "model-versions/5/sleep" ? { status: 202, body: { ai_model_version_id: 5, state: "sleeping" } } : path === "model-versions/5" ? { status: 200, body: { ai_model_version_id: 5, prepare: null, serving: { state: "off", desired_state: "off", changed_at: "2026-01-05T10:00:00+09:00" } } } : undefined,
  )
  try {
    const view = await sleepModel(mkPort().port, { ...idleView, serving: "on", steps: [{ state: "on", at: "2026-01-05T09:00:44+09:00", errorCode: null }] })
    assert.deepEqual(net.steps(), ["POST model-versions/5/sleep", "GET model-versions/5"])
    assert.equal(view.serving, "off")
    assert.deepEqual(view.steps.map((s) => s.state), ["on", "off"])
    assert.equal(view.error, null)
  } finally {
    net.restore()
  }
})

test("오류는 엔진 코드 그대로: 엔진 문구가 있으면 그 문구, 없으면 코드로 고른 우리말 — 그리고 503 은 기다렸다 다시 묻는다", async () => {
  const withMessage = relayNet(script(["on"], { "POST model-versions/5/predict": { status: 422, body: { error: { code: "inference.input_rejected", message: "지어낸 칸 오류", retryable: false } } } }))
  try {
    const { port } = mkPort()
    const sent = await port.send(direct())
    assert.equal(sent.kind, "error")
    assert.equal(sent.code, "inference.input_rejected")
    assert.equal(sent.status, 422)
    assert.equal(sent.message, messageForError("inference.input_rejected", 422))
    assert.equal(sent.deMessage, "지어낸 칸 오류")
    const { last } = await drive(port)
    assert.equal(last.phase, "failed")
    assert.equal(last.error, "지어낸 칸 오류")
    assert.equal(last.result, null)
  } finally {
    withMessage.restore()
  }

  const bare = relayNet(script(["on"], { "POST model-versions/5/predict": { status: 429, body: { error: { code: "inference.user_job_active" } } } }))
  try {
    const { last } = await drive(mkPort().port)
    assert.equal(last.error, messageForError("inference.user_job_active", 429))
  } finally {
    bare.restore()
  }

  let wakes = 0
  const rest = script(["off", "on"], { "POST model-versions/5/predict": { status: 200, body: { result_id: 13, predictions: [1.25] } }, "GET inference-results/13": { status: 200, body: resultBody(13) } })
  const busy = relayNet((c) => {
    if (c.path === "model-versions/5/wake") return ++wakes === 1 ? { status: 503, body: { error: { code: "serving.cooling_down", message: "x" } }, headers: { "Retry-After": "7" } } : { status: 202, body: { ai_model_version_id: 5, state: "waking" } }
    return rest(c)
  })
  try {
    const { port, paused } = mkPort()
    const { last } = await drive(port)
    assert.equal(last.phase, "done")
    assert.equal(paused[0], 7, "엔진이 알려 준 초만큼 기다린다")
    assert.equal(wakes, 2)
  } finally {
    busy.restore()
  }
})

test("같은 흐름 시험이 견본 포트와 실제 포트에서 같은 차례를 낸다", async () => {
  const { sample } = await load("lib/data-source/sample.ts")
  const { table } = (await sample.inference("table-sample-full")).data
  const input = { rows: table.extra.baseline.rows, outOfRange: [], file: null, answers: null, bytes: 2, route: "online" }
  const replay = await drive(inferencePort("sample", table), input)

  const net = relayNet(script(["off", "waking", "on"], { "POST model-versions/5/predict": { status: 200, body: { result_id: 14, predictions: [1.25] } }, "GET inference-results/14": { status: 200, body: resultBody(14) } }))
  try {
    const real = await drive(mkPort().port, input)
    const shape = (run) => [[...new Set(run.seen.map((v) => v.phase))], run.last.steps.map((s) => s.state), run.last.phase]
    assert.deepEqual(shape(real), shape(replay))
  } finally {
    net.restore()
  }
})

// ---- 출처에 맞는 포트 · 화면 -----------------------------------------------------

test("포트 고르기: 견본은 저장해 둔 답(없으면 연결 없음), 실제는 짝 번호가 있을 때만 — 견본 쪽은 엔진을 부르지 않는다", async () => {
  const { sample } = await load("lib/data-source/sample.ts")
  const { table } = (await sample.inference("table-sample-full")).data
  const net = relayNet(() => ({ status: 200, body: { ai_model_version_id: 1, prepare: null, serving: { state: "off", desired_state: "off", changed_at: null } } }))
  try {
    const sampled = inferencePort("sample", table)
    assert.equal((await sampled.serving()).kind, "ok")
    assert.equal(net.calls.length, 0)
    assert.equal(inferencePort("sample", { ...table, replay: null }), null)
    assert.equal(inferencePort("real", table), null, "견본 표에는 짝 번호가 없다")
    const real = inferencePort("real", { ...table, replay: null, compositionId: 3 })
    await real.serving()
    assert.deepEqual(net.steps(), [`GET model-versions/${table.spec.ai_model_version_id}`])
  } finally {
    net.restore()
  }
})

// ---- 중계 ------------------------------------------------------------------

test("중계: 허용 목록 밖 경로 · 방법은 엔진을 부르지 않고 거절하고, 허용 경로는 서버가 정한 행위자로만 넘긴다", async () => {
  const route = await load("app/api/deploy-engine/[...path]/route.ts")
  const call = (method, path, init = {}) => route[method](new Request(`http://screen.test/api/deploy-engine/${path}`, { method, ...init }), { params: Promise.resolve({ path: path.split("/") }) })
  setEnv()
  const f = fakeFetch({ "/model-versions/5/wake": { status: 202, body: { ai_model_version_id: 5, state: "waking" } } })
  try {
    for (const [method, path] of [["GET", "admin/jobs"], ["GET", "model-versions/5/predict"], ["POST", "model-versions/5/wake/extra"], ["POST", "model-versions/abc/wake"], ["POST", "healthz"], ["GET", "model-versions/5/../train-runs"]]) {
      const res = await call(method, path)
      assert.equal(res.status, 404, `${method} ${path}`)
      assert.equal((await res.json()).error.code, "relay.not_allowed")
    }
    assert.equal(f.calls.length, 0, "거절한 요청은 엔진까지 가지 않는다")

    const res = await call("POST", "model-versions/5/wake", { headers: { "x-actor-user-id": "99", "idempotency-key": "k-9", "x-unlisted": "1" } })
    assert.equal(res.status, 202)
    assert.deepEqual(await res.json(), { ai_model_version_id: 5, state: "waking" })
    assert.equal(f.calls.length, 1)
    assert.equal(f.calls[0].url, `${ENGINE}/model-versions/5/wake`)
    assert.equal(f.calls[0].headers["x-actor-user-id"], "7", "브라우저가 보낸 행위자 머리글은 넘기지 않는다")
    assert.equal(f.calls[0].headers["idempotency-key"], "k-9")
    assert.equal(f.calls[0].headers["x-unlisted"], undefined)
  } finally {
    f.restore()
  }
})
