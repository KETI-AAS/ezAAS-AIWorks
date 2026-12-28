// 학습 — 실제 출처: 읽기(학습 화면 · 학습 기록) · 실제 포트(시작 · 상태 · 출력 줄 · 취소) · 포트 고르기 · 중계 허용 목록. 가짜 fetch, 지어낸 값.
// 화면 그리기 시험은 training.test.mjs 에 있다. 이 파일은 부품을 그리지 않는다.
// 의존 없음:  node --test scripts/real-training.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

import { ENGINE, datasetRow, fakeFetch, modelRow, setEnv } from "./real-support.mjs"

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
const { realTraining, realTrainRun } = await load("lib/data-source/real/training.ts")
const { realTrainPort } = await load("lib/training/real-port.ts")
const { trainPort } = await load("lib/works/train/port.ts")
const { replayPort } = await load("lib/works/train/replay.ts")
const { messageForError } = await load("lib/deploy-engine/messages.ts")
const { sample } = await load("lib/data-source/sample.ts")

// ---- 지어낸 재료 ------------------------------------------------------------

const unavailable = { state: "unavailable" }
const contract = (v, over = {}) => ({
  ai_model_version_id: v, trainable: true, reason: null, algorithm: "algo-x", framework: "fw-x", problem_type: "regression",
  features: [{ name: "a", dtype: "float", unit: null, train_min: null, train_max: null, allowed_values: null, is_required: true }],
  target: { name: "t", dtype: "float", labels: null }, params: [{ name: "iterations", type: "int", default: 500, minimum: 10, maximum: 5000 }],
  provenance: null, metadata_form: { extra: 1 }, ...over,
})
const ready = (id, over = {}) => ({ ai_ready_dataset_id: id, dataset_build_id: 3, build_ai_model_version_id: 5, name: `준비 데이터 ${id}`, version: "1", format: "csv", record_count: 80, column_count: 4, size_bytes: 2048, created_at: "2026-01-05T09:00:00+09:00", ...over })
const algorithms = { algorithms: [], metrics: { regression: [{ name: "rmse", higher_is_better: false }, { name: "r2", higher_is_better: true }] }, split_methods: ["random"] }
const m5 = modelRow({ hyperparameters: [{ name: "iterations", value: "300" }] })
const m6 = modelRow({ ai_model_id: 2, first_version_id: 6, name: "시험 모델 나", latest_version: { ai_model_version_id: 6, version: "v1", created_at: "2026-01-02T03:04:05+00:00" }, pair: { aas_composition_id: 4, aas_identifier: null, aas_version_label: null } })
const m7 = modelRow({ ai_model_id: 3, first_version_id: 7, name: "시험 모델 다", latest_version: { ai_model_version_id: 7, version: "v1", created_at: "2026-01-02T03:04:05+00:00" }, pair: null })

const listRoutes = (models, extra = {}) => ({
  "/catalog/models?limit=200": { items: models },
  "/catalog/datasets?limit=200": { items: [datasetRow()] },
  "/train-algorithms": algorithms,
  ...extra,
})

async function withFetch(routes, fn) {
  setEnv()
  const f = fakeFetch(routes)
  try {
    return { r: await fn(), calls: f.calls.map((c) => ({ ...c, url: c.url.replace("http://registry.test", "").replace(ENGINE, "") })) }
  } finally {
    f.restore()
  }
}

// ---- 읽기: 학습 화면 ---------------------------------------------------------

test("학습 화면: 학습 계약을 읽은 모델만 싣고, 칸은 응답에서 옮기고 출처 없는 칸은 비운다", async () => {
  const { r, calls } = await withFetch(
    listRoutes([m5, m6], {
      "/model-versions/5/train-contract": contract(5),
      "/model-versions/6/train-contract": { status: 404, body: { error: { code: "model_version.not_found", message: "x" } } },
      "/ai-ready-datasets?ai_model_version_id=5&limit=200": { items: [ready(7), { name: "번호 없는 줄" }], next_before: null },
      "/ai-ready-datasets?ai_model_version_id=6&limit=200": { items: [], next_before: null },
    }),
    () => realTraining(),
  )
  assert.equal(r.state, "ok")
  const d = r.data
  assert.deepEqual(d.models.map((m) => m.id), ["reg-5"], "학습 계약을 못 읽은 모델은 뺀다")
  assert.deepEqual(d.datasets.map((x) => x.id), ["regd-9"])
  const info = d.info["reg-5"]
  assert.equal(info.aasCompositionId, 3)
  assert.equal(info.contract.algorithm, "algo-x")
  assert.deepEqual(info.contract.metadata_form, { extra: 1 }, "엔진이 더 준 칸도 그대로")
  assert.deepEqual(info.datasets.map((x) => [x.ai_ready_dataset_id, x.name, x.record_count]), [[7, "준비 데이터 7", 80]], "번호 없는 줄은 버린다")
  assert.deepEqual(info.metrics, [{ name: "rmse", higher_is_better: false }, { name: "r2", higher_is_better: true }])
  assert.deepEqual(info.aasParams, { iterations: "300" })
  assert.equal(d.defaultModelId, "reg-5")
  // 출처 없는 칸은 비운다
  assert.deepEqual([d.replay, d.nextVersions, d.exampleRunId], [{}, {}, null])
  assert.ok(calls.every((c) => c.headers["x-actor-user-id"] === "7" || c.url.startsWith("/catalog")), "엔진 부름에는 서버가 정한 행위자")
  assert.ok(calls.some((c) => c.url === "/model-versions/5/train-contract"))
})

test("학습 화면: 나누는 방식은 엔진 알고리즘 목록의 split_methods 를 그대로 싣고, 못 읽으면 빈 목록", async () => {
  const one = (extra) => withFetch(
    listRoutes([m5], { "/model-versions/5/train-contract": contract(5), "/ai-ready-datasets?ai_model_version_id=5&limit=200": { items: [ready(7)], next_before: null }, ...extra }),
    () => realTraining(),
  )
  const both = await one({ "/train-algorithms": { ...algorithms, split_methods: ["random", "time_based", 3] } })
  assert.deepEqual(both.r.data.info["reg-5"].splitMethods, ["random", "time_based"], "글이 아닌 줄은 버린다")
  const none = await one({ "/train-algorithms": { status: 500, body: { error: { code: "x", message: "x" } } } })
  assert.deepEqual(none.r.data.info["reg-5"].splitMethods, [])
})

test("학습 화면: 짝이 없는 모델은 뺀다 · 기본 모델은 학습할 수 있는 첫 모델, 없으면 첫 모델", async () => {
  const routes = (trainable5) => listRoutes([m5, m6, m7], {
    "/model-versions/5/train-contract": contract(5, trainable5 ? {} : { trainable: false, reason: "not_tabular" }),
    "/model-versions/6/train-contract": contract(6),
    "/model-versions/7/train-contract": contract(7),
  })
  const both = (await withFetch(routes(false), () => realTraining())).r
  assert.deepEqual(both.data.models.map((m) => m.id), ["reg-5", "reg-6"], "짝 번호가 없으면 본문을 만들 수 없어 뺀다")
  assert.equal(both.data.info["reg-5"].contract.reason, "not_tabular")
  assert.equal(both.data.defaultModelId, "reg-6")
  const first = (await withFetch(routes(true), () => realTraining())).r
  assert.equal(first.data.defaultModelId, "reg-5")
  const none = (await withFetch(listRoutes([m5], { "/model-versions/5/train-contract": contract(5, { trainable: false, reason: "not_tabular" }) }), () => realTraining())).r
  assert.equal(none.data.defaultModelId, "reg-5")
  // 지표 · 쓸 데이터셋을 못 읽어도 모델은 남는다 — 빈 목록일 뿐 지어내지 않는다
  const bare = (await withFetch({ "/catalog/models?limit=200": { items: [m5] }, "/catalog/datasets?limit=200": { items: [] }, "/model-versions/5/train-contract": contract(5) }, () => realTraining())).r
  assert.deepEqual([bare.data.info["reg-5"].metrics, bare.data.info["reg-5"].datasets], [[], []])
})

test("학습 화면: 등록 서비스가 못 답하거나 읽을 수 있는 모델이 하나도 없으면 아직 없음", async () => {
  const down = (await withFetch({ ...listRoutes([m5]), "/catalog/models?limit=200": "throw", "/model-versions/5/train-contract": contract(5) }, () => realTraining())).r
  assert.deepEqual(down, unavailable)
  const noContract = (await withFetch(listRoutes([m5]), () => realTraining())).r
  assert.deepEqual(noContract, unavailable)
  const engineDown = (await withFetch({ ...listRoutes([m5]), "/model-versions/5/train-contract": "throw", "/train-algorithms": "throw" }, () => realTraining())).r
  assert.deepEqual(engineDown, unavailable)
  const empty = (await withFetch(listRoutes([]), () => realTraining())).r
  assert.deepEqual(empty, unavailable)
})

// ---- 읽기: 학습 기록 ---------------------------------------------------------

const job = (status, over = {}) => ({ job_id: 21, kind: "train", status, processed: 120, total: 300, error: null, provenance: null, ...over })
const line = (seq, text, over = {}) => ({ seq, at: "2026-01-05T09:00:01Z", attempt: 1, origin: "program", text, ...over })
const page = (lines, over = {}) => ({ lines, truncated: false, dropped_lines: 0, next_after: lines.at(-1)?.seq ?? 0, more: false, finished: false, expired: false, ...over })
const report = (over = {}) => ({ run: { train_run_id: 21, ai_ready_dataset_id: 7, created_by_app_user_id: 1 }, recipe: { algorithm: "algo-x", problem_type: "regression" }, result: { validation_verdict: "not_set", metrics: { rmse: 0.5 } }, model_file: null, events: [], container: null, log: null, ...over })
const runRoutes = (over = {}) => ({
  "/train-runs/21": { status: 200, body: job("succeeded") }, // 잡 본문에 status 칸이 있어 가짜 응답 꼴로 한 번 싸 준다
  "/train-runs/21/logs?after=0&limit=2000": page([line(1, "첫 줄"), line(2, "둘째 줄")]),
  "/train-runs/21/report": report(),
  "/ai-ready-datasets?limit=200": { items: [ready(3), ready(7)], next_before: null },
  ...over,
})

test("학습 기록: 잡 · 출력 줄 · 보고를 묶고, 데이터셋 이름은 보고의 번호로 찾는다. 출처 없는 칸은 null", async () => {
  const { r } = await withFetch(runRoutes(), () => realTrainRun("21"))
  assert.equal(r.state, "ok")
  const s = r.data.snapshot
  assert.equal(s.jobId, 21)
  assert.equal(s.job.status, "succeeded")
  assert.deepEqual(s.logs, ["첫 줄", "둘째 줄"])
  assert.equal(s.report.result.validation_verdict, "not_set")
  assert.equal(s.datasetName, "준비 데이터 7")
  assert.deepEqual([s.trainRows, s.testRows, s.createdBy, s.note], [null, null, null, null])
})

test("학습 기록: 꼴이 아닌 번호는 엔진을 부르지 않고, 없는 번호는 null 인 ok, 엔진이 못 답하면 아직 없음 — 일부만 못 읽으면 그 칸만 null", async () => {
  for (const bad of ["abc", "0", "-3", "1.5", "012x"]) {
    const x = await withFetch(runRoutes(), () => realTrainRun(bad))
    assert.deepEqual(x.r, { state: "ok", data: null }, bad)
    assert.equal(x.calls.length, 0, bad)
  }
  assert.deepEqual((await withFetch(runRoutes({ "/train-runs/21": { status: 404, body: { error: { code: "job.not_found", message: "x" } } } }), () => realTrainRun("21"))).r, { state: "ok", data: null })
  assert.deepEqual((await withFetch(runRoutes({ "/train-runs/21": { status: 503, body: {} } }), () => realTrainRun("21"))).r, unavailable)
  assert.deepEqual((await withFetch(runRoutes({ "/train-runs/21": "throw" }), () => realTrainRun("21"))).r, unavailable)
  const partial = (await withFetch(runRoutes({ "/train-runs/21/logs?after=0&limit=2000": { status: 500, body: {} }, "/train-runs/21/report": { status: 404, body: {} } }), () => realTrainRun("21"))).r
  assert.equal(partial.state, "ok")
  assert.deepEqual([partial.data.snapshot.logs, partial.data.snapshot.report, partial.data.snapshot.datasetName], [null, null, null])
  const unknownDataset = (await withFetch(runRoutes({ "/ai-ready-datasets?limit=200": { items: [ready(3)], next_before: null } }), () => realTrainRun("21"))).r
  assert.equal(unknownDataset.data.snapshot.datasetName, null)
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

/** 엔진 쪽 학습 한 건: 상태가 차례로 바뀌고, 출력 줄이 쌓인다. */
function engineRun(statuses, extra = {}) {
  const queue = [...statuses]
  const all = [line(1, "데이터를 나눴어요"), line(2, "반복 120 / 300"), line(3, "반복 300 / 300")]
  let shown = 0
  return (c) => {
    if (c.method === "POST" && c.path === "train-runs") return { status: 202, body: { job_id: 21, kind: "train", status: "queued" } }
    if (c.method === "POST" && c.path === "train-runs/21/cancel") return { status: 202, body: { job_id: 21, kind: "train", status: "running" } }
    if (c.path === "train-runs/21") return { status: 200, body: job(queue.length > 1 ? queue.shift() : queue[0]) }
    if (c.path.startsWith("train-runs/21/logs")) {
      const after = Number(new URL(`http://x/${c.path}`).searchParams.get("after"))
      shown = Math.min(shown + 1, all.length)
      return { status: 200, body: page(all.slice(0, shown).filter((l) => l.seq > after), { next_after: shown }) }
    }
    if (c.path === "train-runs/21/report") return { status: 200, body: report() }
    return extra[`${c.method} ${c.path}`]
  }
}

const body = { aas_composition_id: 3, ai_model_version_id: 5, ai_ready_dataset_id: 7, algorithm: "algo-x", hyperparameters: {}, target_name: "t", problem_type: "regression", split: { method: "random", train_ratio: 0.7, valid_ratio: 0.1, test_ratio: 0.2, random_seed: 42 }, requested_gpus: 0, validation: null }
const mkPort = (over = {}) => {
  const paused = []
  return { paused, port: realTrainPort({ body, datasetName: "고른 데이터셋", pause: async (s) => void paused.push(s), newKey: () => "k-1", ...over }) }
}
/** 화면과 같은 차례: 시작 → (쉬고) 읽기를 끝날 때까지. 견본 포트는 쉬는 법이 없어 읽기를 사람이 누르는 셈으로 이어 부른다. */
async function drive(port) {
  const seen = []
  const first = await port.start()
  assert.equal(first.kind, "ok")
  seen.push(first.data)
  while (!["succeeded", "failed", "canceled"].includes(seen.at(-1).job.status) && seen.length < 20) {
    if (port.pause) await port.pause()
    const next = await port.read()
    assert.equal(next.kind, "ok")
    seen.push(next.data)
  }
  return seen
}

test("실제 포트: 시작은 요청 열쇠를 붙여 {본문} 을 한 번 보내고, 끝날 때까지 쉬며 읽고, 끝나면 보고를 읽는다", async () => {
  const net = relayNet(engineRun(["queued", "running", "running", "succeeded"]))
  try {
    const { port, paused } = mkPort()
    const seen = await drive(port)
    assert.deepEqual(seen.map((s) => s.job.status), ["queued", "queued", "running", "running", "succeeded"])
    const sent = net.calls[0]
    assert.deepEqual([sent.method, sent.path, sent.headers["idempotency-key"], sent.headers["content-type"]], ["POST", "train-runs", "k-1", "application/json"])
    assert.deepEqual(JSON.parse(sent.body), body)
    assert.equal(net.calls.filter((c) => c.method === "POST").length, 1, "시작은 한 번")
    assert.deepEqual(net.steps().filter((s) => /^GET train-runs\/21(\/report)?$/.test(s)), ["GET train-runs/21", "GET train-runs/21", "GET train-runs/21", "GET train-runs/21", "GET train-runs/21/report"])
    assert.equal(seen.at(-1).report.run.train_run_id, 21)
    assert.equal(seen[0].report, null, "끝나기 전에는 보고를 읽지 않는다")
    assert.equal(seen.every((s) => s.datasetName === "고른 데이터셋"), true)
    assert.equal(paused.length, 4, "읽기마다 앞서 한 번 쉰다")
    assert.deepEqual([seen[0].trainRows, seen[0].testRows, seen[0].createdBy], [null, null, null])
  } finally {
    net.restore()
  }
})

test("같은 흐름 시험이 견본 포트와 실제 포트에서 같은 차례를 낸다 — 시작 · 읽기 · 읽기 · 읽기 · 끝", async () => {
  const replay = (await sample.training()).data.replay["table-sample-full"]
  const fromSample = await drive(replayPort(replay, "고른 데이터셋"))
  const net = relayNet(engineRun(["queued", "running", "running", "succeeded"]))
  try {
    const fromReal = await drive(mkPort().port)
    const shape = (run) => run.map((s) => s.job.status).filter((v, i, all) => i === 0 || v !== all[i - 1])
    assert.deepEqual(shape(fromReal), shape(fromSample), "상태가 지나가는 차례")
    assert.deepEqual(Object.keys(fromReal[0]).sort(), Object.keys(fromSample[0]).sort(), "같은 칸 이름")
    assert.equal(replayPort(replay, null).pause, undefined, "견본은 스스로 다시 읽지 않는다")
    assert.equal(typeof mkPort().port.pause, "function")
  } finally {
    net.restore()
  }
})

test("출력 줄은 이어 붙인다: 받은 순번은 다시 넣지 않고, 쪽이 더 있으면 이어 받고, 읽다 실패해도 지금까지 받은 줄은 남는다", async () => {
  let logAsks = 0
  const net = relayNet((c) => {
    if (c.method === "POST") return { status: 202, body: { job_id: 21, kind: "train", status: "queued" } }
    if (c.path === "train-runs/21") return { status: 200, body: job("running") }
    if (c.path.startsWith("train-runs/21/logs")) {
      logAsks++
      if (logAsks === 1) return { status: 200, body: page([line(1, "하나"), line(2, "둘")], { more: true, next_after: 2 }) }
      if (logAsks === 2) return { status: 200, body: page([line(1, "하나 다시"), line(3, "셋")], { next_after: 3 }) }
      if (logAsks === 3) return { status: 503, body: { error: { code: "request.invalid", message: "x" } } }
      return { status: 200, body: page([line(4, "넷")], { next_after: 4 }) }
    }
    return undefined
  })
  try {
    const { port } = mkPort()
    await port.start()
    const first = await port.read()
    assert.deepEqual(first.data.logs, ["하나", "둘", "셋"], "쪽이 더 있으면 이어 받고, 이미 받은 순번(1)은 다시 넣지 않는다")
    const second = await port.read()
    assert.equal(second.kind, "ok", "줄을 못 읽어도 상태 읽기는 막지 않는다")
    assert.deepEqual(second.data.logs, ["하나", "둘", "셋"])
    const third = await port.read()
    assert.deepEqual(third.data.logs, ["하나", "둘", "셋", "넷"])
    assert.deepEqual(net.steps().filter((s) => s.includes("/logs")), [
      "GET train-runs/21/logs?after=0&limit=2000",
      "GET train-runs/21/logs?after=2&limit=2000",
      "GET train-runs/21/logs?after=3&limit=2000",
      "GET train-runs/21/logs?after=3&limit=2000",
    ])
  } finally {
    net.restore()
  }
})

test("취소는 한 번만 보낸다: 못 보냈으면 그 답을 그대로 주고 다시 보낼 수 있고, 보낸 뒤에는 몇 번을 눌러도 요청은 늘지 않으며 상태를 읽어 돌려준다", async () => {
  let cancels = 0
  const rest = engineRun(["running", "canceled"])
  const net = relayNet((c) => {
    if (c.method === "POST" && c.path === "train-runs/21/cancel") {
      cancels++
      return cancels === 1 ? { status: 503, body: { error: { code: "relay.deploy_engine_unreachable", message: "x" } } } : { status: 202, body: { job_id: 21, kind: "train", status: "running" } }
    }
    return rest(c)
  })
  try {
    const { port } = mkPort()
    await port.start()
    const failed = await port.cancel()
    assert.deepEqual([failed.kind, failed.code], ["wait", "relay.deploy_engine_unreachable"])
    assert.equal(net.calls.some((c) => c.path === "train-runs/21"), false, "못 보냈으면 상태를 읽지 않는다")
    const sent = await port.cancel()
    assert.equal(sent.kind, "ok")
    assert.equal(sent.data.job.status, "running", "멈췄다는 답이 올 때까지는 멈췄다고 하지 않는다")
    const again = await port.cancel()
    assert.equal(again.data.job.status, "canceled")
    assert.equal(cancels, 2, "실패 한 번 + 성공 한 번 — 세 번째 누름은 보내지 않는다")
  } finally {
    net.restore()
  }
})

test("오류는 엔진 코드 그대로: 시작 거절 · 기다리라는 답 · 연결 끊김 · 읽기 오류가 코드와 우리말 글로 화면까지 가고, 거절된 시작은 읽기를 부르지 않는다", async () => {
  const refused = relayNet(() => ({ status: 422, body: { error: { code: "training.bad_input", message: "지어낸 입력 오류", retryable: false } } }))
  try {
    const r = await mkPort().port.start()
    assert.equal(r.kind, "error")
    assert.deepEqual([r.status, r.code, r.message, r.deMessage], [422, "training.bad_input", messageForError("training.bad_input", 422), "지어낸 입력 오류"])
    assert.equal(refused.calls.length, 1)
  } finally {
    refused.restore()
  }
  const busy = relayNet(() => ({ status: 503, body: { error: { code: "training.storage_unavailable", message: "x" } }, headers: { "Retry-After": "7" } }))
  try {
    const r = await mkPort().port.start()
    assert.deepEqual([r.kind, r.retryAfterSeconds, r.code], ["wait", 7, "training.storage_unavailable"])
  } finally {
    busy.restore()
  }
  const gone = relayNet(() => {
    throw new Error("x")
  })
  try {
    const r = await mkPort().port.start()
    assert.deepEqual([r.kind, r.code], ["wait", "relay.deploy_engine_unreachable"])
  } finally {
    gone.restore()
  }
  // 읽기 오류도 그대로 올라온다 · 시작 전에 읽거나 멈추면 「시작하지 않았다」
  const net = relayNet((c) => (c.method === "POST" ? { status: 202, body: { job_id: 21, kind: "train", status: "queued" } } : { status: 404, body: { error: { code: "job.not_found", message: "x" } } }))
  try {
    const { port } = mkPort()
    assert.equal((await port.read()).code, "train.not_started")
    assert.equal((await port.cancel()).code, "train.not_started")
    assert.equal(net.calls.length, 0)
    await port.start()
    const read = await port.read()
    assert.deepEqual([read.kind, read.status, read.code], ["error", 404, "job.not_found"])
  } finally {
    net.restore()
  }
  // 엔진이 번호를 주지 않으면 지어내지 않고 오류
  const odd = relayNet(() => ({ status: 202, body: { kind: "train", status: "queued" } }))
  try {
    assert.equal((await mkPort().port.start()).code, "train.bad_answer")
  } finally {
    odd.restore()
  }
})

test("포트 고르기: 견본은 저장해 둔 기록(없으면 연결 없음), 실제는 요청 본문이 있을 때만 — 견본 쪽은 엔진을 부르지 않는다", async () => {
  const replay = (await sample.training()).data.replay["table-sample-full"]
  const net = relayNet(() => ({ status: 202, body: { job_id: 21, kind: "train", status: "queued" } }))
  try {
    const sampled = trainPort("sample", { replay, body, datasetName: "고른 데이터셋" })
    assert.equal((await sampled.start()).data.job.status, "queued")
    assert.equal(net.calls.length, 0)
    assert.equal(trainPort("sample", { replay: null, body, datasetName: null }), null)
    assert.equal(trainPort("real", { replay, body: null, datasetName: null }), null)
    const real = trainPort("real", { replay: null, body, datasetName: null })
    await real.start()
    assert.deepEqual(net.steps(), ["POST train-runs"])
  } finally {
    net.restore()
  }
})

// ---- 중계 ------------------------------------------------------------------

test("중계: 학습 길(시작 · 상태 · 출력 줄 · 보고 · 취소 · 데이터셋 · 알고리즘)은 서버가 정한 행위자로 넘기고, 그 밖의 학습 길은 엔진을 부르지 않고 거절한다", async () => {
  const route = await load("app/api/deploy-engine/[...path]/route.ts")
  const call = (method, path, init = {}) => route[method.toUpperCase() === "GET" ? "GET" : "POST"](new Request(`http://screen.test/api/deploy-engine/${path}`, { method, ...init }), { params: Promise.resolve({ path: path.split("?")[0].split("/") }) })
  setEnv()
  const allowed = {
    "POST train-runs": "/train-runs",
    "GET train-runs/21": "/train-runs/21",
    "GET train-runs/21/logs?after=0&limit=2000": "/train-runs/21/logs?after=0&limit=2000",
    "GET train-runs/21/report": "/train-runs/21/report",
    "POST train-runs/21/cancel": "/train-runs/21/cancel",
    "GET ai-ready-datasets?limit=200": "/ai-ready-datasets?limit=200",
    "GET train-algorithms": "/train-algorithms",
    "GET model-versions/5/train-contract": "/model-versions/5/train-contract",
  }
  const f = fakeFetch(Object.fromEntries(Object.values(allowed).map((p) => [p, { status: 200, body: { ok: p } }])))
  try {
    for (const [key, upstream] of Object.entries(allowed)) {
      const [method, path] = key.split(" ")
      const res = await call(method, path, { headers: { "x-actor-user-id": "99", "idempotency-key": "k-9" }, ...(method === "POST" ? { body: "{}" } : {}) })
      assert.equal(res.status, 200, key)
      assert.deepEqual(await res.json(), { ok: upstream }, key)
    }
    assert.equal(f.calls.length, Object.keys(allowed).length)
    assert.ok(f.calls.every((c) => c.headers["x-actor-user-id"] === "7"), "브라우저가 보낸 행위자 머리글은 넘기지 않는다")
    assert.equal(f.calls[0].headers["idempotency-key"], "k-9", "시작의 요청 열쇠는 넘긴다")
    const before = f.calls.length
    for (const [method, path] of [["POST", "train-runs/21"], ["GET", "train-runs/abc"], ["POST", "train-runs/21/registration"], ["POST", "train-runs/21/produced-model-version"], ["GET", "train-runs"], ["POST", "train-runs/21/cancel/x"], ["GET", "train-runs/21/result"]]) {
      const res = await call(method, path)
      assert.equal(res.status, 404, `${method} ${path}`)
      assert.equal((await res.json()).error.code, "relay.not_allowed")
    }
    assert.equal(f.calls.length, before, "거절한 요청은 엔진까지 가지 않는다")
  } finally {
    f.restore()
  }
})

test("화면 코드는 환경 값을 읽지 않고, 타이머는 실제 포트 파일 하나에만 있다", () => {
  const read = (p) => readFileSync(join(root, p), "utf8")
  for (const p of ["components/works/training.tsx", "components/works/training-steps/train-step.tsx", "lib/works/train/port.ts", "lib/works/train/replay.ts"]) {
    assert.doesNotMatch(read(p), /process\.env|setTimeout|setInterval/, p)
  }
  assert.match(read("lib/training/real-port.ts"), /setTimeout/)
  assert.doesNotMatch(read("lib/training/real-port.ts"), /process\.env/)
  // 12-28 합침: /training/start 는 동료 학습 화면이다. 데이터 엔진 연결 여부는 서버가 정해 넘긴다.
  assert.match(read("app/training/start/page.tsx"), /<TrainingWorkbench [^>]*datasetEngineLive=\{datasetEngineLive\}/)
})
