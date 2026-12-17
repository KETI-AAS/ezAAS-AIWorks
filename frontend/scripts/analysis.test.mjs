// 학습 결과 화면의 「분석」 칸: 엔진의 분석 파일 읽기 · 변수 중요도 · 실제 대 예측 · 크게 틀린 줄 · 검증 곡선 · MAPE.
// 가짜 fetch · 지어낸 값(열 이름은 「입력1」 …). 의존 없음:  node --test scripts/analysis.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { deflateRawSync } from "node:zlib"
import { fileURLToPath, pathToFileURL } from "node:url"

import { ENGINE, setEnv } from "./real-support.mjs"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")

registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/navigation") return { url: `data:text/javascript,${encodeURIComponent("export const useRouter = () => ({ replace() {} }); export const useSearchParams = () => new URLSearchParams('')")}`, shortCircuit: true }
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
const render = (Component, props) => {
  const React = require("react")
  const { renderToStaticMarkup } = require("react-dom/server")
  return renderToStaticMarkup(React.createElement(Component, props))
}
const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
const noop = () => {}
const noCodes = (t, label = "") => {
  assert.doesNotMatch(t, /[a-z]+(\.[a-z_]+)+/, `${label} 점으로 이은 코드가 보인다: ${t}`)
  assert.doesNotMatch(t, /[A-Z_]{4,}:/, `${label} 대문자 코드 머리가 보인다: ${t}`)
}

const analysis = await load("lib/training/analysis.ts")
const reader = await load("lib/training/analysis-file.ts")
const bundle = await load("lib/training/bundle-meta.ts")
const scatter = await load("lib/training/scatter.ts")
const curve = await load("lib/training/curve.ts")
const route = await load("app/api/training/runs/[id]/analysis/route.ts")

// ---- 지어낸 값 ------------------------------------------------------------------

/** 평가 30줄: 실제 = 순번, 예측 = 순번 + 오차. 오차는 줄마다 달라 큰 순서가 하나로 정해진다(순번 9 와 10 은 같은 크기). */
const ROWS = Array.from({ length: 30 }, (_, i) => {
  const gap = i === 10 ? 0.9 : (((i * 7) % 30) + 1) / 10
  return { i, actual: i + 1, predicted: i + 1 + (i % 2 ? gap : -gap), inputs: [i * 0.5, i % 3, i === 4 ? null : `가${i}`] }
})
const FILE = (over = {}) => ({
  version: 1,
  problem_type: "regression",
  target: "목표",
  feature_importance: [{ name: "입력1", value: 60.04 }, { name: "입력2", value: 30 }, { name: "입력3", value: 9.96 }],
  importance_method: "PredictionValuesChange",
  curves: { metric: "RMSE", train: [[0, 1], [500, 0.2], [999, 0.1]], valid: [[0, 1.1], [500, 0.5], [999, 0.45]] },
  test: { rows_total: 30, rows_kept: 30, cap: 2000, cut: null, columns: ["입력1", "입력2", "입력3"], rows: ROWS },
  extra_metrics: { mape: 12.34, mape_skipped_zero_rows: 2 },
  ...over,
})
const A = (over) => analysis.analysisOf(FILE(over))

const LOG = ["0:\tlearn: 0.9", "500:\tlearn: 0.3", "999:\tlearn: 0.2"]
const REPORT = {
  run: { created_at: "2026-12-17T08:38:24Z", started_at: "2026-12-17T08:38:26Z", finished_at: "2026-12-17T08:38:52Z" },
  recipe: { algorithm: "catboost", hyperparameters: {}, split_method: "random", time_column: null, train_ratio: 0.7, valid_ratio: 0.1, test_ratio: 0.2, random_seed: 42, problem_type: "regression" },
  result: { primary_metric_name: "rmse", primary_metric_value: 0.5, metrics: { rmse: 0.5, mae: 0.4, r2: 0.3 }, valid_metrics: { rmse: 0.5 } },
  model_file: null, events: [], container: null, log: null,
}
const runOf = (analysis, over = {}) => ({ jobId: 10, job: { job_id: 10, status: "succeeded" }, logs: LOG, report: REPORT, datasetName: null, trainRows: null, testRows: null, createdBy: null, note: null, analysis, ...over })
const props = { base: null, split: null, exampleHref: null, onRestart: null, modelHref: null }
const count = (html, re) => (html.match(re) ?? []).length

function fakeEngine(reply) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), headers: Object.fromEntries(new Headers(init.headers ?? {}).entries()) })
    const r = typeof reply === "function" ? reply(String(url)) : reply
    if (r === "throw") throw new TypeError("fetch failed")
    return new Response(r.body ?? null, { status: r.status ?? 200, headers: r.headers ?? {} })
  }
  return { calls, restore: () => void (globalThis.fetch = original) }
}

// ---- 읽기 -----------------------------------------------------------------------

test("분석 읽기: 판 1 의 칸을 화면 꼴로 옮기고, 영어 이름은 우리말로 · 모르는 것은 비우며, 판이 다르거나 꼴이 아니면 null", () => {
  const a = A()
  assert.equal(a.kind, "regression")
  assert.deepEqual(a.importance.map((i) => i.name), ["입력1", "입력2", "입력3"])
  assert.equal(a.importanceMethod, "예측값 변화량")
  assert.equal(a.curves.train.length, 3)
  assert.equal(a.curves.valid.length, 3)
  assert.equal(a.test.rows.length, 30)
  assert.equal(a.mape, 12.34)
  assert.equal(a.mapeSkippedZeroRows, 2)
  for (const [m, word] of [["gain", "분할 이득"], ["impurity_decrease", "불순도 감소"], ["PredictionValuesChange", "예측값 변화량"]]) assert.equal(A({ importance_method: m }).importanceMethod, word)
  assert.equal(A({ importance_method: "mystery_method" }).importanceMethod, null, "모르는 방식 이름은 내지 않는다")
  assert.equal(A({ importance_method: null }).importanceMethod, null)
  assert.equal(A({ problem_type: "binary_classification" }).kind, "classification")
  assert.equal(A({ problem_type: "mystery" }).kind, null)
  // 칸이 없으면 그 칸만 비고 나머지는 읽는다
  const bare = analysis.analysisOf({ version: 1, problem_type: "regression" })
  assert.deepEqual([bare.importance, bare.curves, bare.test, bare.mape, bare.mapeSkippedZeroRows], [null, null, null, null, 0])
  assert.equal(A({ curves: { metric: "RMSE", train: [[0, 1]], valid: null } }).curves.train, null, "점이 하나면 곡선이 아니다")
  // 엔진 글이 화면 꼴로 넘어오지 않는다
  assert.doesNotMatch(JSON.stringify(a), /PredictionValuesChange|RMSE/)
  for (const bad of [null, undefined, [], "x", 1, {}, { version: 2 }, { version: "1" }]) assert.equal(analysis.analysisOf(bad), null, JSON.stringify(bad))
})

test("분석 읽기(서버): 엔진에서 서버가 정한 행위자로 읽고, 404 · 깨진 JSON · 다른 판 · 엔진 실패 · 크기 상한 초과는 모두 null — 엔진 글은 새지 않는다", async () => {
  setEnv()
  const good = JSON.stringify(FILE())
  const ask = (id) => route.GET(new Request(`http://screen.test/api/training/runs/${id}/analysis`, { headers: { "x-actor-user-id": "99" } }), { params: Promise.resolve({ id: String(id) }) })
  let net = fakeEngine({ body: good, headers: { "content-type": "application/json" } })
  try {
    const res = await ask(10)
    assert.equal(res.status, 200)
    assert.equal(res.headers.get("cache-control"), "no-store")
    const body = await res.json()
    assert.equal(body.analysis.test.rows.length, 30)
    assert.deepEqual(net.calls.map((c) => c.url), [`${ENGINE}/train-runs/10/artifacts/analysis`])
    assert.equal(net.calls[0].headers["x-actor-user-id"], "7", "서버가 정한 행위자, 브라우저가 보낸 99 는 아님")
  } finally {
    net.restore()
  }
  for (const reply of [
    { status: 404, body: JSON.stringify({ error: { code: "training.artifact_missing", message: "artifact missing" } }) },
    { status: 500, body: "boom" },
    { body: "{깨짐" },
    { body: JSON.stringify({ version: 2 }) },
    "throw",
  ]) {
    net = fakeEngine(reply)
    try {
      const res = await ask(9)
      assert.equal(res.status, 200)
      const text = JSON.stringify(await res.json())
      assert.equal(text, '{"analysis":null}')
      assert.doesNotMatch(text, /artifact_missing|boom/)
    } finally {
      net.restore()
    }
  }
  // 크기 상한: 알린 크기가 넘으면 몸통을 읽지 않고, 알리지 않아도 흘러 들어오는 양이 넘으면 멈춘다
  net = fakeEngine({ body: good, headers: { "content-length": String(analysis.MAX_ANALYSIS_BYTES + 1) } })
  try {
    assert.equal(await reader.readAnalysis(10), null)
  } finally {
    net.restore()
  }
  const stream = new ReadableStream({ start(c) { for (let i = 0; i < 3; i++) c.enqueue(new Uint8Array(analysis.MAX_ANALYSIS_BYTES / 2)); c.close() } })
  net = fakeEngine({ body: stream })
  try {
    assert.equal(await reader.readAnalysis(10), null)
  } finally {
    net.restore()
  }
  assert.equal(analysis.MAX_ANALYSIS_BYTES, 32_000_000)
  assert.equal(typeof bundle.collect, "function")
  net = fakeEngine({ body: good })
  try {
    for (const id of ["0", "09", "abc", "9;x", "99999999999"]) assert.equal((await ask(id)).status, 404, id)
    assert.equal(net.calls.length, 0, "거절한 번호는 엔진까지 가지 않는다")
  } finally {
    net.restore()
  }
})

test("분석 요청(브라우저): 화면 서버 길의 답만 읽고, 실패 · 틀린 꼴은 null", async () => {
  const answer = (status, body) => async () => new Response(body === undefined ? null : JSON.stringify(body), { status })
  const through = A()
  const got = await analysis.requestAnalysis(answer(200, { analysis: through }), 10)
  assert.equal(got.importance.length, 3)
  assert.equal(await analysis.requestAnalysis(answer(200, { analysis: null }), 10), null)
  assert.equal(await analysis.requestAnalysis(answer(200, { analysis: { kind: "regression" } }), 10), null)
  assert.equal(await analysis.requestAnalysis(answer(404, { error: {} }), 10), null)
  assert.equal(await analysis.requestAnalysis(async () => { throw new TypeError("fetch failed") }, 10), null)
  const urls = []
  await analysis.requestAnalysis(async (url) => (urls.push(String(url)), new Response("{}")), 10)
  assert.deepEqual(urls, ["/api/training/runs/10/analysis"])
})

// ---- 화면 칸 --------------------------------------------------------------------

test("변수 중요도: 막대 하나씩(파일의 열 이름 그대로 · % 소수 한 자리), 계산 방식은 우리말, 모르는 방식 이름은 내지 않는다", async () => {
  const { AnalysisBlock, MAX_IMPORTANCE_BARS } = await load("components/works/training-steps/analysis-block.tsx")
  const html = render(AnalysisBlock, { analysis: A() })
  const seen = text(html)
  assert.match(seen, /분석/)
  assert.match(seen, /변수 중요도 \(Feature importance\)/)
  assert.equal(count(html, /<li data-bar/g), 3)
  assert.match(seen, /입력1 60\.0% 입력2 30\.0% 입력3 10\.0%/)
  assert.match(seen, /계산 방식: 예측값 변화량/)
  assert.doesNotMatch(text(render(AnalysisBlock, { analysis: A({ importance_method: "mystery_method" }) })), /계산 방식/)
  noCodes(seen, "분석 칸")
  // 많으면 줄이고 나머지 수를 말한다
  const many = Array.from({ length: MAX_IMPORTANCE_BARS + 5 }, (_, i) => ({ name: `열${i}`, value: 1 }))
  const big = render(AnalysisBlock, { analysis: A({ feature_importance: many }) })
  assert.equal(count(big, /<li data-bar/g), MAX_IMPORTANCE_BARS)
  assert.match(text(big), /그 밖의 5개는 줄였어요/)
})

test("실제 대 예측: 점은 남은 줄 모두 · y = x 선 · 축 이름, 자른 파일이면 한 줄을 더하고 아니면 없으며, 분류는 개수 표", async () => {
  const { AnalysisBlock } = await load("components/works/training-steps/analysis-block.tsx")
  const html = render(AnalysisBlock, { analysis: A() })
  assert.match(html, /data-points="30"/)
  assert.equal(count(html, /<circle[^>]*fill-primary/g), 30)
  assert.equal(count(html, /data-diagonal/g), 1)
  assert.match(text(html), /실제 대 예측.*실제값.*예측값/)
  assert.doesNotMatch(text(html), /크게 틀린 순 \d+줄만 보여요/)
  // 두 축이 같은 범위라 선이 정확한 대각선이다
  const plot = scatter.scatterOf(A())
  const d = plot.diagonal
  assert.equal(Math.round((d.x2 - d.x1) * 10), Math.round((d.y1 - d.y2) * 10))
  // 자른 파일
  const cutFile = A({ test: { rows_total: 4000, rows_kept: 30, cap: 2000, cut: "largest_error", columns: ["입력1", "입력2", "입력3"], rows: ROWS } })
  assert.equal(scatter.cutLine(cutFile), "평가 4,000줄 중 크게 틀린 순 30줄만 보여요")
  assert.match(text(render(AnalysisBlock, { analysis: cutFile })), /평가 4,000줄 중 크게 틀린 순 30줄만 보여요/)
  // 분류: 흩뿌림 그림 · 크게 틀린 줄 대신 개수 표
  const rows = [["가", "가"], ["가", "나"], ["나", "나"], ["나", "나"], ["나", "가"], ["나", "나"]].map(([actual, predicted], i) => ({ i, actual, predicted, inputs: [i] }))
  const cls = A({ problem_type: "binary_classification", test: { rows_total: 6, rows_kept: 6, cap: 2000, cut: null, columns: ["입력1"], rows }, extra_metrics: {} })
  const chtml = render(AnalysisBlock, { analysis: cls })
  assert.doesNotMatch(chtml, /<circle[^>]*fill-primary|data-points/)
  assert.doesNotMatch(text(chtml), /크게 틀린 줄/)
  assert.deepEqual(analysis.confusionOf(cls), { labels: ["가", "나"], counts: [[1, 1], [1, 3]] })
  assert.match(text(chtml), /실제 대 예측 개수 실제 ＼ 예측 가 나 가 1 1 나 1 3/)
  // 줄을 잘랐거나 갈래가 너무 많으면 개수 표를 만들지 않는다(잘린 줄로 개수를 세지 않는다)
  assert.equal(analysis.confusionOf({ ...cls, test: { ...cls.test, cut: "largest_error" } }), null)
  assert.equal(analysis.confusionOf({ ...cls, test: { ...cls.test, rows: Array.from({ length: 13 }, (_, i) => ({ i, actual: i, predicted: i, inputs: [] })) } }), null)
})

test("크게 틀린 줄: |실제 − 예측| 이 큰 순 위 20줄, 같으면 파일 순서, 순서 · 실제 · 예측 · 차이 + 입력 열마다 한 칸, 숫자는 소수 넷째 자리", async () => {
  const { AnalysisBlock } = await load("components/works/training-steps/analysis-block.tsx")
  const top = analysis.topErrors(A())
  assert.equal(top.rows.length, 20)
  assert.deepEqual(top.rows.map((r) => r.rank), Array.from({ length: 20 }, (_, i) => i + 1))
  const gaps = top.rows.map((r) => Number(r.diff))
  assert.deepEqual(gaps, [...gaps].sort((x, y) => y - x), "차이가 큰 순")
  // 가장 큰 오차는 3.0(순번 24 와 같은 크기가 없다) · 같은 크기는 파일 순서
  const all = ROWS.map((r) => ({ i: r.i, gap: Math.abs(r.actual - r.predicted) })).sort((x, y) => y.gap - x.gap || x.i - y.i)
  assert.deepEqual(top.rows.map((r) => r.actual), all.slice(0, 20).map((x) => (x.i + 1).toFixed(4)))
  assert.deepEqual(top.columns, ["입력1", "입력2", "입력3"])
  assert.equal(top.rows[0].inputs.length, 3)
  const html = render(AnalysisBlock, { analysis: A() })
  assert.equal(count(html, /data-error-row/g), 20)
  assert.match(text(html), /크게 틀린 줄.*순서 실제 예측 차이 입력1 입력2 입력3 1 \d+\.\d{4} \d+\.\d{4} \d+\.\d{4}/)
  // 비어 있는 입력 칸은 「—」, 글은 그대로
  assert.ok(analysis.topErrors(A({ test: { ...FILE().test, rows: [{ i: 4, actual: 1, predicted: 2, inputs: [null, "가", 3] }] } })).rows[0].inputs.join("|") === "—|가|3.0000")
  // 숫자가 아닌 줄은 세지 않고, 회귀가 아니면 없다
  assert.equal(analysis.topErrors(A({ test: { ...FILE().test, rows: [{ i: 0, actual: "가", predicted: "나", inputs: [] }] } })), null)
  assert.equal(analysis.topErrors(A({ problem_type: "multiclass_classification" })), null)
  assert.equal(analysis.topErrors(null), null)
})

test("분석이 없으면(옛 학습 · 읽지 못함) 「분석」 제목 · 변수 중요도 · 실제 대 예측 · 크게 틀린 줄 · MAPE 가 아무것도 그려지지 않고, 빈 자리표도 없다", async () => {
  const { AnalysisBlock } = await load("components/works/training-steps/analysis-block.tsx")
  const { ResultStep } = await load("components/works/training-steps/result-step.tsx")
  assert.equal(render(AnalysisBlock, { analysis: null }), "")
  for (const given of [null, undefined]) {
    const seen = text(render(ResultStep, { ...props, run: runOf(given) }))
    assert.doesNotMatch(seen, /분석|변수 중요도|실제 대 예측|크게 틀린 줄|MAPE|실제값|예측값/, String(given))
    assert.match(seen, /학습 오차 곡선.*검증 곡선은 없어요/, "곡선 · 점수 칸은 그대로")
  }
  // 분석은 있어도 보여 줄 것이 곡선 · MAPE 뿐이면 「분석」 제목을 그리지 않는다
  assert.equal(render(AnalysisBlock, { analysis: A({ feature_importance: null, test: null }) }), "")
  // 학습이 끝나지 않았으면 읽지 않으므로 분석도 없다
  assert.doesNotMatch(text(render(ResultStep, { ...props, run: runOf(undefined, { job: { job_id: 10, status: "running" } }) })), /분석/)
})

test("MAPE: 지표 표에 한 줄(% 소수 한 자리), 정답이 0 인 줄을 뺐으면 흐린 안내, 값이 없으면 줄도 안내도 없고, 엔진 지표에 이미 있으면 두 번 보이지 않는다", async () => {
  const { ResultStep } = await load("components/works/training-steps/result-step.tsx")
  const shown = render(ResultStep, { ...props, run: runOf(A()) })
  const seen = text(shown)
  assert.match(seen, /MAPE \(평균 절대 백분율 오차\) — 12\.3% —/)
  assert.equal(count(seen, /MAPE \(평균 절대 백분율 오차\)/g), 1)
  assert.match(seen, /정답이 0 인 2줄은 빼고 셌어요/)
  assert.ok(shown.indexOf("MAPE (평균") > shown.indexOf("R² (결정 계수)"), "엔진 지표 밑에 놓는다")
  const none = text(render(ResultStep, { ...props, run: runOf(A({ extra_metrics: { mape: 7.25, mape_skipped_zero_rows: 0 } })) }))
  assert.match(none, /MAPE \(평균 절대 백분율 오차\) — 7\.[23]% —/)
  assert.doesNotMatch(none, /빼고 셌어요/)
  const nul = text(render(ResultStep, { ...props, run: runOf(A({ extra_metrics: { mape: null, mape_skipped_zero_rows: 5 } })) }))
  assert.doesNotMatch(nul, /MAPE|빼고 셌어요/)
  assert.doesNotMatch(text(render(ResultStep, { ...props, run: runOf(A({ problem_type: "binary_classification", extra_metrics: {} })) })), /MAPE/)
  const dup = text(render(ResultStep, { ...props, run: runOf(A(), { report: { ...REPORT, result: { ...REPORT.result, metrics: { ...REPORT.result.metrics, mape: 0.5 } } } }) }))
  assert.doesNotMatch(dup, /백분율/, "엔진이 이미 준 MAPE 가 있으면 우리 줄을 더하지 않는다")
})

test("곡선: 분석에 검증 곡선이 있으면 선 둘 + 범례(학습 · 검증)이고 「검증 곡선은 없어요」 가 빠지며, 없으면 선 하나 · 그 줄이 남고, 분석의 곡선이 로그보다 먼저다", async () => {
  const { ResultStep } = await load("components/works/training-steps/result-step.tsx")
  const { CurveCard } = await load("components/works/training-steps/run-detail.tsx")
  const withValid = render(ResultStep, { ...props, run: runOf(A()) })
  const t = text(withValid)
  assert.match(withValid, /data-lines="2"/)
  assert.equal(count(withValid, /data-valid/g), 1)
  assert.match(withValid, /<ul aria-label="범례"/)
  assert.match(t, /반복 오차 학습 검증/)
  assert.doesNotMatch(t, /검증 곡선은 없어요/)
  // 분석의 학습 곡선(3 점: 1 · 0.2 · 0.1)이 로그(0.9 · 0.3 · 0.2)보다 먼저 — 맨 아래 눈금이 최대 1.1(검증)까지 덮는다
  assert.match(t, /0 0\.367 0\.733 1\.1/)
  // 검증이 없는 분석: 분석의 학습 곡선만, 안내 줄은 남는다
  const noValid = render(ResultStep, { ...props, run: runOf(A({ curves: { metric: "RMSE", train: [[0, 2], [999, 1]], valid: null } })) })
  assert.match(noValid, /data-lines="1"/)
  assert.doesNotMatch(noValid, /data-valid|aria-label="범례"/)
  assert.match(text(noValid), /검증 곡선은 없어요/)
  assert.match(text(noValid), /0 0\.667 1\.33 2/)
  // 분석에 곡선이 아예 없으면 로그의 학습 곡선(옛 모양 그대로)
  const fromLog = render(ResultStep, { ...props, run: runOf(A({ curves: null })) })
  assert.match(fromLog, /data-lines="1"/)
  assert.match(text(fromLog), /0 0\.3 0\.6 0\.9/)
  assert.match(text(fromLog), /검증 곡선은 없어요/)
  // 점이 많은 곡선은 선만 긋는다
  const long = Array.from({ length: 200 }, (_, i) => [i, 1 / (i + 1)])
  const lh = render(CurveCard, { points: curve.curveOf([]) ?? long.map(([iteration, value]) => ({ iteration, value })), valid: long.map(([iteration, value]) => ({ iteration, value: value * 2 })) })
  assert.equal(count(lh, /<circle/g), 0)
  assert.equal(count(lh, /<path/g), 2)
  assert.equal(curve.chartOf([{ iteration: 0, value: 1 }, { iteration: 1, value: 2 }], [{ iteration: 0, value: 1 }]).validPath, null, "검증이 한 점이면 그리지 않는다")
})

// ---- 영어 코드 관문 -----------------------------------------------------------------

test("영어 코드 관문: 분석 칸 · 곡선 · MAPE 어디에도 엔진의 영어 글 · 코드가 보이지 않고(열 이름은 파일 그대로), 원인 낱말도 없다", async () => {
  const { ResultStep } = await load("components/works/training-steps/result-step.tsx")
  for (const over of [{}, { importance_method: "mystery_method" }, { problem_type: "mystery" }, { problem_type: "binary_classification" }, { curves: { metric: "RMSE", train: [[0, 1], [9, 0.5]], valid: null } }]) {
    const seen = text(render(ResultStep, { ...props, run: runOf(A(over)) }))
    noCodes(seen, JSON.stringify(over))
    assert.doesNotMatch(seen, /PredictionValuesChange|mystery|RMSE\b.*metric|largest_error|artifact_missing|regression|classification/i, JSON.stringify(over))
    assert.doesNotMatch(seen, /과적합|적어서|부족|때문|이유|원인|탓/, JSON.stringify(over))
  }
  const cut = text(render(ResultStep, { ...props, run: runOf(A({ test: { rows_total: 4000, rows_kept: 30, cap: 2000, cut: "largest_error", columns: ["입력1"], rows: ROWS } })) }))
  assert.doesNotMatch(cut, /largest_error/)
})
