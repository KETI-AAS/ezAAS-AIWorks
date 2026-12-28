// 학습 화면: 학습 못 하는 까닭 · 학습 계약 읽기 · 진행 기록 글(카드 0368).  node --test scripts/training-screens.test.mjs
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
    // 일 목록 Provider 없이 6단계를 그린다
    if (spec.endsWith("/background-job-provider")) return { url: "data:text/javascript,export const useBackgroundJobs = () => ({})", shortCircuit: true }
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
/** 주소에 든 글 → 답. 없는 주소는 404. */
function serve(answers) {
  const calls = []
  globalThis.fetch = async (url, init = {}) => {
    const path = String(url)
    calls.push(`${init.method ?? "GET"} ${path}`)
    const key = Object.keys(answers).find((k) => path.includes(k))
    return key ? Response.json(answers[key]) : Response.json({ error: { code: "x", message: "없음" } }, { status: 404 })
  }
  return calls
}

/* ── 학습할 수 없는 모델 ── */
const { useTrainContract } = await load("hooks/use-train-contract.ts")
const { trainBlock } = await load("lib/training/train-block.ts")

const contract = (v, over = {}) => ({ ai_model_version_id: v, trainable: false, reason: "not_prepared", algorithm: null, framework: null, problem_type: null, features: [], target: null, params: [], provenance: "real", ...over })
const ready = (v) => contract(v, { trainable: true, reason: null, algorithm: "catboost", problem_type: "regression", target: { name: "y" } })
const version = (over = {}) => ({ prepare: { job_id: 1, status: "succeeded" }, readiness: { state: "risk", missing: [], conflicts: {} }, serving: { state: "x" }, ...over })
const conflicts = { file_extension: { aas: "onnx", file: "pkl", chosen: "file" }, odd_engine_key: { zz: 1 } }

test("학습 못 하는 까닭: 엇갈림 · 검사 실패 · 검사 중 · 모름", () => {
  const risk = trainBlock(contract(5), version({ readiness: { state: "risk", missing: [], conflicts } }))
  assert.match(risk.text, /엇갈려 학습할 수 없습니다/)
  assert.deepEqual(risk.rows.map((r) => r.label), ["파일 형식", "그 밖의 항목"])
  assert.doesNotMatch(JSON.stringify(risk), /file_extension|odd_engine_key|zz|not_prepared/)
  assert.match(trainBlock(contract(5), version({ prepare: { status: "failed", error: { code: "prep.x" } } })).text, /검사에 실패/)
  assert.match(trainBlock(contract(5), version({ prepare: { status: "running" }, readiness: { state: "risk", conflicts } })).text, /검사가 진행 중/)
  assert.match(trainBlock(contract(5), null).text, /등록 검사가 끝나지 않아/)
  assert.equal(trainBlock(ready(5), null), null)
})

test("학습 계약 읽기: 판을 바꾼 직후에는 앞 판의 답을 쓰지 않는다", async () => {
  serve({ "model-versions/5/train-contract": contract(5), "model-versions/6/train-contract": ready(6), "model-versions/5": version({ readiness: { state: "risk", conflicts } }) })
  const seen = []
  const props = { id: 6 }
  const Probe = (p) => {
    const [id, set] = React.useState(p.id)
    const gate = useTrainContract(id)
    seen.push([id, gate.kind, gate.view?.ai_model_version_id])
    return h("button", { onClick: set, "data-kind": gate.kind })
  }
  const view = mount(Probe, props)
  const button = () => view.find("button")
  assert.equal(button().props["data-kind"], "loading")
  await view.until(() => button().props["data-kind"] === "ok", "읽음")
  button().props.onClick(5)
  await view.until(() => seen.at(-1)[2] === 5, "다시 읽음")
  assert.deepEqual([...new Set(seen.filter(([id]) => id === 5).map(([, k, v]) => `${k}:${v}`))], ["loading:undefined", "ok:5"])
  button().props.onClick(7)
  await view.until(() => button().props["data-kind"] === "fail", "못 읽음")
})

/* ── 7단계 결과 화면 ── */
const { TrainLog } = await load("components/deploy-engine/training/train-log.tsx")
const { provenanceView } = await load("lib/training/run-view.ts")

const WORKER = "wk-secret-77"
const report = {
  run: { train_run_id: 8, ai_ready_dataset_id: 7, status: "claimed", worker_id: WORKER, claimed_at: "2026-01-02T03:04:05Z", started_at: "2026-01-02T03:04:06Z", finished_at: "2026-01-02T03:05:06Z", error_message: `claimed by ${WORKER}`, error_detail: { worker_id: WORKER } },
  recipe: { algorithm: "catboost", hyperparameters: { depth: 4 }, target_name: "y", problem_type: "regression", split_method: "random", train_ratio: 0.7, valid_ratio: 0.1, test_ratio: 0.2 },
  result: { provenance: "real", primary_metric_name: "rmse", primary_metric_value: 0.125, metrics: { rmse: 0.125 }, input_row_count: 200, produced_model_version_id: 12, worker_id: WORKER },
  model_file: { found_by: "real", content_hash: "abc123" },
  events: [{ from_status: "queued", to_status: "claimed", reason: "claimed", detail: WORKER, created_at: "2026-01-02T03:04:05Z" }],
  container: { status: "real", image: "host-pc/real" },
  log: `claimed ${WORKER}`,
}

test("진행 기록에 작업기 번호 · 엔진 낱말이 없고, 실제 값이면 출처 배지가 없다", () => {
  const out = html(h(TrainLog, { report }))
  for (const bad of [WORKER, "run.", "claimed", "real", "worker_id", "번호를 알려"]) assert.ok(!out.includes(bad), bad)
  assert.equal(provenanceView({ status: "succeeded", provenance: "real" }), null)
})

test("결과 화면: 모델 파일 줄은 이름과 크기만 말한다", async () => {
  const { TrainResultPanel } = await load("components/deploy-engine/training/train-result-panel.tsx")
  serve({ "train-runs/8/report": { ...report, model_file: { ...report.model_file, file_state: "present", file_name: "model.zip", size_bytes: 10 } } })
  const view = mount(TrainResultPanel, { jobId: 8, status: "succeeded" })
  const slot = where((el) => el.props["data-testid"] === "train-result-slot")
  await view.until(() => html(view.find(slot)).includes("model.zip"), "보고")
  const out = html(view.find(slot))
  assert.match(out.replace(/<!-- -->/g, ""), /model\.zip · 10 바이트<\/p>/)
  assert.doesNotMatch(out, /<p[^>]*>\s*sha256 <code/)
  view.unmount()
})

test("학습 설정: 「통과 기준 정하기」 이름표가 그 체크 칸을 가리킨다", async () => {
  const { ValidationFields } = await load("components/deploy-engine/training/train-settings-fields.tsx")
  const out = html(h(ValidationFields, { form: { validationOn: false }, set: () => {}, errors: {}, list: { metrics: { regression: [{ name: "rmse", higher_is_better: false }] } }, problemType: "regression" }))
  const id = /<label[^>]*\sfor="([^"]+)"/.exec(out)[1]
  assert.equal(out.split(` id="${id}"`).length - 1, 1)
})
