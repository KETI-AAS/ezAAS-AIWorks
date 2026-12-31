// 사람이 보는 화면에 영어 오류 코드 · 영어 엔진 글이 나오지 않는다(사람 12-17 「영어 문구 절대 나오면 안 되고」).
// 코드는 data-* 속성에만 남는다. 의존 없음:  node --test scripts/no-english-codes.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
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
    if (spec === "next/navigation") return { url: stub("export const useRouter = () => ({ replace() {} }); export const useSearchParams = () => new URLSearchParams('')"), shortCircuit: true }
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

// 보이는 글에 있으면 안 되는 것: 점으로 이은 소문자 코드 · 대문자 머리(CODE:) · 대문자 밑줄 낱말
const DOTTED = /[a-z]+(\.[a-z_]+)+/
const HEAD = /[A-Z_]{4,}:/
const noCodes = (visible, label = "") => {
  assert.doesNotMatch(visible, DOTTED, `${label} 점으로 이은 코드가 보인다: ${visible}`)
  assert.doesNotMatch(visible, HEAD, `${label} 대문자 코드 머리가 보인다: ${visible}`)
}

test("글 거르기: 코드 머리와 괄호 코드는 떼고, 영어뿐이거나 코드가 박힌 글은 일반 문장으로 바꾸며, 파일 이름은 그대로 둔다", async () => {
  const { plainIssue, koreanOr, humanLines, RETRY_LINE, REFUSED_LINE } = await load("lib/text/plain-issue.ts")
  assert.equal(plainIssue("INPUT_ORDER: 입력 순서가 달라요"), "입력 순서가 달라요")
  assert.equal(koreanOr("데이터셋을 찾지 못했어요 (prep.bad_dataset_id)", RETRY_LINE), "데이터셋을 찾지 못했어요")
  assert.equal(koreanOr("Failed to fetch", RETRY_LINE), RETRY_LINE)
  assert.equal(koreanOr("요청이 relay.deploy_engine_unreachable 로 끝났어요", REFUSED_LINE), REFUSED_LINE)
  assert.equal(koreanOr("sensor.csv 의 첫 줄을 읽지 못했어요", REFUSED_LINE), "sensor.csv 의 첫 줄을 읽지 못했어요")
  assert.equal(koreanOr(undefined, null), null)
  assert.deepEqual(humanLines(["INPUT_ORDER: 순서가 달라요", "field required", "value is not a valid integer"]), ["순서가 달라요", "엔진의 안내 글을 우리말로 옮기지 못했어요."])
})

test("학습 막힘 상자: 「… (prep.bad_dataset_id)」 의 코드는 보이지 않고 data-problem-code 에만 있다", async () => {
  const { PrepProblemBox } = await load("components/works/training-steps/prep-lines.tsx")
  const html = render(PrepProblemBox, {
    problem: { code: "prep.bad_dataset_id", message: "만든 데이터를 찾을 열쇠가 없어요 (prep.bad_dataset_id)", issues: ["INPUT_ORDER: 기대 [x, y], 실제 [x]", "field required"] },
  })
  const seen = text(html)
  noCodes(seen, "막힘 상자")
  assert.match(seen, /만든 데이터를 찾을 열쇠가 없어요/)
  assert.match(seen, /기대 \[x, y\], 실제 \[x\]/)
  assert.match(seen, /엔진의 안내 글을 우리말로 옮기지 못했어요/)
  assert.doesNotMatch(seen, /field required/)
  assert.match(html, /data-problem-code="prep\.bad_dataset_id"/)
})

test("학습 막힘으로 바뀌는 오류: 영어 글 · 영어 요청 형식 오류 · 알 수 없는 오류는 우리말 일반 문장이고 코드는 problem.code 에 남는다", async () => {
  const { DatasetEngineError } = await load("lib/api/dataset-engine.ts")
  const { problemOf } = await load("lib/works/train/prep-rows.ts")
  const engine = problemOf(new DatasetEngineError(409, { detail: "build conflict" }))
  assert.deepEqual([engine.code, engine.message], ["http.409", "이 요청은 처리할 수 없어요."])
  const form = problemOf(new DatasetEngineError(422, { detail: [{ loc: ["body", "pattern"], msg: "field required" }] }))
  assert.deepEqual([form.code, form.message], ["http.422", "요청 형식이 맞지 않아요. 입력한 내용을 확인해 주세요."])
  const down = problemOf(new DatasetEngineError(503, { error: { code: "dataset_engine.unreachable", message: "DatasetEngine unreachable (dataset_engine.unreachable)", retryable: true } }))
  assert.deepEqual([down.code, down.message], ["dataset_engine.unreachable", "요청을 처리하지 못했어요. 잠시 뒤 다시 해 주세요."])
  const raw = problemOf(new TypeError("Failed to fetch"))
  assert.deepEqual([raw.code, raw.message], ["prep.unexpected", "요청을 처리하지 못했어요. 잠시 뒤 다시 해 주세요."])
  for (const p of [engine, form, down, raw]) noCodes(p.message)
})

test("학습 4단계: 실패한 잡 · 시작 거절 모두 우리말 글만 보이고 코드는 data 속성에 있다", async () => {
  const { TrainStep } = await load("components/works/training-steps/train-step.tsx")
  const { initialForm } = await load("lib/works/train/settings.ts")
  const { sample } = await load("lib/data-source/sample.ts")
  const data = (await sample.training()).data
  const info = data.info["table-sample-full"]
  const base = { model: data.models.at(-1), dataset: null, fileName: "학습표", info, form: initialForm(info), onForm: noop, onStart: noop, onRead: noop, onCancel: noop, onSettings: noop, onResult: noop, onGo: noop, blocked: null, made: null }
  const run = (code) => ({ job: { job_id: 1, kind: "train", status: "failed", error: { code, message: "engine said: out of memory" } }, logs: [] })
  const known = render(TrainStep, { ...base, run: run("training.out_of_memory") })
  noCodes(text(known), "실패한 잡")
  assert.match(text(known), /학습이 메모리 한도를 넘어 멈췄습니다/)
  assert.match(known, /data-error-code="training\.out_of_memory"/)
  // 기술 정보 칸도 엔진 낱말(regression · train/val/test)을 그대로 내지 않는다
  assert.match(text(known), /알고리즘 CatBoost 문제 종류 회귀 \(Regression\) 학습 \/ 검증 \/ 평가 비율/)
  assert.doesNotMatch(text(known), /\bregression\b|Train \/ Val/)
  const unknown = render(TrainStep, { ...base, run: run("training.brand_new_reason") })
  noCodes(text(unknown), "모르는 코드의 실패")
  assert.match(text(unknown), /알 수 없는 까닭으로 실패했습니다/)
  assert.match(unknown, /data-error-code="training\.brand_new_reason"/)
  const refused = render(TrainStep, { ...base, run: null, problem: { code: "training.bad_input", message: "학습 입력이 거절되었습니다. (training.bad_input)" } })
  noCodes(text(refused), "시작 거절")
  assert.match(refused, /data-problem-code="training\.bad_input"/)
})

test("추론: 켜기 실패 · 큰 추론 실패 · 엔진이 준 영어 글은 우리말로 바뀌고, 코드는 errorCode 와 data-error-code 에만 있다", async () => {
  const { runTable, idleView } = await load("lib/works/table-infer/run.ts")
  const ok = (data) => ({ kind: "ok", status: 200, data })
  const at = (state, more = {}) => ok({ ai_model_version_id: 1, prepare: null, serving: { state, desired_state: "on", changed_at: null, ...more } })
  const input = { rows: [{}], outOfRange: [], file: null, answers: null, bytes: 2, route: "online" }
  const base = { wake: async () => ok({ ai_model_version_id: 1, state: "waking" }), result: async () => ok({}), pause: async () => {}, now: () => 0, watch: () => () => {} }
  const last = async (port) => {
    const seen = []
    await runTable({ ...base, ...port }, input, idleView, (v) => seen.push(v), () => false)
    return seen.at(-1)
  }
  // 1) 모델이 켜지다 실패(모르는 코드)
  const queue = [at("off"), at("failed", { error_code: "serving.never_seen" })]
  const woke = await last({ serving: async () => queue.shift() })
  noCodes(woke.error, "켜기 실패")
  assert.equal(woke.errorCode, "serving.never_seen")
  // 2) 엔진이 영어 글만 준 거절 — 코드로 고른 우리말 글이 나간다
  const refused = await last({ serving: async () => at("on"), send: async () => ({ kind: "error", status: 422, code: "inference.input_rejected", message: "모델이 입력을 받지 않았습니다. 입력을 고쳐 주세요.", retryable: false, deMessage: "input rejected: INPUT_ORDER mismatch" }) })
  noCodes(refused.error, "영어 엔진 글")
  assert.equal(refused.error, "모델이 입력을 받지 않았습니다. 입력을 고쳐 주세요.")
  assert.equal(refused.errorCode, "inference.input_rejected")
  // 3) 큰 추론이 영어 글로 실패
  const job = await last({
    serving: async () => at("on"),
    send: async () => ok({ job_id: 3 }),
    job: async () => ok({ job_id: 3, kind: "infer", status: "failed", error: { code: "job.timed_out", message: "worker timed out after 300s" } }),
  })
  noCodes(job.error, "큰 추론 실패")
  assert.equal(job.error, "작업이 제한 시간을 넘겼습니다.")
  assert.equal(job.errorCode, "job.timed_out")
  // 화면: 알림 상자와 모델 상태 기록 줄
  const { TableRunProgress } = await load("components/works/inference-table/run-progress.tsx")
  const html = render(TableRunProgress, { view: { ...idleView, phase: "failed", steps: [{ state: "failed", at: null, errorCode: "serving.never_seen" }], error: woke.error, errorCode: "serving.never_seen" }, now: null, expectedSeconds: null })
  noCodes(text(html), "상태 기록")
  assert.match(html, /data-error-code="serving\.never_seen"/)
})

test("추론할 수 없는 까닭(모델 상세 · 목록 · 추론 화면): 엔진 판정 낱말과 코드는 글에 없다", async () => {
  const { inferenceView } = await load("lib/works/inference-entry.ts")
  const { NOT_READY_REASON } = await load("lib/data-source/real/inference.ts")
  const view = inferenceView({ state: "no_contract", missing: 1, source: "engine", detail: NOT_READY_REASON })
  assert.equal(view.ready, false)
  noCodes(view.reason)
  assert.doesNotMatch(view.reason, /\b(ready|pending|failed|queued|running|prepared)\b/)
})

test("Hub 목록 오류: 아는 코드는 우리말 표의 글, 영어뿐인 글은 비워 두고(다시 시도 단추만), 우리말 글은 그대로", async () => {
  const { listViewOf } = await load("lib/works/register-hub-pick.ts")
  const err = (code, message) => ({ state: "error", error: { status: 502, code, message } })
  assert.equal(listViewOf(err("registration.hub_unavailable", "hub down: ECONNREFUSED")).message, "Model Hub 정보를 가져오지 못했어요. 잠시 뒤 다시 시도해 주세요.")
  assert.equal(listViewOf(err("registration.brand_new", "psycopg.OperationalError: boom")).message, null)
  assert.equal(listViewOf(err("registration.brand_new", "견본에서 일부러 낸 오류예요.")).message, "견본에서 일부러 낸 오류예요.")
})

test("등록 오류 상자와 결과: 모르는 코드는 일반 문장이고 코드는 data-error-code 에만, 결과 글에는 모르는 낱말 코드가 없다", async () => {
  const { ReviewStep } = await load("components/works/register-review/review-step.tsx")
  const props = { groups: { model: [], dataset: [], visibility: "공개" }, notices: [], sending: false, onEdit: noop, onRegister: noop, onFix: noop, onPickOther: noop }
  for (const code of ["relay.deploy_engine_unreachable", "http.422", "registration.never_seen"]) {
    const html = render(ReviewStep, { ...props, error: { status: 500, code, message: "psycopg.OperationalError: request_id=7f3a" } })
    noCodes(text(html), code)
    assert.doesNotMatch(text(html), /psycopg|request_id/)
    assert.match(html, new RegExp(`data-error-code="${code.replace(/\./g, "\\.")}"`))
  }
  const { ResultPanel } = await load("components/works/register-review/result-panel.tsx")
  const view = {
    modelName: "시험 모델",
    registered: { ai_model_id: 1, ai_model_version_id: 2, from_row: false, hub_attachments: null, dataset: { title: "시험 표", name: "t", reused: false, notes: ["dataset_problem_ambiguous", "annotation_brand_new"] }, prepare_error: { code: "prep.brand_new_check", status: 500 } },
    readiness: null, visibility: "public", trainingDataset: null, supersedes: null, supersededBy: null, note: null,
  }
  const shown = text(render(ResultPanel, { view }))
  noCodes(shown, "등록 결과")
  assert.doesNotMatch(shown, /annotation_brand_new|brand_new_check/)
  assert.match(shown, /문제 종류\(분류 · 회귀\)를 하나로 정하지 못했습니다/)
})

test("우리말 문장표 두 곳(AI 엔진 코드 · 등록 코드)의 글에는 영어 낱말이 없다 — 고유 이름만 남는다", async () => {
  const { messageForError, KNOWN_CODES } = await load("lib/deploy-engine/messages.ts")
  const { ERROR_WORDS } = await load("lib/register/error-words.ts")
  const allowed = /\b(?:AI|AAS|AASX|CSV|MB|Model Hub|Hub)\b/g
  const english = (s) => s.replace(allowed, "").match(/[A-Za-z]{2,}/g) ?? []
  const lines = [...KNOWN_CODES].map((c) => [c, messageForError(c, 400)]).concat(Object.entries(ERROR_WORDS).map(([c, v]) => [c, v.text]))
  assert.ok(lines.length > 100)
  assert.deepEqual(lines.filter(([, s]) => english(s).length).map(([c, s]) => `${c}: ${english(s)}`), [])
})

test("모델 켜짐 · 꺼짐 상태 줄: 실패한 줄에도 코드가 글로 붙지 않는다", async () => {
  const { stepText } = await load("lib/works/table-infer/wake-steps.ts")
  assert.equal(stepText({ state: "failed", at: null, errorCode: "serving.oom" }), "실패")
})
