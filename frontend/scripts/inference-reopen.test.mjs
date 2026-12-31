// 추론 화면 — 주소의 작업 번호로 다시 열기(읽기만) · 보낼 크기 판정. 가짜 fetch, 지어낸 값.
// 의존 없음:  node --test scripts/inference-reopen.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")

registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/link" || spec === "next/image") return next(`${spec}.js`, context)
    let base = null
    if (spec.startsWith("@/")) base = join(root, spec.slice(2))
    else if (spec.startsWith(".") && context.parentURL?.startsWith("file:") && !context.parentURL.includes("node_modules"))
      base = resolve(dirname(fileURLToPath(context.parentURL)), spec)
    if (base)
      for (const c of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")])
        if (existsSync(c) && statSync(c).isFile()) return { url: pathToFileURL(c).href, shortCircuit: true }
    return next(spec, context)
  },
  load(url, context, next) {
    if (url.startsWith("file:") && url.endsWith(".tsx")) {
      const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      })
      return { format: "module", source: outputText, shortCircuit: true }
    }
    return next(url, context)
  },
})

const load = (path) => import(pathToFileURL(join(root, path)).href)
const { jobIdOf, resumeJob, runTable, idleView } = await load("lib/works/table-infer/run.ts")
const { realPort } = await load("lib/works/table-infer/real-port.ts")
const { prepareInput } = await load("lib/works/table-infer/fields.ts")
const { predictBody, predictBodyBytes } = await load("lib/deploy-engine/predict-body.ts")

/** 중계를 흉내 내는 가짜 fetch 로 실제 포트를 만든다. routes 의 값이 배열이면 차례로 주고 마지막 것을 되풀이한다. */
function net(routes) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    const call = { method: init.method ?? "GET", path: String(url).replace("/api/deploy-engine/", "").split("?")[0], body: init.body ?? null }
    calls.push(call)
    let r = routes[`${call.method} ${call.path}`]
    if (Array.isArray(r)) r = r.length > 1 ? r.shift() : r[0]
    r ??= { status: 404, body: { error: { code: "not_found", message: "x" } } }
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 })
  }
  let clock = 0
  const port = realPort({ versionId: 5, compositionId: 3, pause: async () => {}, newKey: () => "k-1", now: () => (clock += 10), watch: () => () => {} })
  return { calls, port, restore: () => void (globalThis.fetch = original) }
}

const job = (status, more = {}) => ({ body: { job_id: 7, status, ...more } })
const result = (more = {}) => ({
  body: { result_id: 11, ai_model_version_id: 5, inference_job_id: 7, input_row_count: 2, prediction_count: 2, predictions: [1.25, 2.5], storage_object_id: null, execution_ms: 12, created_at: "", ...more },
})
const done = (more) => ({
  "GET inference-jobs/7": job("succeeded"),
  "GET inference-jobs/7/logs": { body: { lines: [], next_after: 0, more: false } },
  "GET inference-jobs/7/result": { body: { result_id: 11 } },
  "GET inference-results/11": result(more),
})

async function reopen(routes) {
  const n = net(routes)
  const seen = []
  try {
    await resumeJob(n.port, 7, 5, (v) => seen.push(v), () => false)
  } finally {
    n.restore()
  }
  // 다시 열기는 읽기만 한다 — 켜기 · 보내기(POST)도 서빙 상태 묻기도 없다.
  assert.deepEqual(n.calls.filter((c) => c.method !== "GET"), [])
  assert.equal(n.calls.some((c) => c.path.startsWith("model-versions/")), false)
  return { seen, last: seen.at(-1) }
}

test("주소의 job 은 양의 정수 글 하나일 때만 작업 번호다", () => {
  assert.equal(jobIdOf("7"), 7)
  for (const bad of [undefined, "", "0", "-1", "07", "1.5", "1e3", " 7", "abc", "99999999999999999999", ["7"], ["7", "8"]]) assert.equal(jobIdOf(bad), null, String(bad))
})

test("끝난 작업 다시 열기 — 결과를 읽어 보이고, 걸린 시간은 지어내지 않는다", async () => {
  const { last } = await reopen(done())
  assert.equal(last.phase, "done")
  assert.deepEqual(last.result.predictions, [1.25, 2.5])
  assert.equal(last.startedAt, null)
  assert.deepEqual(last.log, [])
})

test("도는 작업 다시 열기 — 진행을 보이며 끝까지 묻는다", async () => {
  const { seen, last } = await reopen({ ...done(), "GET inference-jobs/7": [job("queued"), job("running", { processed: 1, total: 2 }), job("succeeded", { processed: 2, total: 2 })] })
  assert.deepEqual([...new Set(seen.filter((v) => v.job).map((v) => v.job.status))], ["queued", "running", "succeeded"])
  assert.equal(last.phase, "done")
})

test("실패 · 취소 · 없는 작업(남의 작업도 404) · 결과 읽기 실패는 우리말 까닭을 보이고 결과가 없다", async () => {
  const cases = [
    [{ "GET inference-jobs/7": job("failed", { error: { code: "job.timed_out" } }) }, /작업이 제한 시간을 넘겼/],
    [{ "GET inference-jobs/7": job("canceled") }, /취소됐어요/],
    [{ "GET inference-jobs/7": { status: 404, body: { error: { code: "job.not_found", message: "x" } } } }, /작업을 찾을 수 없/],
    [{ ...done(), "GET inference-results/11": { status: 500, body: { error: { code: "engine.internal_error", message: "x" } } } }, /AI 엔진 안에서 오류/],
  ]
  for (const [routes, why] of cases) {
    const { last } = await reopen(routes)
    assert.equal(last.phase, "failed")
    assert.equal(last.result, null)
    assert.match(last.error, why)
  }
})

test("다른 판의 결과는 보이지 않고 그렇다고 말한다", async () => {
  const { seen, last } = await reopen(done({ ai_model_version_id: 6 }))
  assert.equal(last.phase, "failed")
  assert.equal(seen.some((v) => v.result), false)
  assert.equal(last.job, null)
  assert.match(last.error, /다른 버전의 모델/)
})

test("입력 없이 그리기 — 예측만 보이고 정답 비교가 없다 · 파일로만 남은 결과는 보일 수 없다고 말한다", async () => {
  const React = require("react")
  const { renderToStaticMarkup } = require("react-dom/server")
  const { TableResult } = await load("components/works/inference-table/result.tsx")
  const { resultCsv } = await load("lib/works/table-infer/result.ts")
  const draw = (body) => renderToStaticMarkup(React.createElement(TableResult, { fields: [{ name: "col_a", dtype: "float" }], input: null, result: body, check: null, fileName: "r.csv" })).replace(/<!-- -->/g, "")

  const html = draw(result().body)
  assert.match(html, /이 작업의 입력은 여기에 남아 있지 않아요/)
  assert.match(html, /aria-label="줄별 예측"/)
  assert.match(html, /결과 CSV 받기/)
  assert.doesNotMatch(html, /col_a|정답과 비교|넣은 값|보낸 줄/)
  assert.equal(resultCsv([], { rows: [], answers: null }, [1.25, 2.5]), "예측\r\n1.25\r\n2.5\r\n")

  const file = draw(result({ predictions: null, storage_object_id: 4 }).body)
  assert.match(file, /이 화면에 보일 수 없어요/)
  assert.doesNotMatch(file, /<table|결과 CSV 받기/)
})

// ---- 보낼 크기

/** 열 이름이 긴 지어낸 표. CSV 로는 작지만 줄마다 이름을 되풀이하는 JSON 몸통은 크다. */
const wide = Array.from({ length: 4 }, (_, i) => ({ name: `col_${i}_${"x".repeat(200)}`, dtype: "float" }))
const csvState = (count) => {
  const row = Object.fromEntries(wide.map((f) => [f.name, "1"]))
  const size = count * wide.length * 2
  return { tab: "csv", rows: [], csv: { name: "t.csv", size, file: new Blob([]), rows: Array(count).fill(row), ignored: [], missingRequired: [], problems: [], answers: null } }
}

test("CSV 는 25 MB 안인데 보낼 JSON 이 상한을 넘으면 보내기 전에 막는다(상한을 모르면 25,000,000)", () => {
  const state = csvState(30_000)
  assert.ok(state.csv.size < 25_000_000)
  const refused = prepareInput(wide, null, state, 3)
  assert.equal(refused.ok, false)
  assert.match(refused.reason, /보낼 크기가 2\d\.\d\d MB로 큰 추론 상한 25\.00 MB를 넘어요\. 줄을 줄이거나 나눠 주세요\./)
  assert.equal(prepareInput(wide, { job_max_input_bytes: 27_000_000 }, state, 3).ok, true, "엔진이 준 상한이 먼저다")
  // 엔진 상한이 중계 상한(26 MiB)보다 커도 중계가 거절할 크기는 막는다
  assert.equal(prepareInput(wide, { job_max_input_bytes: 100_000_000 }, csvState(33_000), 3).ok, false)
})

test("상한 안의 표는 통과하고, 잰 크기는 실제로 보내는 몸통의 바이트와 같다", async () => {
  const fields = [{ name: "col_a", dtype: "float" }, { name: "col_b", dtype: "string" }]
  const state = { tab: "direct", rows: [{ col_a: "1.5", col_b: "가나다" }, { col_a: "2", col_b: "라마" }, { col_a: "3", col_b: "바" }], csv: null }
  const p = prepareInput(fields, null, state, 3)
  assert.equal(p.ok, true)
  for (const rows of [[], p.input.rows]) assert.equal(predictBodyBytes(3, rows), Buffer.byteLength(predictBody(3, rows), "utf8"))
  const n = net({
    "GET model-versions/5": { body: { ai_model_version_id: 5, prepare: null, serving: { state: "on", desired_state: "on", changed_at: null } } },
    "POST model-versions/5/predict": { body: { result_id: 11, predictions: [1] } },
    "GET inference-results/11": result(),
  })
  try {
    await runTable(n.port, p.input, idleView, () => {}, () => false)
  } finally {
    n.restore()
  }
  const sent = n.calls.find((c) => c.method === "POST").body
  assert.equal(Buffer.byteLength(sent, "utf8"), p.input.bytes)
  assert.equal(prepareInput(fields, { job_max_input_bytes: p.input.bytes }, state, 3).ok, true)
  assert.equal(prepareInput(fields, { job_max_input_bytes: p.input.bytes - 1 }, state, 3).ok, false)
  assert.ok(prepareInput(fields, null, state).input.bytes > p.input.bytes, "짝 번호를 모르면 넉넉히 잰다")
})
