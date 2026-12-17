// 학습 화면: 단계 규칙 · 설정과 요청 본문 · 꺼진 까닭 · 상태 글 · 등록 · 저장해 둔 기록. 의존 없음:  node --test scripts/training.test.mjs
import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")
const stub = (source) => `data:text/javascript,${encodeURIComponent(source)}`

registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/navigation") return { url: stub("export const useRouter = () => ({ replace() {} }); export const useSearchParams = () => new URLSearchParams(globalThis.__search ?? '')"), shortCircuit: true }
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
const sampleTraining = async () => (await (await load("lib/data-source/sample.ts")).sample.training()).data
const tableInfo = async () => (await sampleTraining()).info["table-sample-full"]
const finishedRun = async () => (await sampleTraining()).replay["table-sample-full"].frames.at(-1)

// ---- 단계 사이 규칙 · 파일

test("갈 수 있는 단계: 파일이 있어야 셋째 · 넷째, 완료로 읽힌 학습이 있어야 다섯째", async () => {
  const { reachable, STEPS } = await load("lib/works/train/flow.ts")
  const open = (p) => STEPS.filter((s) => reachable(s.key, p)).map((s) => s.key)
  const run = (status) => ({ job: { status } })
  assert.deepEqual(open({ hasFile: false, run: null, resultLink: false }), ["model", "data"])
  assert.deepEqual(open({ hasFile: true, run: null, resultLink: false }), ["model", "data", "prep", "train"])
  assert.deepEqual(open({ hasFile: true, run: run("running"), resultLink: false }), ["model", "data", "prep", "train"])
  assert.deepEqual(open({ hasFile: true, run: run("failed"), resultLink: false }), ["model", "data", "prep", "train"])
  assert.deepEqual(open({ hasFile: true, run: run("succeeded"), resultLink: false }), STEPS.map((s) => s.key))
  assert.deepEqual(open({ hasFile: false, run: null, resultLink: true }), ["model", "data", "result"])
})

test("올린 파일의 열 수 · 행 수는 CSV 를 읽은 값이고, 못 읽으면 까닭이 남는다", async () => {
  const { readFile, readText, MAX_READ_BYTES } = await load("lib/works/train/file-read.ts")
  assert.deepEqual(readText('a,b,c\n1,"two,\nlines",3\n4,5,6\n'), { kind: "ok", headers: ["a", "b", "c"], rowCount: 2, head: [["1", "two,\nlines", "3"], ["4", "5", "6"]] })
  const many = readText(["x", ...Array.from({ length: 1234 }, (_, i) => String(i))].join("\n"))
  assert.equal(many.rowCount, 1234)
  assert.equal(many.head.length, 5)
  assert.equal(readText("").kind, "unknown")
  const file = (name, size, body) => ({ name, size, text: body })
  assert.match((await readFile(file("a.zip", 10, async () => { throw new Error("읽으면 안 됨") }))).why, /CSV 파일이 아니라서/)
  assert.match((await readFile(file("a.csv", MAX_READ_BYTES + 1, async () => { throw new Error("읽으면 안 됨") }))).why, /25MB/)
  assert.match((await readFile(file("a.csv", 10, async () => { throw new Error("x") }))).why, /읽지 못했어요/)
})

test("열 짝: 같은 이름만 저절로 이어지고, 맞히는 열은 맨 아래 줄", async () => {
  const { initialMapping, mappingRows } = await load("lib/works/train/flow.ts")
  const info = await tableInfo()
  const read = { kind: "ok", headers: ["sample_temp", "rpm_value", "sample_wear"], rowCount: 3, head: [] }
  const mapping = initialMapping(info, read)
  assert.deepEqual(mapping, { sample_temp: "sample_temp", sample_wear: "sample_wear" })
  const rows = mappingRows(info, mapping)
  assert.deepEqual(rows.map((r) => [r.name, r.role, r.column]), [["sample_temp", "input", "sample_temp"], ["sample_speed", "input", null], ["sample_load", "input", null], ["sample_wear", "target", "sample_wear"]])
  assert.deepEqual(initialMapping(null, read), {})
  assert.deepEqual(initialMapping(info, { kind: "unknown", why: "" }), {})
})

test("학습 갈래는 추론과 같은 규칙: 이상 탐지가 아닌 표 모델이 사진 학습으로 뜨지 않는다", async () => {
  const data = await sampleTraining()
  const table = data.models.find((m) => m.id === "table-sample-full")
  assert.equal(table.task, "Regression")
  const { laneOf } = await load("lib/works/inference-lane.ts")
  const { DataStep } = await load("components/works/training-steps/data-step.tsx")
  const shown = (dataType) => text(render(DataStep, { lane: laneOf(dataType, null), file: null, read: null, onPick: noop, onClear: noop, onNext: noop }))
  assert.match(shown(table.dataType), /기록을 올려 주세요/)
  assert.doesNotMatch(shown(table.dataType), /사진/)
  assert.match(shown("이미지"), /사진을 올려 주세요/)
  assert.match(shown("텍스트"), /학습할 데이터를 올려 주세요/)
  assert.doesNotMatch(shown("텍스트"), /사진|센서/)
})

// ---- 설정 · 요청 본문

test("처음 값: 반복 횟수는 AAS 값, 나머지는 엔진 기본값, 분할은 70 · 10 · 20, 문턱은 꺼짐", async () => {
  const { initialForm, sourceText } = await load("lib/works/train/settings.ts")
  const info = await tableInfo()
  const form = initialForm(info)
  assert.deepEqual(form.params, { iterations: "300", depth: "6", learning_rate: "0.1" })
  assert.deepEqual(form.split, [70, 10, 20])
  assert.equal(form.thresholdOn, false)
  assert.equal(form.datasetId, null)
  const [iterations, depth] = info.contract.params
  assert.equal(sourceText(iterations, info.aasParams, "300"), "출처: AAS (모델 학습 설정)")
  assert.equal(sourceText(iterations, info.aasParams, "400"), "출처: 직접 입력 · AAS 값은 300")
  assert.equal(sourceText(depth, info.aasParams, "6.0"), "출처: 엔진 기본값 6")
  assert.equal(sourceText(depth, info.aasParams, "8"), "출처: 직접 입력 · 엔진 기본값은 6")
})

test("요청 본문: 분할 0.7 · 0.1 · 0.2, 엔진 기본값과 다른 설정만, GPU 0", async () => {
  const { initialForm, buildBody } = await load("lib/works/train/settings.ts")
  const info = await tableInfo()
  assert.deepEqual(buildBody(info, { ...initialForm(info), datasetId: 7 }), {
    aas_composition_id: 1,
    ai_model_version_id: 1,
    ai_ready_dataset_id: 7,
    algorithm: "catboost",
    hyperparameters: { iterations: 300 },
    target_name: "sample_wear",
    problem_type: "regression",
    split: { method: "random", train_ratio: 0.7, valid_ratio: 0.1, test_ratio: 0.2, random_seed: 42 },
    requested_gpus: 0,
    validation: null,
  })
  const edited = buildBody(info, { ...initialForm(info), datasetId: 7, seed: "", params: { iterations: "500", depth: "8", learning_rate: "0.10" }, thresholdOn: true, metric: "r2", threshold: "0.8" })
  assert.deepEqual(edited.hyperparameters, { depth: 8 })
  assert.equal(edited.split.random_seed, null)
  assert.deepEqual(edited.validation, { metric: "r2", threshold: 0.8 })
})

test("쓸 수 없는 값이 하나라도 있으면 본문을 만들지 않는다", async () => {
  const { initialForm, buildBody, splitError, paramError } = await load("lib/works/train/settings.ts")
  const info = await tableInfo()
  const ok = { ...initialForm(info), datasetId: 7 }
  for (const bad of [{ datasetId: null }, { split: [70, 20, 20] }, { split: [96, 2, 2] }, { seed: "1.5" }, { thresholdOn: true }, { params: { ...ok.params, iterations: "" } }, { params: { ...ok.params, depth: "99" } }])
    assert.equal(buildBody(info, { ...ok, ...bad }), null, JSON.stringify(bad))
  assert.equal(splitError([70, 10, 20]), null)
  assert.equal(paramError(info.contract.params[0], "12.5"), "정수로 적어 주세요.")
  assert.equal(paramError(info.contract.params[1], "99"), "1 이상 16 이하로 적어 주세요.")
})

test("반복 횟수는 숫자 칸이다: 빠른 · 정밀 라디오와 Epoch 막대가 없고 GPU 칸도 없다", async () => {
  const { TrainStep } = await load("components/works/training-steps/train-step.tsx")
  const { initialForm, countLabel } = await load("lib/works/train/settings.ts")
  const data = await sampleTraining()
  const info = data.info["table-sample-full"]
  const html = render(TrainStep, { model: data.models.at(-1), dataset: null, fileName: "a.csv", info, form: initialForm(info), onForm: noop, blocked: null, run: null, onStart: noop, onRead: noop, onCancel: noop, onSettings: noop, onResult: noop, onGo: noop })
  assert.match(html, /<input type="number" min="10" max="5000" step="1"[^>]*value="300"/)
  assert.match(text(html), /반복 횟수 \(Iterations\).*10 이상 5000 이하.*출처: AAS.*왜: 많을수록 오래 걸리고/)
  assert.doesNotMatch(html, /type="range"|role="radio"|GPU/)
  assert.doesNotMatch(text(html), /빠른 학습|정밀 학습|Epoch|Fine-tuning/)
  assert.equal(countLabel("xgboost"), "트리 개수 (Estimators)")
})

// ---- 시작이 꺼진 까닭

test("시작이 꺼진 까닭은 위에서부터 첫 하나이고, 다 갖추면 없다", async () => {
  const { blockedReason, startRefusal } = await load("lib/works/train/blocked.ts")
  const { initialForm } = await load("lib/works/train/settings.ts")
  const info = await tableInfo()
  const ready = { ...initialForm(info), datasetId: 7 }
  const why = (over) => blockedReason({ info, form: ready, unmapped: 0, canRun: true, ...over })
  assert.equal(why({}), null)
  assert.equal(why({ info: null, unmapped: 2 }).text, "이 모델의 학습 정보가 아직 없어요.")
  assert.equal(why({ canRun: false, unmapped: 2 }).text, "AI 엔진이 아직 연결되지 않았어요.")
  assert.deepEqual([why({ unmapped: 2 }).text, why({ unmapped: 2 }).go], ["모델 입력 2칸에 짝지은 열이 없어요.", "prep"])
  assert.equal(why({ info: { ...info, datasets: [] } }).go, "register")
  assert.equal(why({ form: { ...ready, datasetId: null } }).text, "학습 데이터를 고르지 않았어요.")
  assert.equal(why({ form: { ...ready, params: { ...ready.params, depth: "0" } } }).text, "트리 깊이 (Depth) 값을 쓸 수 없어요.")
  assert.equal(why({ form: { ...ready, split: [70, 20, 20] } }).text, "데이터 분할 비율을 쓸 수 없어요.")
  assert.equal(why({ form: { ...ready, thresholdOn: true } }).text, "합격 문턱이 비어 있어요.")
  assert.match(startRefusal("training.env_profile_missing"), /실행 환경이 없어요/)
  assert.doesNotMatch(startRefusal("training.bad_input"), /실행 환경/)
})

test("엔진이 학습 못 함이라 답한 낱말 열 개에 까닭 · 할 일이 있고, 모르는 낱말도 막는다", async () => {
  const { blockedReason, REASONS } = await load("lib/works/train/blocked.ts")
  const { initialForm } = await load("lib/works/train/settings.ts")
  const info = await tableInfo()
  assert.deepEqual(Object.keys(REASONS).sort(), ["algorithm_unknown", "class_unsupported", "feature_type_unsupported", "labels_missing", "no_features", "not_prepared", "not_tabular", "problem_type_missing", "problem_type_unsupported", "target_missing"])
  for (const reason of [...Object.keys(REASONS), "new_word", "constructor"]) {
    const b = blockedReason({ info: { ...info, contract: { ...info.contract, trainable: false, reason } }, form: initialForm(info), unmapped: 0, canRun: true })
    assert.ok(b.text && b.fix, reason)
    assert.doesNotMatch(b.text + b.fix, /new_word|constructor|function/)
  }
})

// ---- 진행 · 결과 · 등록

test("진행은 엔진이 센 값만: 없으면 「아직 없음」, 다 셌는데 실행 중이면 거두는 중", async () => {
  const { progressOf, statusText } = await load("lib/works/train/run-view.ts")
  assert.equal(progressOf({ status: "running" }), null)
  assert.equal(progressOf({ status: "running", processed: 5, total: null }), null)
  assert.deepEqual(progressOf({ status: "running", processed: 120, total: 300 }), { done: 120, total: 300, percent: 40 })
  assert.equal(statusText({ status: "running", processed: 300, total: 300 }), "반복은 끝났고 결과를 거두는 중이에요")
  assert.equal(statusText({ status: "running", processed: 299, total: 300 }), "학습하는 중")
  const { TrainStep } = await load("components/works/training-steps/train-step.tsx")
  const { initialForm } = await load("lib/works/train/settings.ts")
  const data = await sampleTraining()
  const bare = { jobId: 1, job: { job_id: 1, status: "running" }, logs: null, report: null, datasetName: null, trainRows: null, testRows: null, createdBy: null, note: null }
  const t = text(render(TrainStep, { model: data.models[0], dataset: null, fileName: null, info: null, form: initialForm(null), onForm: noop, blocked: null, run: bare, onStart: noop, onRead: noop, onCancel: noop, onSettings: noop, onResult: noop, onGo: noop }))
  assert.match(t, /진행률 아직 없음.*학습 로그 아직 없음/)
  assert.match(t, /상태 새로 읽기.*학습 멈추기/)
  assert.doesNotMatch(t, /반복 \d/)
})

test("저장해 둔 기록은 읽을 때 한 칸씩 가고, 멈추면 더 가지 않는다", async () => {
  const { replayPort } = await load("lib/works/train/replay.ts")
  const replay = (await sampleTraining()).replay["table-sample-full"]
  const port = replayPort(replay, "고른 데이터셋")
  // 모든 부름이 약속이고 엔진 부름과 같은 결과 꼴이다. 견본 포트는 스스로 다시 읽는 간격(pause)을 주지 않는다.
  const got = async (call) => {
    const answer = await call
    assert.equal(answer.kind, "ok")
    return answer.data
  }
  assert.equal(port.pause, undefined)
  const seen = []
  for (const call of [port.start, port.read, port.read, port.read, port.read]) {
    const s = await got(call())
    seen.push(`${s.job.status} ${s.job.processed}`)
  }
  assert.deepEqual(seen, ["queued null", "running 120", "running 300", "succeeded 300", "succeeded 300"])
  assert.equal((await got(port.read())).datasetName, "고른 데이터셋")
  assert.equal((await got(port.cancel())).job.status, "succeeded")
  await port.start()
  await port.read()
  assert.equal((await got(port.cancel())).job.status, "canceled")
  assert.equal((await got(port.read())).job.status, "canceled")
  assert.equal((await got(port.start())).job.status, "queued")
})

test("등록 단추는 묶음 · 판정 · 이름을 다 아는 완료에서만 켜지고, 이름은 「프레임워크 학습 n」", async () => {
  const { registerView } = await load("lib/works/train/register-view.ts")
  const done = await finishedRun()
  assert.deepEqual(registerView(done), { kind: "not_set", draft: { name: "CatBoost 학습 12", taskType: "Regression" }, note: "합격 기준 없이 학습했어요. 숫자를 보고 직접 판단해 주세요." })
  const withResult = (over) => registerView({ ...done, report: { ...done.report, result: { ...done.report.result, ...over } } })
  assert.equal(withResult({ validation_verdict: "passed" }).kind, "ready")
  assert.equal(withResult({ validation_verdict: "below_threshold" }).kind, "below_threshold")
  assert.equal(withResult({ validation_verdict: "maybe" }).kind, "blocked")
  assert.equal(withResult({ produced_model_version_id: 9 }).kind, "linked")
  assert.equal(withResult({ produced_model_version_id: "x" }).kind, "blocked")
  assert.equal(withResult({ aasx_storage_object_id: null }).kind, "blocked")
  assert.equal(withResult({ aasx_storage_object_id: null, bundle_storage_object_id: null }).kind, "no_candidate")
  assert.equal(registerView({ ...done, report: { ...done.report, recipe: { algorithm: "catboost", problem_type: "clustering" } } }).kind, "blocked")
  assert.equal(registerView({ ...done, report: null }).kind, "no_result")
  assert.equal(registerView({ ...done, report: null, job: { job_id: 12, status: "running" } }).kind, "running")
})

test("등록은 입구 물음 하나로 간다: 견본은 「견본」 이라 말하고, 두 번째는 이미, real 은 아직 없음", async () => {
  const { sample } = await load("lib/data-source/sample.ts")
  const { real } = await load("lib/data-source/real.ts")
  const draft = { name: "CatBoost 학습 12", taskType: "Regression" }
  const first = await sample.trainRegister(12, draft)
  assert.deepEqual(first, { state: "ok", data: { result: { ai_model_version_id: 1012, state: "created" }, sample: true } })
  assert.equal((await sample.trainRegister(12, draft)).data.result.state, "already")
  assert.equal((await sample.trainRegister(999, draft)).state, "unavailable")
  assert.equal((await real.trainRegister(12, draft)).state, "unavailable")
  const { RegisterPanel } = await load("components/works/training-steps/result-step.tsx")
  const { registerView } = await load("lib/works/train/register-view.ts")
  const view = registerView(await finishedRun())
  const say = (answer) => text(render(RegisterPanel, { view, answer, onRegister: noop }))
  assert.match(say({ kind: "idle" }), /새 모델 이름 CatBoost 학습 12 종류 회귀 \(Regression\).*학습 결과 등록/)
  assert.match(say({ kind: "answer", loaded: first }), /견본 — 등록 흉내만 했어요\. 모델 목록에는 생기지 않아요/)
  assert.match(say({ kind: "answer", loaded: { state: "unavailable" } }), /등록 기능 아직 없음/)
  assert.match(say({ kind: "failed" }), /등록 요청을 보내지 못했어요/)
  assert.doesNotMatch(say({ kind: "failed" }), /등록했어요/)
})

test("마이페이지 기록에 넘기는 값: 정밀 + 사람이 적은 횟수, 횟수를 모르면 줄을 만들지 않는다", async () => {
  const { historyEntry } = await load("lib/works/train/flow.ts")
  const { initialForm } = await load("lib/works/train/settings.ts")
  const info = await tableInfo()
  const base = { model: { id: "m", name: "모델" }, version: "v2", fileName: "a.csv", form: initialForm(info), algorithm: "catboost" }
  assert.deepEqual(historyEntry(base), { modelId: "m", modelName: "모델", version: "v2", fileName: "a.csv", mode: "precise", epoch: 300, splitRatio: [70, 10, 20] })
  assert.equal(historyEntry({ ...base, algorithm: null }), null)
  assert.equal(historyEntry({ ...base, form: { ...base.form, params: {} } }), null)
})

// ---- 지어내지 않는다

test("학습 화면 코드에 타이머와 견본 글이 없고, 값이 없는 자리는 「아직 없음」 이다", async () => {
  const files = [
    "components/works/training.tsx",
    ...readdirSync(join(root, "components/works/training-steps")).map((f) => `components/works/training-steps/${f}`),
    ...readdirSync(join(root, "lib/works/train")).map((f) => `lib/works/train/${f}`),
  ]
  assert.ok(files.length >= 13, files.join(" "))
  for (const f of files) {
    const src = readFileSync(join(root, f), "utf8")
    assert.doesNotMatch(src, /setInterval|setTimeout/, f)
    assert.doesNotMatch(src, /line2_exterior|1,260장|COCO|조금 더 잘 맞혔|Fine-tuning|confidence|0\.021/, f)
  }
  const { ResultStep } = await load("components/works/training-steps/result-step.tsx")
  const props = { base: null, split: null, register: noop, onRestart: null, modelHref: null }
  assert.match(text(render(ResultStep, { ...props, run: null, exampleHref: "/training/runs/12" })), /학습 결과 아직 없음.*예시 학습 기록 보기/)
  const bare = { jobId: 3, job: { job_id: 3, status: "succeeded" }, logs: null, report: null, datasetName: null, trainRows: null, testRows: null, createdBy: null, note: null }
  const t = text(render(ResultStep, { ...props, run: bare, exampleHref: null }))
  assert.match(t, /기존 대비 아직 없음.*이번 학습 아직 없음/)
  assert.match(t, /시험 행 수 아직 없음 만든 사용자 아직 없음/)
  // 행 수는 고른 데이터셋에서 나온 값이라, 올린 파일 이름 옆에 적지 않는다
  assert.match(t, /학습 데이터 아직 없음/)
  assert.doesNotMatch(t, /올린 파일/)
  assert.doesNotMatch(t, /만들어졌어요/)
  const { PrepOverview } = await load("components/works/training-steps/prep-step.tsx")
  const prep = (initialStage) => text(render(PrepOverview, { fileName: "a.csv", read: { kind: "ok", headers: ["a"], rowCount: 9, head: [["1"]] }, info: null, mapping: {}, onMap: noop, onBack: noop, onNext: noop, initialStage }))
  assert.match(prep(0), /전체 9행/)
  assert.match(prep(1), /전처리 아직 없음/)
  assert.match(prep(2), /검사 결과 아직 없음/)
  assert.match(prep(3), /모델 입력 정의 아직 없음/)
})
