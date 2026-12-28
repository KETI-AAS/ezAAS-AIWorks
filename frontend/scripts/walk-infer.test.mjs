// 합본 걷기 발견 고침(0368) — 추론 · 목록 · 상세: 모델 끄기 되묻기 · 머리글 · 분류 정답 비교 · 준비 실패 표시 · 다시 준비 · 탭 제목 · 복사.
// 가짜 fetch, 지어낸 값.  의존 없음:  node --test scripts/walk-infer.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

import { mount, where } from "./hook-runner.mjs"
import { fakeFetch, modelRow, setEnv } from "./real-support.mjs"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")
globalThis.__react = require("react")
const stub = (source) => `data:text/javascript,${encodeURIComponent(source)}`

registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/navigation") return { url: stub("export const useRouter = () => ({ refresh() {}, push() {} }), usePathname = () => '/', useSearchParams = () => new URLSearchParams(), notFound = () => null, redirect = () => null"), shortCircuit: true }
    if (spec === "next/link") return { url: stub("const h = globalThis.__react.createElement; export default ({ href, children, ...p }) => h('a', { href, ...p }, children)"), shortCircuit: true }
    if (spec === "next/image") return { url: stub("const h = globalThis.__react.createElement; export default ({ alt }) => h('img', { alt })"), shortCircuit: true }
    if (spec === "next/server") return { url: stub("export const connection = async () => {}"), shortCircuit: true }
    // 배경 작업 Provider 는 DOM 이 있어야 돈다 — 「다시 준비」 가 쓰는 것만 둔다.
    if (spec === "@/components/deploy-engine/jobs/background-job-provider") return { url: stub("export const useBackgroundJobs = () => ({ upsertJob() {} })"), shortCircuit: true }
    if (spec === "lucide-react") return { url: pathToFileURL(require.resolve(spec)).href, shortCircuit: true }
    let base = null
    if (spec.startsWith("@/")) base = join(root, spec.slice(2))
    else if (spec.startsWith(".") && context.parentURL?.startsWith("file:") && !context.parentURL.includes("node_modules"))
      base = resolve(dirname(fileURLToPath(context.parentURL)), spec)
    if (base)
      for (const c of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")])
        if (existsSync(c) && statSync(c).isFile()) return { url: pathToFileURL(c).href, shortCircuit: true }
    if (/^next\/[\w-]+$/.test(spec)) return next(`${spec}.js`, context)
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
const React = require("react")
const { renderToStaticMarkup } = require("react-dom/server")
const h = React.createElement
const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
const ok = (data) => ({ kind: "ok", status: 200, data })

const run = await load("lib/works/table-infer/run.ts")
const serving = (state) => ok({ ai_model_version_id: 5, prepare: null, serving: { state, changed_at: null } })

/** 끄기 시험용 포트. reads 를 차례로 답하고 마지막 것을 되풀이한다. */
function sleepPort(reads) {
  const calls = { serving: 0, pause: [] }
  const port = {
    sleep: async () => ok({ ai_model_version_id: 5, state: "sleeping" }),
    serving: async () => reads[Math.min(calls.serving++, reads.length - 1)],
    pause: async (s) => void calls.pause.push(s),
  }
  return { port, calls }
}
const onView = { ...run.idleView, phase: "done", serving: "on", steps: [{ state: "on", at: null, errorCode: null }] }

test("끄기: 「끄는 중」 이면 사이를 두고 꺼질 때까지 되묻고, 그 사이를 화면에 흘린다", async () => {
  const { port, calls } = sleepPort([serving("sleeping"), { kind: "wait", retryAfterSeconds: 7 }, serving("sleeping"), serving("off")])
  const seen = []
  const view = await run.sleepModel(port, onView, (v) => seen.push(v.serving))
  assert.equal(view.serving, "off")
  assert.equal(calls.serving, 4)
  assert.deepEqual(calls.pause, [2, 7, 2])
  assert.deepEqual(view.steps.map((s) => s.state), ["on", "sleeping", "off"])
  assert.ok(seen.includes("sleeping"))
  assert.equal(view.error, null)
})

test("끄기의 끝: 실패 · 횟수 상한 · 멈춤", async () => {
  const failed = await run.sleepModel(sleepPort([serving("sleeping"), serving("failed")]).port, onView)
  assert.equal(failed.serving, "failed")
  assert.match(failed.error, /모델을 끄지 못했어요/)

  const stuck = sleepPort([serving("sleeping")])
  const capped = await run.sleepModel(stuck.port, onView)
  assert.equal(stuck.calls.serving, 600)
  assert.match(capped.error, /아직 모델을 끄는 중/)

  const left = sleepPort([serving("sleeping")])
  let asks = 0
  await run.sleepModel(left.port, onView, () => {}, () => ++asks > 4)
  assert.ok(left.calls.serving < 5, "멈추면 더 묻지 않는다")
})

/* ── 화면: 끄는 중의 옛 답 ── */
const { TableWorkbench } = await load("components/works/inference-table/workbench.tsx")
const { TableNextSteps, TableResult } = await load("components/works/inference-table/result.tsx")
const { TableRunProgress } = await load("components/works/inference-table/run-progress.tsx")
const { TableInputCard } = await load("components/works/inference-table/input-tabs.tsx")

const held = () => {
  let release
  const promise = new Promise((r) => (release = r))
  return { promise, release }
}
const json = (body) => Response.json(body)

/** 켜져 있는 모델에 한 줄 추론을 마친 작업판. 끄기 뒤의 상태 읽기는 gate 가 풀릴 때까지 붙잡는다. */
async function doneBoard(task = "Regression") {
  const gate = held()
  let slept = false
  const original = globalThis.fetch
  globalThis.fetch = async (url) => {
    const path = String(url)
    if (path.endsWith("/sleep")) {
      slept = true
      return json({ ai_model_version_id: 5, state: "sleeping" })
    }
    if (path.endsWith("/predict")) return json({ result_id: 31, predictions: [1] })
    if (path.includes("inference-results/31")) return json({ result_id: 31, prediction_count: 1, predictions: [1], execution_ms: 3, input_row_count: 1, inference_job_id: null, storage_object_id: null, created_at: "" })
    const state = slept ? await gate.promise : "on"
    return json({ ai_model_version_id: 5, prepare: null, serving: { state, changed_at: null } })
  }
  const table = { spec: { ai_model_version_id: 5, prepared: true, features: [{ name: "x", dtype: "float" }], output_contract: { outputs: [{ name: "y" }] }, limits: null }, extra: { baseline: { rows: [{ x: 1 }], answers: null }, answerCheck: false, expectedReadySeconds: null, sampleCsv: null, note: null }, replay: null, compositionId: 3 }
  const view = mount(TableWorkbench, { model: { id: "reg-5", task }, table, mode: "real" })
  const button = () => view.find(where((el) => el.type === "button"))
  button().props.onClick()
  await view.until(() => view.find(TableResult), "추론 결과")
  const sleep = () => view.find(TableNextSteps).props.onSleep()
  const restore = () => {
    view.unmount()
    globalThis.fetch = original
  }
  // 끈 뒤에 새 추론이 읽는 상태는 다시 「켜짐」 — 붙잡힌 것은 끄기의 옛 읽기 하나다.
  const awake = () => (slept = false)
  return { view, gate, button, sleep, awake, restore }
}

test("화면: 끄는 중에 새 추론을 시작하면 끄기의 옛 답이 화면을 덮지 않는다", async () => {
  const board = await doneBoard()
  try {
    board.sleep()
    await board.view.until(() => board.view.find(TableRunProgress).props.view.serving === "sleeping", "끄는 중")
    board.awake()
    board.button().props.onClick()
    const shown = () => board.view.find(TableRunProgress).props.view
    await board.view.until(() => shown().phase === "done", "새 추론 결과")
    board.gate.release("off")
    await board.view.settle()
    assert.equal(shown().phase, "done")
    assert.equal(shown().serving, "on", "끄기의 옛 「꺼짐」 이 새 추론의 상태를 덮지 않는다")
  } finally {
    board.restore()
  }
})

test("화면: 끄는 중에 입력을 바꾸면 끄기의 답은 상태 칸만 고치고 옛 결과를 되살리지 않는다", async () => {
  const board = await doneBoard()
  try {
    board.sleep()
    await board.view.until(() => board.view.find(TableRunProgress).props.view.serving === "sleeping", "끄는 중")
    const card = board.view.find(TableInputCard)
    card.props.onChange({ ...card.props.state, rows: [{ x: "2" }] })
    assert.equal(board.view.find(TableResult), undefined)
    board.gate.release("off")
    await board.view.until(() => board.view.find(TableRunProgress).props.view.serving === "off", "꺼짐")
    assert.equal(board.view.find(TableResult), undefined)
  } finally {
    board.restore()
  }
})

/* ── 머리글 ── */
const { Inference } = await load("components/works/inference.tsx")
const { ReprepareButton } = await load("components/registry-engine/registry/reprepare-panel.tsx")
const page = (over = {}, task = "Classification") => ({ model: { id: "reg-5", name: "시험 모델", task, dataType: "정형 데이터", inputs: [], outputs: [], supportedEnv: [], outputFormat: "JSON" }, dataset: null, entry: { state: "ready" }, detailHref: null, demo: null, table: null, models: [], ...over })

test("추론 머리글은 모델 역할을 따른다 — 분류라고 결함 분류라 부르지 않는다", () => {
  const view = mount(Inference, page())
  const header = text(renderToStaticMarkup(view.find(where((el) => el.type === "header"))))
  assert.match(header, /추론 해보기 · Classification \(분류\)/)
  assert.doesNotMatch(header, /결함/)
})

/* ── 분류 정답 비교 ── */
const result = await load("lib/works/table-infer/result.ts")

test("정답 열: 출력 하나면 그것, 여럿이면 정답 이름과 정확히 같은 하나만", () => {
  const two = [{ name: "y" }, { name: "probability" }]
  assert.equal(result.answerColumnOf([{ name: "z" }], "y"), "z")
  assert.equal(result.answerColumnOf(two, "y"), "y")
  assert.equal(result.answerColumnOf(two, "Y"), null)
  assert.equal(result.answerColumnOf(two, null), null)
  assert.equal(result.answerColumnOf([{ name: "y" }, { name: "y" }], "y"), null)

  const board = mount(TableWorkbench, { model: { id: "reg-5", task: "Classification" }, table: { spec: { ai_model_version_id: 5, features: [{ name: "x" }], output_contract: { outputs: two } }, extra: { baseline: null }, replay: null }, mode: "sample", target: "y" })
  assert.equal(board.find(TableInputCard).props.answerColumn, "y")
})

test("분류: 1 · \"1\" · 1.0 은 같은 라벨, 빈 정답은 빼고 일치 수를 보인다. 결과 파일에도 정답이 남는다", () => {
  const predictions = [1, 0, 1, 1].map((y) => ({ y, probability: 0.9 }))
  const answers = ["1.0", "1", "", "1"]
  assert.deepEqual(result.matchStats(result.answerValues(predictions, "y"), answers), { withAnswer: 3, matched: 2 })
  const draw = (more) => text(renderToStaticMarkup(h(TableResult, { fields: [{ name: "x" }], input: { rows: answers.map((_, x) => ({ x })), answers, outOfRange: [] }, result: { prediction_count: 4, predictions, execution_ms: 3 }, check: "off", fileName: "r.csv", answerColumn: "y", ...more })))
  const shown = draw({ classify: true })
  assert.match(shown, /정답과 비교 \(3줄\) 일치 \(맞은 줄 \/ 맞댄 줄\) 2 \/ 3 일치 비율 \(Accuracy\) 66\.7%/)
  assert.doesNotMatch(shown, /MAE/)
  assert.match(draw({ classify: false }), /평균 절대 오차 \(MAE\)/)
  assert.match(result.resultCsv(["x"], { rows: [{ x: 0 }], answers: ["1"] }, predictions.slice(0, 1)), /정답\r\n0,1,0\.9,1/)
})

test("정답 이름과 모델 역할이 추론 화면 → 표 추론 → 결과까지 이어진다", async () => {
  const table = { spec: { ai_model_version_id: 5, features: [{ name: "x" }], output_contract: { outputs: [{ name: "y" }, { name: "probability" }] } }, extra: { baseline: null }, replay: null }
  assert.equal(mount(Inference, page({ table, dataset: { target: "y" } })).find(TableWorkbench).props.target, "y")

  for (const [task, classify] of [["Classification", true], ["Regression", false]]) {
    const board = await doneBoard(task)
    try {
      const shown = board.view.find(TableResult).props
      assert.equal(shown.classify, classify, task)
      assert.equal(shown.answerColumn, "y")
    } finally {
      board.restore()
    }
  }
})

/* ── 목록의 준비 상태 ── */
test("목록: 준비가 안 된 모델은 「추론 준비 안 됨」 과 꺼진 단추, 학습 판(파일 칸 없음 · 준비됨)은 막지 않는다", async () => {
  setEnv()
  const file = { bucket: "b", key: "k", file_name: "m.zip", size_bytes: 1 }
  const net = fakeFetch({
    "/catalog/models?limit=200": { items: [
      modelRow({ ai_model_id: 1, first_version_id: 5, name: "준비 실패", serving: null, model_file: file }),
      modelRow({ ai_model_id: 3, first_version_id: 7, latest_version: { ai_model_version_id: 8, version: "v2", created_at: "2026-01-02T03:04:05+00:00" }, name: "판 둘", serving: null, model_file: file }),
      modelRow({ ai_model_id: 2, first_version_id: 6, latest_version: { ai_model_version_id: 6, version: "v2", created_at: "2026-01-02T03:04:05+00:00" }, name: "학습 판", model_file: null }),
    ] },
  })
  try {
    const { loadCatalogModels } = await load("lib/api/registry-engine-catalog.ts")
    const r = await loadCatalogModels()
    assert.equal(r.ok, true, JSON.stringify(r))
    const [bad, two, trained] = r.data.models
    assert.equal(r.data.inference[two.id], undefined, "준비 칸(마지막 판)과 링크(첫 판)가 다르면 판정하지 않는다")
    assert.equal(r.data.inference[bad.id].state, "no_contract")
    assert.equal(r.data.inference[trained.id], undefined)
    const { Explore } = await load("components/works/explore.tsx")
    const { CatalogExplore } = await load("components/works/catalog-explore.tsx")
    const tree = await CatalogExplore({ mode: "models" })
    const html = renderToStaticMarkup(h(Explore, tree.props))
    assert.match(text(html), /추론 준비 안 됨/)
    assert.match(html, /<button[^>]*disabled=""[^>]*>\s*추론해보기/)
    assert.doesNotMatch(html, new RegExp(`href="/models/${bad.id}/deploy"`))
    assert.match(html, new RegExp(`href="/models/${trained.id}/deploy"`))
    assert.match(html, new RegExp(`href="/models/${two.id}/deploy"`))
  } finally {
    net.restore()
  }
})

/* ── 다시 준비 ── */
test("추론 화면의 「아직 추론할 수 없어요」 와 모델 상세에 「다시 준비」 가 있다(실제 출처의 등록 모델만)", async () => {
  const blocked = { entry: { state: "no_contract", missing: 1, source: "engine", detail: "모델 올리기가 실패했다." } }
  assert.equal(mount(Inference, { ...page(blocked), mode: "real" }).find(ReprepareButton).props.versionId, 5)
  assert.equal(mount(Inference, { ...page(blocked), mode: "sample" }).find(ReprepareButton), undefined)

  const { ModelDetail } = await load("components/registry-engine/model/model-detail.tsx")
  const { toModel } = await load("lib/registry/catalog-adapter.ts")
  const { parseModelDetail } = await load("lib/registry/catalog-parse.ts")
  const { modelDetail } = await import("./real-support.mjs")
  const live = { inference: { state: "ready" }, registered: { versionId: 5, overrides: null }, selectedVersionId: 5, versionIds: [5], datasetVersionIds: [] }
  const found = mount(ModelDetail, { model: toModel(parseModelDetail(modelDetail())), live }).find(ReprepareButton)
  assert.equal(found.props.versionId, 5)
  assert.equal(found.props.ready, true)
})

/** 상태 읽기 답 하나로 「다시 준비」 칸을 그린다. 없으면 undefined. */
async function panel(body, props = {}) {
  const original = globalThis.fetch
  globalThis.fetch = async () => json({ ai_model_version_id: 5, ...body })
  try {
    const view = mount(ReprepareButton, { versionId: 5, ...props })
    await view.settle()
    const section = view.find("section")
    view.unmount()
    return section && text(renderToStaticMarkup(section))
  } finally {
    globalThis.fetch = original
  }
}

test("다시 준비 칸: 준비가 끝난 모델에는 「검사 시작」 이 없고, 실패 글에 엔진 코드가 없다", async () => {
  const bare = { prepare: null, review: null }
  assert.match(await panel({ ...bare, readiness: null }), /추론 준비 검사 시작/)
  assert.equal(await panel({ ...bare, readiness: { state: "ready" } }), undefined)
  assert.equal(await panel({ ...bare, readiness: null }, { ready: true }), undefined)
  const failed = await panel({ prepare: { job_id: 2, status: "failed", error: { code: "prep.build_failed", message: "engine text" } }, review: null })
  assert.match(failed, /추론 준비 검사가 실패했습니다\. 모델을 돌릴 실행 환경.*다시 준비/)
  assert.doesNotMatch(failed, /prep\.|build_failed|engine text/)
})

/* ── 탭 제목 · 복사 ── */
test("탭 제목: 레이아웃이 붙이는 「· AI Works」 를 쪽이 또 붙이지 않는다", () => {
  for (const file of ["app/models/[id]/deploy/page.tsx", "app/my/page.tsx"]) assert.doesNotMatch(readFileSync(join(root, file), "utf8"), /· AI Works/, file)
})

test("복사: 클립보드의 약속이 끝나지 않아도 결과를 알린다", { timeout: 6000 }, async () => {
  const { copyText } = await load("lib/works/copy-text.ts")
  const saved = Object.getOwnPropertyDescriptor(globalThis, "navigator")
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard: { writeText: () => new Promise(() => {}) } } })
  try {
    assert.equal(await copyText("가나"), "failed")
  } finally {
    Object.defineProperty(globalThis, "navigator", saved)
  }
})

/* ── CSV: 파일째로 못 보내는 까닭 · 끄기 단추 · 다시 연 화면 ── */
const { FileDrop } = await load("components/works/file-drop.tsx")

/** 작업판 하나. serve(n) 은 n 번째 서빙 상태 읽기의 답(글 · null = 못 읽음 · 약속). 중계로 간 요청은 calls 에 쌓인다. */
function openBoard({ serve = () => "off", mode = "real", jobId = null } = {}) {
  const calls = []
  let reads = 0
  const original = globalThis.fetch
  const result = { result_id: 31, ai_model_version_id: 5, prediction_count: 1, predictions: [1], execution_ms: 3, input_row_count: 1, inference_job_id: null, storage_object_id: null, created_at: "" }
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace("/api/deploy-engine/", "").split("?")[0]
    calls.push(`${init.method ?? "GET"} ${path}`)
    if (path === "model-versions/5") {
      const state = await serve(reads++)
      if (state === null) return Response.json({ error: { code: "engine.internal_error", message: "x" } }, { status: 500 })
      return Response.json({ ai_model_version_id: 5, prepare: null, serving: { state, changed_at: null } })
    }
    if (path.endsWith("/predict")) return Response.json({ result_id: 31, predictions: [1] })
    if (path === "inference-results/31") return Response.json(result)
    if (path === "inference-jobs/7") return Response.json({ job_id: 7, status: "succeeded" })
    if (path === "inference-jobs/7/result") return Response.json({ result_id: 31 })
    return Response.json({ lines: [], next_after: 0, more: false })
  }
  const table = { spec: { ai_model_version_id: 5, prepared: true, features: [{ name: "alpha", dtype: "float" }, { name: "beta", dtype: "float" }], output_contract: { outputs: [{ name: "y" }] }, limits: null }, extra: { baseline: { rows: [{ alpha: 1, beta: 2 }], answers: null }, answerCheck: false, expectedReadySeconds: null, sampleCsv: null, note: null }, replay: null, compositionId: 3 }
  const view = mount(TableWorkbench, { model: { id: "reg-5", task: "Regression" }, table, mode, jobId })
  const draw = (Part) => {
    const el = view.find(Part)
    return el ? text(renderToStaticMarkup(h(Part, el.props))) : ""
  }
  const runButton = () => view.find(where((el) => el.type === "button"))
  const reason = () => view.find(where((el) => el.type === "p" && el.props.id !== undefined && el.props.id === runButton().props["aria-describedby"]))?.props.children ?? null
  const card = () => view.find(TableInputCard).props
  const tab = (id) => card().onChange({ ...card().state, tab: id })
  /** 카드의 파일 칸에 올린다(사람이 고른 것과 같은 길). */
  const upload = async (body) => {
    tab("csv")
    const inner = mount(TableInputCard, card())
    const before = card().state.csv
    inner.find(FileDrop).props.onFiles([{ name: "t.csv", size: body.length, text: async () => body }])
    await view.until(() => card().state.csv !== before, "파일 읽기")
    inner.unmount()
  }
  const close = () => {
    view.unmount()
    globalThis.fetch = original
  }
  const posts = () => calls.filter((c) => c.startsWith("POST"))
  const asked = () => calls.filter((c) => c === "GET model-versions/5").length
  return { view, draw, runButton, reason, card, tab, upload, close, posts, asked }
}

/** 실제 포트의 되묻기 사이(초)를 시험에서만 줄인다. */
async function quickly(body) {
  const real = globalThis.setTimeout
  globalThis.setTimeout = (fn, ms, ...rest) => real(fn, ms >= 1000 ? 25 : ms, ...rest)
  try {
    await body()
  } finally {
    globalThis.setTimeout = real
  }
}

const FILE_ISSUES = [
  ["", "빈 파일이에요. 내용이 있는 CSV를 골라 주세요."],
  ["alpha;beta\n1;2\n3;4", "열이 「;」 로 나뉘어 있어요. 쉼표(,)로 나눈 CSV로 저장해 올려 주세요."],
  ["alpha,beta\n", "제목 줄만 있고 읽을 줄이 없어요."],
  ["alpha,extra\n1,2", "필수 칸이 없어요: beta"],
]

test("CSV: 빈 파일 · 「;」 · 제목 줄만 · 빠진 열은 올리는 순간 까닭 하나를 말하고 「추론하기」 를 끈다", async () => {
  const real = openBoard()
  try {
    for (const [body, why] of FILE_ISSUES) {
      await real.upload(body)
      assert.equal(real.runButton().props.disabled, true, why)
      assert.equal(real.reason(), why)
      const card = real.draw(TableInputCard)
      assert.doesNotMatch(card, /빈 파일|내용이 없어요|「;」|읽을 줄|필수 칸|모두 보여요|줄을 보여요|범위 밖/, why)
      assert.equal(/쓰지 않는 열 1개/.test(card), body.startsWith("alpha,extra"), why)
    }
    assert.deepEqual(real.posts(), [])
  } finally {
    real.close()
  }
})

test("CSV: 다른 탭에서는 단추가 켜지고, 파일을 바꾸면 바로 다시 판정한다. 칸 오류는 누른 뒤에 알린다", async () => {
  const board = openBoard()
  try {
    await board.upload("")
    board.tab("direct")
    assert.equal(board.runButton().props.disabled, false)
    assert.equal(board.reason(), null)
    board.tab("csv")
    assert.equal(board.runButton().props.disabled, true)
    await board.upload("alpha,beta\nword,2")
    assert.equal(board.runButton().props.disabled, false)
    assert.equal(board.reason(), null)
    assert.match(board.draw(TableInputCard), /1줄 모두 보여요/)
    board.runButton().props.onClick()
    await board.view.settle()
    assert.ok(board.view.find(where((el) => el.type === "p" && el.props.children === "고칠 곳이 1칸 있어요.")), "칸 오류는 누른 뒤에 알린다")
    assert.deepEqual(board.posts(), [])
  } finally {
    board.close()
  }
})

test("끄기: 결과 뒤 「CSV로 여러 줄 추론」 을 눌러 결과가 지워져도 「모델 끄기」 가 하나 남는다", async () => {
  const board = openBoard({ serve: () => "on" })
  try {
    board.runButton().props.onClick()
    await board.view.until(() => board.view.find(TableResult), "결과")
    board.view.find(TableNextSteps).props.onCsv()
    await board.view.until(() => !board.view.find(TableResult), "결과 지움")
    assert.equal(board.view.findAll(TableNextSteps).length, 1)
    assert.match(board.draw(TableNextSteps), /모델 끄기/)
  } finally {
    board.close()
  }
})

test("다시 연 화면: 켜져 있으면 읽기만 하고 「모델 끄기」 를 보인다. 꺼짐 · 못 읽음은 지금처럼", async () => {
  for (const [state, button] of [["on", true], ["off", false], [null, false]]) {
    const board = openBoard({ serve: () => state })
    try {
      await board.view.settle()
      assert.equal(/모델 끄기/.test(board.draw(TableNextSteps)), button, String(state))
      assert.doesNotMatch(board.draw(TableRunProgress), /켜는 중|못했어요/, String(state))
      assert.deepEqual(board.posts(), [], String(state))
      assert.equal(board.asked(), 1, String(state))
    } finally {
      board.close()
    }
  }
})

test("다시 연 화면: 켜는 중이면 진행을 보이며 켜질 때까지 되묻고, 「추론하기」 는 잠그지 않는다", async () => {
  await quickly(async () => {
    let state = "waking"
    const board = openBoard({ serve: () => state })
    try {
      await board.view.until(() => /모델을 켜는 중이에요/.test(board.draw(TableRunProgress)), "켜는 중")
      assert.equal(board.runButton().props.disabled, false)
      assert.equal(board.view.find(TableNextSteps), undefined)
      state = "on"
      await board.view.until(() => /모델 끄기/.test(board.draw(TableNextSteps)), "켜짐")
      assert.doesNotMatch(board.draw(TableRunProgress), /켜는 중이에요/)
      assert.deepEqual(board.posts(), [])
    } finally {
      board.close()
    }
  })
})

test("다시 연 화면: 늦게 온 상태 답은 그사이 시작한 추론을 덮지 않고, 추론 중에는 끄기를 누르지 못한다", async () => {
  const late = held()
  const sending = held()
  const board = openBoard({ serve: (n) => (n === 0 ? late.promise : n === 1 ? "on" : sending.promise.then(() => "on")) })
  try {
    board.runButton().props.onClick()
    await board.view.until(() => board.view.find(TableResult), "결과")
    late.release("waking")
    await board.view.settle()
    assert.match(board.draw(TableNextSteps), /모델 끄기/)
    assert.doesNotMatch(board.draw(TableRunProgress), /켜는 중이에요/)

    board.runButton().props.onClick()
    await board.view.until(() => board.view.find(TableNextSteps)?.props.busy, "추론 중")
    const off = renderToStaticMarkup(h(TableNextSteps, board.view.find(TableNextSteps).props))
    assert.match(off, /<button[^>]*disabled=""[^>]*>모델 끄기/)
    sending.release()
  } finally {
    board.close()
  }
})

test("다시 연 화면: 화면을 떠나면 더 묻지 않는다", async () => {
  await quickly(async () => {
    const board = openBoard({ serve: () => "sleeping" })
    await board.view.until(() => /모델을 끄는 중이에요/.test(board.draw(TableRunProgress)), "끄는 중")
    board.view.unmount()
    const before = board.asked()
    await new Promise((done) => setTimeout(done, 120))
    const after = board.asked()
    board.close()
    assert.equal(after, before)
  })
})

test("작업 번호로 다시 연 화면: 결과와 「모델 끄기」 가 함께 있다", async () => {
  const board = openBoard({ serve: () => "on", jobId: 7 })
  try {
    await board.view.until(() => board.view.find(TableResult), "작업 결과")
    await board.view.settle()
    assert.match(board.draw(TableNextSteps), /모델 끄기/)
    assert.deepEqual(board.posts(), [])
  } finally {
    board.close()
  }
})

test("상태 되묻기의 끝: 도중 못 읽음 · 횟수 상한은 「켜는 중」 을 남기지 않고 까닭을 말한다", async () => {
  const watch = async (reads) => {
    const { port, calls } = sleepPort(reads)
    const seen = []
    await run.watchServing(port, (p) => seen.push(p), () => false)
    return { last: seen.at(-1), calls }
  }
  const lost = await watch([serving("waking"), { kind: "error", retryable: false }])
  assert.equal(lost.last.serving, null)
  assert.match(lost.last.error, /모델 상태를 확인하지 못했어요/)
  const stuck = await watch([serving("waking")])
  assert.equal(stuck.calls.serving, 600)
  assert.equal(stuck.last.serving, null)
  assert.match(stuck.last.error, /아직 모델을 켜는 중이에요/)
  assert.match((await watch([serving("waking"), serving("failed")])).last.error, /모델을 켜지 못했어요/)
})

test("다시 연 화면: 켜기를 확인하지 못하고 그만둔 뒤 입력을 바꿔도 「켜는 중」 이 남지 않는다", async () => {
  await quickly(async () => {
    const board = openBoard({ serve: (n) => (n === 0 ? "off" : n === 1 ? "waking" : null) })
    try {
      await board.view.settle()
      board.runButton().props.onClick()
      await board.view.until(() => board.view.find(TableRunProgress).props.view.phase === "failed", "켜기 확인 실패")
      board.card().onChange({ ...board.card().state, rows: [{ alpha: "3", beta: "4" }] })
      await board.view.settle()
      assert.doesNotMatch(board.draw(TableRunProgress), /모델을 켜는 중이에요/)
    } finally {
      board.close()
    }
  })
})
