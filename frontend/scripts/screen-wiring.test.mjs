// 화면이 부품과 실제로 이어져 있나(카드 0360): 4단계 준비 실패 때 펼침 · 학습 결과 화면의 분석 칸.  node --test scripts/screen-wiring.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

import { mount, where } from "./hook-runner.mjs"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")
const NAVIGATION = "data:text/javascript,export const useRouter = () => null, usePathname = () => '/', useSearchParams = () => new URLSearchParams(), notFound = () => null, redirect = () => null"

registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/navigation") return { url: NAVIGATION, shortCircuit: true }
    // 아이콘은 그리지 않는다. ESM 판은 파일이 천 개가 넘어 느려서 한 파일짜리 CJS 판을 읽는다.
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
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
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
const html = (el) => renderToStaticMarkup(el)
const noop = () => {}

globalThis.window = { setTimeout: () => 0, clearTimeout: noop, setInterval: () => 0, clearInterval: noop }
globalThis.EventSource = class {
  addEventListener() {}
  close() {}
}
/** 주소 끝 → 답. 없는 주소는 404. 부른 주소를 돌려준다. */
function serve(answers) {
  const calls = []
  globalThis.fetch = async (url) => {
    const path = String(url)
    calls.push(path)
    const key = Object.keys(answers).find((k) => path.includes(k))
    return key ? Response.json(answers[key]) : Response.json({ error: { code: "x", message: "없음" } }, { status: 404 })
  }
  return calls
}

/* ── 4단계: 준비가 도는 화면에서 실패로 바뀔 때 ── */
const { usePrepExtras } = await load("components/registry-engine/register/prep-extras.tsx")
const { Fold } = await load("components/registry-engine/register/auto-check.tsx")

test("4단계: 준비 중에는 단계 · 로그가 접혀 있다가 실패로 바뀌는 순간 펼쳐지고, 다시 준비하면 접힌다", async () => {
  serve({})
  const result = { ai_model_id: 9, ai_model_version_id: 9, aas_composition_id: 1, aas_instance_id: 0, prepare: { job_id: 5, status: "queued" }, prepare_error: null, skipped: [], dataset: { ai_dataset_id: 1, aid_version_id: 1, name: "d", version: "1", reused: false, notes: [] } }
  const error = { code: "prep.build_failed", message: "", detail: { reasons: ["no_wheel"] } }
  let change
  const Screen = () => {
    const [job, setJob] = React.useState({ job_id: 5, status: "running", error: null })
    change = setJob
    const below = usePrepExtras({ result, modelTitle: "m", jobId: job.job_id, job, version: null, finished: job.status === "failed", onReprepare: noop, reprepare: { busy: false, error: null } })
    return h("div", null, below.job, below.plate)
  }
  const view = mount(Screen)
  // React 와 같은 규칙: key 가 같으면 앞의 접힘 상태가 남고, 새 key 면 defaultOpen 에서 시작한다.
  const shown = new Map()
  const open = () =>
    Object.fromEntries(view.findAll(Fold).map((f) => {
      const was = shown.get(f.props.testId)
      const now = was?.key === f.key ? was : { key: f.key, open: !!f.props.defaultOpen }
      shown.set(f.props.testId, now)
      return [f.props.testId, now.open]
    }))
  await view.settle()
  assert.deepEqual(open(), { "prep-stages": false, "prep-logs": false })
  change({ job_id: 5, status: "failed", error })
  await view.settle()
  assert.deepEqual(open(), { "prep-stages": true, "prep-logs": true })
  change({ job_id: 6, status: "running", error: null })
  await view.settle()
  assert.deepEqual(open(), { "prep-stages": false, "prep-logs": false })
  view.unmount()
})

/* ── 학습 결과 화면 → 「학습 결과 분석」 칸 ── */
const { default: TrainRunPage } = await load("app/training/runs/[id]/page.tsx")
const { TrainRunStatus } = await load("components/deploy-engine/training/train-run-status.tsx")
const { TrainRunAnalysis, RunAnalysisView } = await load("components/deploy-engine/training/train-run-analysis.tsx")

const ANALYSIS = {
  kind: "regression",
  importance: [{ name: "입력1", value: 70 }, { name: "입력2", value: 30 }],
  importanceMethod: null,
  curves: { train: [{ iteration: 0, value: 1 }, { iteration: 9, value: 0.2 }], valid: [{ iteration: 0, value: 1.1 }, { iteration: 9, value: 0.4 }] },
  test: null,
  mape: null,
  mapeSkippedZeroRows: 0,
}

test("학습 결과 화면: 성공한 학습에는 분석 칸이 붙고, 도는 중이거나 실패한 학습에는 없다", async () => {
  const tree = await TrainRunPage({ params: Promise.resolve({ id: "10" }) })
  const status = mount(() => tree).find(TrainRunStatus)
  assert.equal(status.props.jobId, 10)
  for (const [state, expected] of [["succeeded", 1], ["running", 0], ["failed", 0]]) {
    serve({ "/train-runs/10": { job_id: 10, status: state, error: null } })
    const view = mount(TrainRunStatus, status.props)
    await view.until(() => view.findAll(where((el) => el.props["data-testid"] === "train-state")).some((el) => el.props.children !== "상태를 불러오는 중…"), "학습 상태")
    const parts = view.findAll(TrainRunAnalysis)
    assert.equal(parts.length, expected, state)
    if (expected) assert.equal(parts[0].props.jobId, 10)
    view.unmount()
  }
})

/** 접힌 칸을 펼쳐 읽기가 끝난 뒤의 화면 글. */
async function unfold() {
  const view = mount(TrainRunAnalysis, { jobId: 10 })
  const details = () => view.find(where((el) => el.type === "details"))
  assert.equal(details().props.open, false)
  assert.equal(view.find(RunAnalysisView), undefined)
  await view.settle()
  details().props.onToggle({ currentTarget: { open: true } })
  const shown = await view.until(() => view.findAll(RunAnalysisView).find((v) => v.props.value), "분석 읽기")
  view.unmount()
  return html(shown)
}

test("분석 칸: 접힌 채로는 읽지 않고, 펼치면 학습 · 검증 곡선과 변수 중요도를 그린다", async () => {
  const calls = serve({ "/runs/10/analysis": { analysis: ANALYSIS } })
  const closed = mount(TrainRunAnalysis, { jobId: 10 })
  await closed.settle()
  closed.unmount()
  assert.deepEqual(calls, [])
  const s = await unfold()
  assert.match(s, /data-lines="2"/)
  assert.match(s, /data-bars="2"/)
  assert.equal(calls.length, 1, "분석에 곡선이 있으면 출력 줄을 읽지 않는다")
})

test("분석 칸: 분석 파일이 없으면 출력 줄의 학습 곡선을 그리고, 그것도 없으면 없다고 말한다", async () => {
  const line = (seq, text) => ({ seq, at: "2026-12-17T08:38:24Z", attempt: 1, origin: "container", text })
  const page = (lines) => ({ lines, truncated: false, dropped_lines: 0, next_after: lines.length, more: false, finished: true, expired: false })
  serve({ "/runs/10/analysis": { analysis: null }, "/train-runs/10/logs": page([line(1, "0:\tlearn: 0.9"), line(2, "9:\tlearn: 0.3")]) })
  const s = await unfold()
  assert.match(s, /data-lines="1"/)
  assert.doesNotMatch(s, /변수 중요도/)
  serve({ "/runs/10/analysis": { analysis: null }, "/train-runs/10/logs": page([]) })
  assert.match(await unfold(), /보여 줄 분석 결과가 없어요/)
})
