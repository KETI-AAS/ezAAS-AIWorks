// 학습 화면: 전처리 이어 확인 · 학습 못 하는 모델 막기 · 결과 화면 글 · 이름표 · 떠나기 창(카드 0368).  node --test scripts/training-screens.test.mjs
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
const noop = () => {}
const textOf = (el) => html(el).replace(/<[^>]+>/g, " ")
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

/* ── 5단계 전처리: 떠났다 돌아와도 한 번만 부른다 ── */
const live = await load("components/dataset-engine/training-data/live-steps.tsx")
const engine = await load("lib/training-dataset-engine.ts")

test("전처리: 끊기면 작업 번호와 함께 이어 확인한다고 보이고, 돌아온 화면은 또 부르지 않으며, 상한 뒤에는 읽기 단추를 준다", async () => {
  let now = 0
  let release
  engine.generateClock.now = () => now
  engine.generateClock.sleep = () => new Promise((ok) => (release = ok))
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push(init.method)
    if (init.method === "POST") return Response.json({ error: { code: "dataset_engine.unreachable", message: "끊김" } }, { status: 503 })
    return Response.json({ current_step: "standard_ready", ai_ready_dataset_id: null, last_validation: null })
  }
  const session = { buildId: "bld_screen", requirements: { model: { id: "reg-1", name: "시험", task: "regression" } }, legacy: { record_count: 3, column_count: 2 } }
  const props = { session, rows: [], dataset: null, onGenerated: noop, onBack: noop, onNext: noop }
  const waiting = where((el) => el.props["data-testid"] === "preprocess-waiting")

  const first = mount(live.LivePreprocessingStep, props)
  await first.until(() => first.find(waiting), "이어 확인 글")
  assert.ok([first.find(waiting).props.children].flat().join("").includes("bld_screen"))
  first.unmount()

  const again = mount(live.LivePreprocessingStep, props)
  await again.until(() => again.find(waiting), "돌아온 화면의 이어 확인 글")
  assert.equal(calls.filter((m) => m === "POST").length, 1)

  now = 32 * 60_000
  release()
  const button = await again.until(() => again.find(where((el) => el.props["data-testid"] === "preprocess-check")), "상태 다시 확인 단추")
  button.props.onClick()
  await again.settle()
  assert.equal(calls.filter((m) => m === "POST").length, 1)
  again.unmount()
})

/* ── 1 · 6단계: 학습할 수 없는 모델 ── */
const { ModelSelectionStep } = await load("components/deploy-engine/training/model-selection-step.tsx")
const { TrainingWorkbench } = await load("components/deploy-engine/training/training-workbench.tsx")
const { LiveTrainRunStep } = await load("components/deploy-engine/training/live-train-run.tsx")
const { ModelContract } = await load("components/deploy-engine/training/train-model-section.tsx")
const { useTrainContract, useTrainGate } = await load("hooks/use-train-contract.ts")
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

test("판정 훅: 읽는 중에는 확인, 못 읽으면 막지 않고, 판을 바꾼 직후에는 앞 판의 답을 쓰지 않는다", async () => {
  serve({ "model-versions/5/train-contract": contract(5), "model-versions/6/train-contract": ready(6), "model-versions/5": version({ readiness: { state: "risk", conflicts } }) })
  const seen = []
  const props = { id: 6 }
  const Probe = (p) => {
    const [id, set] = React.useState(p.id)
    const gate = useTrainGate(id, useTrainContract(id))
    seen.push([id, gate.kind])
    return h("button", { onClick: set, "data-kind": gate.kind })
  }
  const view = mount(Probe, props)
  const button = () => view.find("button")
  assert.equal(button().props["data-kind"], "checking")
  await view.until(() => button().props["data-kind"] === "open", "열림")
  button().props.onClick(5)
  await view.until(() => button().props["data-kind"] === "blocked", "막힘")
  assert.deepEqual([...new Set(seen.filter(([id]) => id === 5).map(([, k]) => k))], ["checking", "blocked"])
  button().props.onClick(7)
  await view.settle()
  assert.equal(button().props["data-kind"], "open", "계약을 못 읽으면 막지 않는다")
})

test("1단계: 막힌 모델은 다음이 꺼지고 까닭이 보이며, 주소로 미리 고른 모델도 다음 단계로 못 넘어간다", async () => {
  const base = { selectedModelId: "reg-5", onSelect: noop, onNext: noop, onlyModels: [] }
  const blocked = html(h(ModelSelectionStep, { ...base, gate: { kind: "blocked", text: "시험 까닭", rows: [] } }))
  assert.match(blocked, /시험 까닭/)
  assert.match(blocked, /disabled=""[^>]*>선택한 모델로 진행하기/)
  assert.match(html(h(ModelSelectionStep, { ...base, gate: { kind: "checking" } })), /disabled=""[^>]*>확인하는 중/)

  serve({ "model-versions/5/train-contract": contract(5), "model-versions/5": version() })
  const model = { id: "reg-5", name: "시험", dataType: "정형" }
  const view = mount(TrainingWorkbench, { catalog: { models: [model], datasetNames: {}, choices: [] }, preselect: "reg-5", datasetEngineLive: true })
  const step = () => view.find(ModelSelectionStep)
  await view.until(() => step().props.gate.kind === "blocked", "미리 고른 모델의 판정")
  step().props.onNext()
  view.find(where((el) => el.props.onStepClick)).props.onStepClick(2)
  await view.settle()
  assert.ok(step(), "1단계에 머문다")
})

test("6단계: 1단계와 같은 글을 보이고 엔진 까닭 낱말은 보이지 않는다", async () => {
  const text = textOf(h(ModelContract, { state: { kind: "ok", view: contract(5) }, block: { text: "등록 내용과 모델이 엇갈려 학습할 수 없습니다.", rows: [] } }))
  assert.match(text, /엇갈려 학습할 수 없습니다/)
  assert.doesNotMatch(text, /not_prepared/)
  serve({ "model-versions/5/train-contract": contract(5), "model-versions/5": version({ readiness: { state: "risk", conflicts } }), "train-algorithms": { algorithms: [] } })
  const view = mount(LiveTrainRunStep, { composition: 1, versionId: 5, aiReady: null, onBack: noop, onStarted: noop })
  await view.until(() => view.find(ModelContract).props.block, "6단계 까닭")
  assert.match(view.find(ModelContract).props.block.text, /엇갈려/)
  view.unmount()
})

/* ── 7단계 결과 화면 ── */
const { TrainResultRows } = await load("components/deploy-engine/training/train-result-rows.tsx")
const { TrainResultPanel } = await load("components/deploy-engine/training/train-result-panel.tsx")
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

test("결과 화면: 사용자 요약만 보이고 작업기 번호 · 원값 · 엔진 칸 이름은 글에도 속성에도 없다", () => {
  const out = html(h("div", null, h(TrainResultRows, { report }), h(TrainLog, { report })))
  for (const bad of [WORKER, "run.", "claimed", "real", "worker_id", "번호를 알려"]) assert.ok(!out.includes(bad), bad)
  for (const good of ["쓴 데이터", "정답 열", "학습 설정", "나눈 비율", "RMSE 0.125", "모델 버전 12", "시작 시각", "끝난 시각", "자세히", "abc123"]) assert.ok(out.includes(good), good)
  assert.match(out, /data-testid="report-row-312"/)
  assert.doesNotMatch(out, /<details[^>]*open/)
  assert.equal(provenanceView({ status: "succeeded", provenance: "real" }), null)
  assert.ok(!textOf(h(TrainResultPanel, { jobId: 8, status: null })).includes("지울 칸"))
})

test("결과 화면: 보고를 읽은 뒤의 화면 전체에도 내부 값이 없다", async () => {
  serve({ "train-runs/8/report": { ...report, model_file: { ...report.model_file, file_state: "present", file_name: "model.zip", size_bytes: 10 } } })
  const view = mount(TrainResultPanel, { jobId: 8, status: "succeeded" })
  const download = where((el) => el.props["data-testid"] === "train-result-slot")
  await view.until(() => html(view.find(download)).includes("train-summary"), "보고")
  const out = html(view.find(download))
  assert.match(out, /model\.zip/)
  for (const bad of [WORKER, "run.", "claimed", "real", "worker_id", "찾은 길", "번호를 알려"]) assert.ok(!out.includes(bad), bad)
})

/* ── 6단계 이름표 ── */
const { LockedFields, ParamFields, SplitFields, ValidationFields } = await load("components/deploy-engine/training/train-settings-fields.tsx")
const { DatasetField } = await load("components/deploy-engine/training/train-dataset-field.tsx")
const { ModelPicker } = await load("components/deploy-engine/training/train-model-section.tsx")

test("이름표: 모든 label 의 for 가 실제 칸 id 하나와 맞고, 도움말 · 오류가 이어진다", () => {
  const form = { composition: "", dataset: "", params: {}, splitMethod: "time_based", timeColumn: "", ratioTrain: "0.7", ratioValid: "0.1", ratioTest: "0.2", seed: "42", gpus: "0", validationOn: true, metric: "rmse", threshold: "" }
  const list = { algorithms: [], split_methods: ["random", "time_based"], metrics: { regression: [{ name: "rmse", higher_is_better: false }] } }
  const common = { form, set: noop, errors: { seed: "시험 오류", dataset: "시험 오류" } }
  const sources = [{ kind: "idle" }, { kind: "loading" }, { kind: "list", items: [] }, { kind: "empty", reason: "없음" }, { kind: "blocked", reason: "막힘" }, { kind: "fail", message: "실패", code: null }]
  const out = html(
    h("div", null,
      h(ModelPicker, { choices: { rows: [] }, value: "", onChange: noop }),
      h(LockedFields, { locked: { versionId: 1, algorithm: "catboost", problemType: "regression", target: "y", params: [] }, errors: {} }),
      h(ParamFields, { ...common, params: [{ name: "depth", type: "int", default: 6 }, { name: "mode", type: "choice", default: "a", choices: ["a", "b"] }] }),
      h(SplitFields, { ...common, list }),
      h(ValidationFields, { ...common, list, problemType: "regression" }),
      ...sources.map((source, i) => h(DatasetField, { key: i, source, value: "", onChange: noop, error: common.errors.dataset })),
    ),
  )
  const labels = out.match(/<label[^>]*>/g)
  assert.ok(labels.length >= 19, String(labels.length))
  const ids = [...out.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
  for (const label of labels) {
    const target = /\sfor="([^"]+)"/.exec(label)?.[1]
    assert.ok(target, label)
    assert.equal(ids.filter((id) => id === target).length, 1, label)
  }
  for (const m of out.matchAll(/aria-describedby="([^"]+)"/g)) for (const id of m[1].split(" ")) assert.ok(ids.includes(id), id)
  assert.match(out, /aria-describedby="[^"]*-error"/)
  assert.match(out, /aria-describedby="[^"]*-hint/)
})

/* ── 떠나기 창 ── */
const { leavePrompt, navigatePrompt } = await load("lib/jobs/leave-guard.ts")

test("떠나기 창: 도는 일이 학습이면 계속된다는 글, 섞이거나 끊기는 일은 지금 글", () => {
  const job = (type, over = {}) => ({ id: type, type, status: "running", title: "t", updatedAt: 1, ...over })
  for (const prompt of [navigatePrompt, leavePrompt]) {
    assert.match(prompt([job("training")]).message, /^학습은 계속됩니다 · 결과는 마이페이지에서 볼 수 있습니다/)
    assert.match(prompt([job("training"), job("prep")]).message, /진행 중인 일 2 개/)
  }
  assert.match(navigatePrompt([job("upload", { stopsOnNavigate: true })]).message, /추론은 다시 실행해야/)
  assert.match(leavePrompt([job("upload", { breaksOnLeave: true })]).message, /끊깁니다/)
})

/* ── 2단계: 명판에 입력이 제대로 적혀 있지 않은 모델 ── */
test("2단계: 입력이 적혀 있지 않은 명판은 표 위에 알리고, 적힌 명판에는 알리지 않으며 다른 경고 줄은 보이지 않는다", async () => {
  const panel = async (version, notice) => {
    serve({
      [`catalog/models/${version}`]: { environment: {} },
      "requirements/parse": {
        requirement_set_id: "req_x", model_name: "시험", model_version: "1", input_notice: notice, warnings: ["RowFormat: 자료형 미확인"],
        inputs: [{ input_id: "in_01", order_index: 0, name: "RowFormat", display_name: null, definition: null, semantic_id: null, is_required_input: true, role: "input", attributes: {} }],
      },
    })
    const model = { id: `reg-${version}`, name: "시험", dataType: "정형" }
    const view = mount(live.LiveUploadStep, { model, session: null, onConnected: noop, onReset: noop, onBack: noop, onNext: noop })
    const found = where((el) => el.props.requirements && "needsAas" in el.props)
    await view.until(() => view.find(found), "요구조건")
    const text = textOf(view.find(found))
    view.unmount()
    return text
  }
  const warned = await panel(71, "inputs_not_defined")
  assert.match(warned, /입력 항목이 제대로 적혀 있지 않아요[\s\S]*Dimension1, Dimension2[\s\S]*다시 등록해 주세요[\s\S]*RowFormat/)
  assert.doesNotMatch(warned, /자료형 미확인/)
  const clean = await panel(72, null)
  assert.match(clean, /RowFormat/)
  assert.doesNotMatch(clean, /제대로 적혀 있지 않아요|자료형 미확인/)
})
