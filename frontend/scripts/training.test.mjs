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

// ---- 나누는 방식 · 용어 풀이 · 기존 모델과 맞대기 (지어낸 값)

const stepHtml = async (info, form, extra = {}) => {
  const { TrainStep } = await load("components/works/training-steps/train-step.tsx")
  const data = await sampleTraining()
  return render(TrainStep, { model: data.models.at(-1), dataset: null, fileName: "a.csv", info, form, onForm: noop, blocked: null, run: null, onStart: noop, onRead: noop, onCancel: noop, onSettings: noop, onResult: noop, onGo: noop, ...extra })
}

test("나누는 방식은 엔진이 알려 준 목록에서만: 화면이 그릴 줄 아는 것만 고르게 하고, 목록을 못 읽으면 무작위뿐", async () => {
  const { splitMethodsOf, initialForm } = await load("lib/works/train/settings.ts")
  const info = await tableInfo()
  assert.deepEqual(splitMethodsOf({ ...info, splitMethods: ["random", "time_based", "group"] }), ["random", "time_based"])
  assert.deepEqual(splitMethodsOf({ ...info, splitMethods: [] }), ["random"])
  assert.deepEqual(splitMethodsOf(info), ["random"], "견본은 목록이 없다")
  const both = { ...info, splitMethods: ["random", "time_based"] }
  const radios = (html) => [...html.matchAll(/<input type="radio"[^>]*value="([a-z_]+)"/g)].map((m) => m[1])
  assert.deepEqual(radios(await stepHtml(both, initialForm(both))), ["random", "time_based"])
  assert.deepEqual(radios(await stepHtml(info, initialForm(info))), ["random"])
  assert.match(text(await stepHtml(both, initialForm(both))), /나누는 방식 \(Split method\).*무작위 \(Random\).*시간 순서 \(Time-based\)/)
  assert.doesNotMatch(text(await stepHtml(info, initialForm(info))), /시간 순서 \(Time-based\)/)
})

test("처음 방식은 무작위이고, 시간 열은 비어 있다. 엔진이 시간 순서만 알리면 그것으로 시작한다", async () => {
  const { initialForm } = await load("lib/works/train/settings.ts")
  const info = await tableInfo()
  const form = initialForm({ ...info, splitMethods: ["time_based", "random"] })
  assert.deepEqual([form.splitMethod, form.timeColumn], ["random", ""])
  assert.equal(initialForm({ ...info, splitMethods: ["time_based"] }).splitMethod, "time_based")
  assert.equal(initialForm(info).splitMethod, "random")
})

test("시간 순서는 시간 열이 꼭 있어야 한다: 비면 본문을 만들지 않고 시작이 꺼지며, 칸 아래에 까닭이 보인다", async () => {
  const { initialForm, buildBody, splitMethodError } = await load("lib/works/train/settings.ts")
  const { blockedReason } = await load("lib/works/train/blocked.ts")
  const base = await tableInfo()
  const info = { ...base, splitMethods: ["random", "time_based"] }
  const ready = { ...initialForm(info), datasetId: 7, splitMethod: "time_based" }
  assert.equal(buildBody(info, ready), null)
  assert.equal(buildBody(info, { ...ready, timeColumn: "   " }), null)
  assert.match(splitMethodError(ready, info), /시간 열의 이름/)
  assert.equal(blockedReason({ info, form: ready, unmapped: 0, canRun: true }).text, "나누는 방식을 쓸 수 없어요.")
  assert.equal(blockedReason({ info, form: { ...ready, timeColumn: "ts" }, unmapped: 0, canRun: true }), null)
  assert.equal(splitMethodError({ splitMethod: "group", timeColumn: "" }, info), "목록에서 골라 주세요.")
  const html = await stepHtml(info, ready)
  assert.match(text(html), /시간 열 \(Time column\).*시간 순서로 나누려면 시간 열의 이름을 적어 주세요\./)
  assert.match(html, /<input id="[^"]*-time"[^>]*placeholder="시간이 적힌 열의 이름"/)
  assert.doesNotMatch(text(await stepHtml(info, initialForm(info))), /시간 열 \(Time column\)/, "무작위일 때는 시간 열 칸이 없다")
  assert.match(text(html), /왜: 공정 데이터는 시간 순서로 나누어야 미래 값이 학습에 섞이지 않아요\./)
})

test("시간 열은 화면이 열 이름을 알 때만 목록에서 고른다", async () => {
  const { initialForm } = await load("lib/works/train/settings.ts")
  const info = { ...(await tableInfo()), splitMethods: ["random", "time_based"] }
  const form = { ...initialForm(info), splitMethod: "time_based", timeColumn: "ts" }
  const html = await stepHtml(info, form, { columns: ["ts", "temp"] })
  assert.match(html, /<select id="[^"]*-time"[^>]*>.*<option value="ts" selected="">ts<\/option><option value="temp">temp<\/option>/)
  assert.doesNotMatch(await stepHtml(info, form, { columns: [] }), /<select id="[^"]*-time"/)
})

test("요청 본문: 방식과 시간 열이 실린다. 무작위에는 시간 열이 없고, 시간 순서에는 앞뒤 빈칸을 뗀 시간 열이 있다", async () => {
  const { initialForm, buildBody } = await load("lib/works/train/settings.ts")
  const info = { ...(await tableInfo()), splitMethods: ["random", "time_based"] }
  const ready = { ...initialForm(info), datasetId: 7 }
  const random = buildBody(info, ready)
  assert.equal(random.split.method, "random")
  assert.equal(Object.hasOwn(random.split, "time_column"), false)
  const timed = buildBody(info, { ...ready, splitMethod: "time_based", timeColumn: " ts " })
  assert.deepEqual(timed.split, { method: "time_based", time_column: "ts", train_ratio: 0.7, valid_ratio: 0.1, test_ratio: 0.2, random_seed: 42 })
  assert.equal(buildBody(info, { ...ready, splitMethod: "time_based", timeColumn: "ts", split: [70, 20, 20] }), null, "비율 검사는 방식과 상관없이 그대로")
})

test("설정 칸 ⓘ: 반복 횟수는 부스팅 횟수이고 신경망 epoch 과 다르다고 말하며, 나머지 설정도 풀이가 있다", async () => {
  const { TRAIN_GLOSSARY, paramTipKey } = await load("lib/works/train/glossary.ts")
  const { initialForm } = await load("lib/works/train/settings.ts")
  const info = await tableInfo()
  const html = await stepHtml(info, initialForm(info))
  assert.match(text(html), /반복 횟수 \(Iterations\).*부스팅 반복 횟수예요\. 한 번에 트리를 하나씩 더해요\. 신경망의 epoch\(데이터 전체를 한 바퀴 도는 단위\)와는 달라요\./)
  assert.match(html, /aria-label="반복 횟수 \(Iterations\) 설명"/)
  assert.equal(paramTipKey("xgboost", "n_estimators"), "n_estimators")
  assert.equal(paramTipKey("random_forest", "n_estimators"), "n_estimators_forest")
  assert.doesNotMatch(TRAIN_GLOSSARY.n_estimators_forest.body, /부스팅/, "랜덤 포레스트는 부스팅이 아니다")
  for (const name of ["depth", "max_depth", "learning_rate", "l2_leaf_reg", "num_leaves", "min_child_samples", "subsample", "min_samples_leaf"]) {
    const key = paramTipKey("any", name)
    assert.equal(key, name)
    assert.ok(TRAIN_GLOSSARY[key].term.includes("(") && TRAIN_GLOSSARY[key].body.length > 20, name)
  }
  assert.equal(paramTipKey("catboost", "unknown_param"), null)
  assert.equal(paramTipKey("catboost", "constructor"), null)
  const lgbm = { ...info, contract: { ...info.contract, algorithm: "lightgbm", params: [{ name: "n_estimators", type: "int", default: 500, minimum: 1, maximum: 10000 }, { name: "num_leaves", type: "int", default: 31, minimum: 2, maximum: 1024 }] } }
  const t = text(await stepHtml(lgbm, { ...initialForm(lgbm) }))
  assert.match(t, /트리 개수 \(Estimators\).*부스팅 반복 횟수예요/)
  assert.match(t, /잎 개수 \(Num leaves\).*LightGBM 이 트리 한 그루에 만들 수 있는 잎/)
})

test("기존 모델과 맞대기: 엔진이 준 지표를 모두 싣고, 기존 값이 있는 것만 맞댄다 — 오차 · 결정 계수는 소수 넷째 자리 · 비율 지표는 % 한 자리(차이 %p) · 방향을 아는 것만 나아짐 · 나빠짐", async () => {
  const { compareRows } = await load("lib/works/train/run-view.ts")
  const directions = [{ name: "accuracy", higher_is_better: true }, { name: "rmse", higher_is_better: false }, { name: "r2", higher_is_better: true }, { name: "f1", higher_is_better: true }]
  const base = { metrics: [{ name: "accuracy", value: 90.5 }, { name: "rmse", value: 0.5 }, { name: "r2", value: 0.8 }, { name: "mae", value: 0.3 }], measured: true, versionId: 5 }
  const report = { run: { base_ai_model_version_id: 5 }, result: { metrics: { accuracy: 0.9123, rmse: 0.4, r2: 0.8, mae: 0.2, f1: 0.9 } } }
  assert.deepEqual(compareRows(base, report, directions).map((r) => [r.name, r.base, r.now, r.diff, r.better, r.word]), [
    ["accuracy", "90.5%", "91.2%", "+0.7%p", true, "나아졌어요"],
    ["rmse", "0.5000", "0.4000", "-0.1000", true, "나아졌어요"],
    ["r2", "0.8000", "0.8000", "0.0000", null, "같아요"],
    ["mae", "0.3000", "0.2000", "-0.1000", null, null],
    ["f1", "—", "90.0%", "—", null, null],
  ])
  const worse = compareRows(base, { run: {}, result: { metrics: { rmse: 0.75 } } }, directions)
  assert.deepEqual(worse.map((r) => [r.name, r.diff, r.better]), [["rmse", "+0.2500", false]])
})

test("기존 모델과 맞댈 출처가 없어도 엔진이 준 지표는 모두 보인다: 기존 모델 · 차이는 「—」, 방향을 모르면 숫자만, 보고가 없으면 줄이 없다", async () => {
  const { compareRows } = await load("lib/works/train/run-view.ts")
  const directions = [{ name: "rmse", higher_is_better: false }]
  const base = { metrics: [{ name: "rmse", value: 0.5 }], measured: true, versionId: 5 }
  const report = { run: { base_ai_model_version_id: 5 }, result: { metrics: { rmse: 0.4 } } }
  const dash = (rows) => rows.map((r) => [r.name, r.base, r.now, r.diff, r.hasBase])
  assert.equal(compareRows(base, report, directions)[0].hasBase, true)
  assert.deepEqual(dash(compareRows(null, report, directions)), [["rmse", "—", "0.4000", "—", false]])
  assert.deepEqual(dash(compareRows({ ...base, measured: false }, report, directions)), [["rmse", "—", "0.4000", "—", false]])
  assert.deepEqual(dash(compareRows({ ...base, versionId: 9 }, report, directions)), [["rmse", "—", "0.4000", "—", false]], "다른 판에서 시작한 학습")
  assert.deepEqual(dash(compareRows({ ...base, metrics: [{ name: "mae", value: 0.5 }] }, report, directions)), [["rmse", "—", "0.4000", "—", false]])
  assert.deepEqual(dash(compareRows({ ...base, metrics: [{ name: "rmse", value: NaN }] }, report, directions)), [["rmse", "—", "0.4000", "—", false]])
  assert.deepEqual(compareRows(base, null, directions), [])
  const unknown = compareRows(base, report, [])[0]
  assert.deepEqual([unknown.diff, unknown.better, unknown.word], ["-0.1000", null, null], "방향을 모르면 숫자만 보이고 나아졌다 · 나빠졌다고 하지 않는다")
})

test("지표 숫자: 소수 넷째 자리로 보이고 온전한 값은 title 에 있다 — 기존 대비 · 이번 학습 · 표 · 세부 지표 모두", async () => {
  const { fixed4, metricRows, reportScore, compareRows } = await load("lib/works/train/run-view.ts")
  const { ResultStep } = await load("components/works/training-steps/result-step.tsx")
  assert.equal(fixed4(0.025873243), "0.0259")
  assert.equal(fixed4(-0.00001), "0.0000", "반올림해서 -0.0000 이 되면 부호를 뗀다")
  const report = { run: { base_ai_model_version_id: 5 }, result: { primary_metric_name: "rmse", primary_metric_value: 0.025873243123, metrics: { rmse: 0.025873243123, mae: 0.019754321, r2: -0.10804 } } }
  assert.deepEqual(metricRows(report).map((m) => [m.name, m.value, m.full]), [["rmse", "0.0259", "0.025873243123"], ["mae", "0.0198", "0.019754321"], ["r2", "-0.1080", "-0.10804"]])
  assert.deepEqual([reportScore(report).value, reportScore(report).full], ["0.0259", "0.025873243123"])
  const row = compareRows({ metrics: [{ name: "rmse", value: 0.0159 }], measured: true, versionId: 5 }, report, [{ name: "rmse", higher_is_better: false }])[0]
  assert.deepEqual([row.base, row.now, row.diff, row.baseTitle, row.nowTitle], ["0.0159", "0.0259", "+0.0100", "0.0159", "0.025873243123"])
  assert.equal(row.diffTitle, "+0.00997324", "차이의 온전한 값(부동소수 찌꺼기만 뺀 값)")
  const run = { jobId: 3, job: { job_id: 3, status: "succeeded" }, logs: null, datasetName: null, trainRows: null, testRows: null, createdBy: null, note: null, report: { ...report, recipe: {}, model_file: null, events: [], container: null, log: null } }
  const html = render(ResultStep, { base: null, split: null, exampleHref: null, register: noop, onRestart: null, modelHref: null, run, compare: { metrics: [{ name: "rmse", value: 0.0159 }], measured: true, versionId: 5 }, directions: [{ name: "rmse", higher_is_better: false }] })
  assert.match(html, /title="0\.025873243123"[^>]*>0\.0259</)
  assert.match(html, /title="-0\.10804"[^>]*>-0\.1080</)
  assert.match(text(html), /기존 대비 \+0\.0100 RMSE \(평균 제곱근 오차\): 기존 0\.0159 → 이번 0\.0259 · 나빠졌어요/)
  assert.doesNotMatch(text(html), /0\.025873/, "온전한 값은 보이는 글이 아니라 title 에만")
})

test("지표 이름: 기술 이름에 우리말을 붙이고 모르는 이름은 그대로, 기존 값이 없는 지표도 표에 있다(기존 모델 · 차이 「—」)", async () => {
  const { metricLabel } = await load("lib/works/train/run-view.ts")
  const { ResultStep } = await load("components/works/training-steps/result-step.tsx")
  assert.equal(metricLabel("rmse"), "RMSE (평균 제곱근 오차)")
  assert.equal(metricLabel("mae"), "MAE (평균 절대 오차)")
  assert.equal(metricLabel("r2"), "R² (결정 계수)")
  assert.equal(metricLabel("custom_score"), "custom_score")
  assert.equal(metricLabel("constructor"), "constructor", "객체 기본 속성 이름도 그대로")
  const run = { jobId: 3, job: { job_id: 3, status: "succeeded" }, logs: null, datasetName: null, trainRows: null, testRows: null, createdBy: null, note: null, report: { run: { base_ai_model_version_id: 5 }, recipe: {}, result: { primary_metric_name: "rmse", primary_metric_value: 0.4, metrics: { rmse: 0.4, r2: 0.9, custom_score: 3 } }, model_file: null, events: [], container: null, log: null } }
  const compare = { metrics: [{ name: "rmse", value: 0.5 }], measured: true, versionId: 5 }
  const t = text(render(ResultStep, { base: null, split: null, exampleHref: null, register: noop, onRestart: null, modelHref: null, run, compare, directions: [{ name: "rmse", higher_is_better: false }] }))
  assert.match(t, /지표 기존 모델 이번 학습 차이 RMSE \(평균 제곱근 오차\) 0\.5000 0\.4000 -0\.1000 · 나아졌어요 R² \(결정 계수\) — 0\.9000 — custom_score — 3\.0000 —/)
})

test("결정 계수(r2)가 0 보다 작으면 표 밑에 한 줄 — 까닭 · 행 수는 말하지 않고, 0 이상이거나 r2 가 없으면 줄이 없다", async () => {
  const { ResultStep, NEGATIVE_R2_NOTE } = await load("components/works/training-steps/result-step.tsx")
  assert.equal(NEGATIVE_R2_NOTE, "R² 가 0 보다 작아요 — 평가 데이터에서 평균값만 답하는 것보다 못했어요.")
  const shown = (metrics) => {
    const run = { jobId: 3, job: { job_id: 3, status: "succeeded" }, logs: null, datasetName: null, trainRows: null, testRows: null, createdBy: null, note: null, report: { run: {}, recipe: {}, result: { primary_metric_name: "rmse", primary_metric_value: 0.1, metrics }, model_file: null, events: [], container: null, log: null } }
    return text(render(ResultStep, { base: null, split: null, exampleHref: null, register: noop, onRestart: null, modelHref: null, run, compare: null, directions: [] }))
  }
  const neg = shown({ rmse: 0.1, r2: -0.10804 })
  assert.match(neg, /R² 가 0 보다 작아요 — 평가 데이터에서 평균값만 답하는 것보다 못했어요\./)
  assert.doesNotMatch(NEGATIVE_R2_NOTE, /행|때문|이유|적어서|부족/, "까닭 · 행 수는 적지 않는다")
  assert.doesNotMatch(shown({ rmse: 0.1, r2: 0.2 }), /R² 가 0 보다 작아요/)
  assert.doesNotMatch(shown({ rmse: 0.1, r2: 0 }), /R² 가 0 보다 작아요/)
  assert.doesNotMatch(shown({ rmse: 0.1 }), /R² 가 0 보다 작아요/)
})

test("결과 화면: 기존 모델 점수가 있으면 표에 기존 모델 · 차이가 같이, 없으면 「—」 로 표는 그대로 있고 기존 대비는 「아직 없음」", async () => {
  const { ResultStep } = await load("components/works/training-steps/result-step.tsx")
  const props = { base: { name: "기존", version: "v1" }, split: null, exampleHref: null, register: noop, onRestart: null, modelHref: null }
  const run = { jobId: 3, job: { job_id: 3, status: "succeeded" }, logs: null, datasetName: null, trainRows: null, testRows: null, createdBy: null, note: null, report: { run: { base_ai_model_version_id: 5 }, recipe: {}, result: { primary_metric_name: "rmse", primary_metric_value: 0.4, metrics: { rmse: 0.4, r2: 0.9 } }, model_file: null, events: [], container: null, log: null } }
  const directions = [{ name: "rmse", higher_is_better: false }, { name: "r2", higher_is_better: true }]
  const compare = { metrics: [{ name: "rmse", value: 0.5 }, { name: "r2", value: 0.8 }], measured: true, versionId: 5 }
  const shown = render(ResultStep, { ...props, run, compare, directions })
  assert.match(text(shown), /지표 기존 모델 이번 학습 차이 RMSE \(평균 제곱근 오차\) 0\.5000 0\.4000 -0\.1000 · 나아졌어요 R² \(결정 계수\) 0\.8000 0\.9000 \+0\.1000 · 나아졌어요/)
  assert.match(text(shown), /기존 대비 -0\.1000 RMSE \(평균 제곱근 오차\): 기존 0\.5000 → 이번 0\.4000 · 나아졌어요/)
  assert.match(text(shown), /등록할 때 적어 둔 값이라/)
  for (const absent of [{ compare: null, directions }, { compare: { ...compare, measured: false }, directions }]) {
    const t = text(render(ResultStep, { ...props, run, ...absent }))
    assert.match(t, /지표 기존 모델 이번 학습 차이 RMSE \(평균 제곱근 오차\) — 0\.4000 — R² \(결정 계수\) — 0\.9000 —/)
    assert.doesNotMatch(t, /등록할 때 적어 둔 값이라/, "맞댈 기존 값이 없으면 안내도 없다")
    assert.match(t, /기존 대비 아직 없음/)
  }
  assert.match(text(render(ResultStep, { ...props, run, compare, directions: [] })), /기존 대비 -0\.1000 RMSE \(평균 제곱근 오차\): 기존 0\.5000 → 이번 0\.4000(?! · )/, "방향을 모르면 숫자만")
})

// ---- 학습 2 · 3단계 화면 · 4단계 데이터 (실제) · 견본은 그대로

const cand = (column) => ({ column_name: column, similarity: 1, score: 1, tier: "recommended", category: "c", summary: `${column} 요약`, mismatches: [], unknowns: [], needs_confirmation: [], dtype_cast: null, unit_conversion: null })
const reviewItem = (id, name, over = {}) => ({ input_id: id, input_name: name, order_index: 0, is_required_input: true, requirement: {}, requirement_unknowns: [], candidates: { primary: null, resolution: "r", message: "m", candidates: [] }, state: { status: "pending", column_name: null }, ...over })
const REVIEW = {
  build_id: "bld_1",
  ready_to_confirm: false,
  blocking_issues: ["[b] 필수 입력항목 매핑 미확정"],
  items: [
    reviewItem("in_01", "a", { candidates: { primary: "a", resolution: "r", message: "m", candidates: [cand("a")] } }),
    reviewItem("in_02", "b", { candidates: { primary: null, resolution: "r", message: "m", candidates: [{ ...cand("b2"), tier: "needs_review" }] } }),
    reviewItem("in_03", "c", { is_required_input: false }),
    reviewItem("tg_01", "t", { candidates: { primary: "t", resolution: "r", message: "m", candidates: [cand("t")] } }),
  ],
}
const prepState = async (over = {}) => ({ ...(await load("lib/works/train/prep-state.ts")).EMPTY_PREP, ...over })
const prepLine = (key, op, status, detail = null) => ({ key, op, label: `줄 ${key}`, status, detail })

test("2단계(실제): 올리는 줄이 응답을 받은 만큼만 끝으로 보이고, 올리는 동안은 다음 단추가 꺼지며, 막힘은 코드와 줄이 그대로 보인다", async () => {
  const { DataStep } = await load("components/works/training-steps/data-step.tsx")
  const props = { lane: "table", file: { name: "a.csv", size: 1000 }, read: null, onPick: noop, onClear: noop, onNext: noop }
  const html = (live) => render(DataStep, { ...props, live })
  const running = html(await prepState({ running: "ingest", lines: [prepLine("upload", "ingest", "done", "표 1개"), prepLine("source", "ingest", "running"), prepLine("check", "ingest", "waiting")] }))
  assert.match(text(running), /줄 upload 표 1개/)
  assert.match(running, /disabled=""[^>]*>[^<]*올리는 중/)
  assert.match(text(running), /AI 엔진 서버로 올라가서/)
  const issues = ["줄 하나", "줄 둘"]
  const failed = text(html(await prepState({ problem: { code: "http.422", message: "지원하지 않는 형식입니다", issues }, lines: [prepLine("upload", "ingest", "failed")] })))
  assert.match(failed, /지원하지 않는 형식입니다/)
  assert.doesNotMatch(failed, /http\.422/, "영어 코드는 화면에 내지 않는다")
  assert.match(failed, /줄 하나 줄 둘/)
  const done = html(await prepState({ stage: "ingested", lines: [prepLine("register", "ingest", "done", "80행")] }))
  assert.doesNotMatch(done, /disabled=""[^>]*>[^<]*다음: 자동 전처리/)
  assert.match(text(done), /다음: 자동 전처리/)
})

test("3단계(실제): 자동 연결 · 확인 필요 · 짝 없음 수와 엔진의 막힘 줄이 보이고, 만든 데이터는 엔진에서 다시 읽은 이름 · 행 수로 보인다", async () => {
  const { PrepReal } = await load("components/works/training-steps/prep-real.tsx")
  const { reviewToRows } = await load("lib/works/train/prep-rows.ts")
  const rows = reviewToRows(REVIEW)
  const props = { fileName: "a.csv", rows, onChoose: noop, onRetry: noop, onGenerate: noop, onBack: noop, onNext: noop }
  const t = text(render(PrepReal, { ...props, state: await prepState({ stage: "reviewed", columns: ["a", "b2", "t"], rows, blocking: REVIEW.blocking_issues }) }))
  assert.match(t, /자동 연결 2 확인 필요 1 짝 없음 1/)
  assert.match(t, /엔진이 아직 막고 있는 것 \[b\] 필수 입력항목 매핑 미확정/)
  assert.match(t, /확정하고 학습 데이터 만들기/)
  const dataset = { id: 42, name: "엔진 이름", rows: 79, columns: 3, notes: ["MISSING_RATIO: 빈 값 비율 높음"] }
  const made = text(render(PrepReal, { ...props, state: await prepState({ stage: "generated", rows, dataset }) }))
  assert.match(made, /학습 데이터를 만들었어요/)
  assert.match(made, /이름 엔진 이름 행 79행 열 3개/)
  assert.match(made, /빈 값 비율 높음/)
  assert.doesNotMatch(made, /MISSING_RATIO/, "영어 코드 머리는 떼고 우리말 글만")
  assert.match(made, /다음: 추가 학습/)
  const problem = { code: "INPUT_X", message: "막힘", issues: ["INPUT_ORDER: 기대 [x, y], 실제 [x]"] }
  const shown = text(render(PrepReal, { ...props, state: await prepState({ stage: "reviewed", rows, problem }) }))
  assert.match(shown, /막힘/)
  assert.match(shown, /기대 \[x, y\], 실제 \[x\]/)
  assert.doesNotMatch(shown, /INPUT_X|INPUT_ORDER/, "엔진 코드 머리는 떼고 우리말 글만")
})

test("3단계(실제) 다시 쓰기: 앞서 만든 것을 쓰면 그 줄과 「새로 만들기」, 짝을 고쳐서 묻는 중이면 두 단추(이미 만든 것 쓰기 · 새로 만들기), 누르면 알맞은 방식으로 부른다", async () => {
  const { PrepReal, reuseLine } = await load("components/works/training-steps/prep-real.tsx")
  const { reviewToRows } = await load("lib/works/train/prep-rows.ts")
  const rows = reviewToRows(REVIEW)
  const asked = []
  const props = { fileName: "a.csv", rows, onChoose: noop, onRetry: noop, onGenerate: (how) => asked.push(how), onBack: noop, onNext: noop }
  const earlier = { id: 77, name: "reg-9-ai-ready-202612161000 · f0123456789ab", rows: 199, columns: 6, notes: [], reused: true }
  assert.equal(reuseLine(earlier), "이미 만든 학습 데이터를 써요 — reg-9-ai-ready-202612161000 · f0123456789ab · 199행 · 열 6개")
  const used = render(PrepReal, { ...props, state: await prepState({ stage: "generated", rows, dataset: earlier }) })
  assert.match(text(used), /이미 만든 학습 데이터를 써요 — reg-9-ai-ready-202612161000 · f0123456789ab · 199행 · 열 6개/)
  assert.match(text(used), /새로 만들기/)
  assert.match(text(used), /다음: 추가 학습/)
  assert.doesNotMatch(text(used), /학습 데이터를 만들었어요/)
  const ask = render(PrepReal, { ...props, state: await prepState({ stage: "reviewed", rows, found: earlier }) })
  assert.match(text(ask), /같은 모델 · 같은 파일로 만든 학습 데이터가 있어요 이미 만든 학습 데이터를 써요 — reg-9-ai-ready-202612161000/)
  assert.match(text(ask), /이미 만든 것 쓰기 새로 만들기/)
  assert.doesNotMatch(text(ask), /확정하고 학습 데이터 만들기/, "묻는 동안은 알아서 만들기 단추가 없다")
  assert.doesNotMatch(text(await prepState({ stage: "reviewed", rows }).then((state) => render(PrepReal, { ...props, state }))), /이미 만든/)
  // 단추가 부르는 방식: 알아서 · 쓰기 · 새로
  const tree = PrepReal({ ...props, state: await prepState({ stage: "reviewed", rows, found: earlier }) })
  const buttons = []
  const walk = (n) => { if (!n || typeof n !== "object") return; if (Array.isArray(n)) return n.forEach(walk); if (n.type === "button" && n.props.onClick) buttons.push(n); walk(n.props?.children) }
  walk(tree)
  for (const b of buttons) b.props.onClick()
  assert.deepEqual(asked, ["reuse", "new"])
})

test("4단계(실제): 데이터셋 고르는 칸이 없고 만든 데이터의 이름 · 행 수를 쓰며, 만든 것이 없으면 그렇다고 말하고 2단계로 보낸다", async () => {
  const { TrainStep } = await load("components/works/training-steps/train-step.tsx")
  const { blockedReason } = await load("lib/works/train/blocked.ts")
  const { initialForm } = await load("lib/works/train/settings.ts")
  const data = await sampleTraining()
  const info = await tableInfo()
  const base = { model: data.models.at(-1), dataset: null, fileName: "a.csv", info, form: initialForm(info), onForm: noop, run: null, onStart: noop, onRead: noop, onCancel: noop, onSettings: noop, onResult: noop, onGo: noop }
  const withData = render(TrainStep, { ...base, made: { id: 42, name: "엔진 이름", rows: 79, columns: 3, notes: [] }, blocked: null })
  assert.match(text(withData), /학습 데이터 엔진 이름 79행 · 열 3개/)
  assert.doesNotMatch(withData, /골라 주세요<\/option>/)
  const form = { ...initialForm(info), datasetId: 42 }
  assert.equal(blockedReason({ info, form, unmapped: 3, canRun: true, dataset: "made" }), null, "짝 수 · 목록은 보지 않는다")
  const none = blockedReason({ info, form: initialForm(info), unmapped: 0, canRun: true, dataset: "made" })
  assert.equal(none.go, "data")
  assert.match(none.text, /아직 만들지 않았어요/)
  const noneText = text(render(TrainStep, { ...base, made: null, blocked: none }))
  assert.match(noneText, /아직 만든 학습 데이터가 없어요/)
  assert.match(noneText, /2단계로 가서 파일 올리기/)
  assert.match(noneText, /2단계로 /)
})

test("4단계 요청 본문: 만든 데이터셋 번호가 학습 시작 요청의 ai_ready_dataset_id 로 가고, 번호가 없으면 본문을 만들지 않는다", async () => {
  const { buildBody, initialForm } = await load("lib/works/train/settings.ts")
  const info = await tableInfo()
  assert.equal(buildBody(info, { ...initialForm(info), datasetId: 42 }).ai_ready_dataset_id, 42)
  assert.equal(buildBody(info, { ...initialForm(info), datasetId: null }), null)
})

test("견본은 그대로: 올리기 화면은 서버로 보내지 않는다고 말하고 다음 단추가 켜져 있으며, 4단계는 목록에서 고르고, 같은 꼴의 견본 포트는 네트워크 없이 끝난다", async () => {
  const { DataStep } = await load("components/works/training-steps/data-step.tsx")
  const { TrainStep } = await load("components/works/training-steps/train-step.tsx")
  const { blockedReason } = await load("lib/works/train/blocked.ts")
  const { initialForm } = await load("lib/works/train/settings.ts")
  const { prepPort } = await load("lib/works/train/prep-port.ts")
  const info = await tableInfo()
  const data = await sampleTraining()
  const read = { kind: "ok", headers: ["a"], rowCount: 2, head: [] }
  const dataHtml = render(DataStep, { lane: "table", file: { name: "a.csv", size: 1000 }, read, onPick: noop, onClear: noop, onNext: noop })
  assert.match(text(dataHtml), /데모 환경에서 서버로 보내지지 않아요/)
  assert.doesNotMatch(dataHtml, /disabled=""[^>]*>[^<]*다음: 자동 전처리/)
  const stepProps = { model: data.models.at(-1), dataset: null, fileName: "a.csv", info, form: initialForm(info), onForm: noop, blocked: null, run: null, onStart: noop, onRead: noop, onCancel: noop, onSettings: noop, onResult: noop, onGo: noop }
  assert.match(render(TrainStep, stepProps), /골라 주세요<\/option>/)
  // made 를 안 주면 순서 그대로: 짝 없음 → 안 고름
  assert.equal(blockedReason({ info, form: initialForm(info), unmapped: 2, canRun: true }).go, "prep")
  assert.equal(blockedReason({ info, form: initialForm(info), unmapped: 0, canRun: true }).text, "학습 데이터를 고르지 않았어요.")

  const names = [...info.contract.features.map((x) => x.name), info.contract.target.name]
  const original = globalThis.fetch
  let fetched = 0
  globalThis.fetch = async () => void (fetched += 1)
  try {
    const port = prepPort("sample", { real: { model: { id: "x", versionId: null, task: null } }, sample: { info, fileName: "s.csv" } })
    assert.equal(port.pause, undefined, "견본은 쉬지 않는다")
    const body = `${names.join(",")}\n${names.map(() => "1").join(",")}\n${names.map(() => "2").join(",")}\n`
    const ingested = await port.ingest(new File([body], "s.csv"))
    assert.equal(ingested.stage, "ingested")
    assert.equal(ingested.running, null)
    assert.equal(ingested.rowCount, 2)
    const mapped = await port.map()
    assert.equal(mapped.stage, "reviewed")
    assert.ok(mapped.rows.every((r) => r.status === "matched"))
    const made = await port.generate(mapped.rows)
    assert.equal(made.stage, "generated")
    assert.deepEqual([made.dataset.id, made.dataset.rows, made.dataset.columns], [null, 2, names.length])
    assert.equal(fetched, 0, "견본은 네트워크를 부르지 않는다")
  } finally {
    globalThis.fetch = original
  }
})
