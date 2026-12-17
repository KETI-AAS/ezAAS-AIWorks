// 추론 화면의 갈래 · 표 모델 입력 · 실행 · 결과. 의존 없음:  node --test scripts/inference.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, relative, resolve, sep } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")
const stub = (source) => `data:text/javascript,${encodeURIComponent(source)}`

registerHooks({
  resolve(spec, context, next) {
    // 라우터는 그리는 동안 부르기만 하면 된다.
    if (spec === "next/navigation") return { url: stub("export const useRouter = () => ({ push() {} })"), shortCircuit: true }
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
const sampleData = async (id) => {
  const { sample } = await load("lib/data-source/sample.ts")
  return (await sample.inference(id)).data
}

// ---- 갈래

test("갈래는 입력 계약의 종류가 먼저, 없으면 데이터 종류 — 모르는 종류는 사진으로 가지 않는다", async () => {
  const { laneOf } = await load("lib/works/inference-lane.ts")
  const byType = Object.fromEntries(["시계열", "이미지", "정형 데이터", "텍스트", "오디오", "비디오", "멀티모달", ""].map((t) => [t, laneOf(t, null)]))
  assert.deepEqual(byType, { 시계열: "timeseries", 이미지: "image", "정형 데이터": "table", 텍스트: "unsupported", 오디오: "unsupported", 비디오: "unsupported", 멀티모달: "unsupported", "": "unsupported" })
  assert.equal(laneOf("이미지", "tabular"), "table")
  assert.equal(laneOf("시계열", "tabular"), "table")
  assert.equal(laneOf("정형 데이터", "image"), "image")
  assert.equal(laneOf("이미지", "audio"), "unsupported")
  assert.equal(laneOf("이미지", "constructor"), "unsupported")

  const { inputSpecOf } = await load("lib/works/io-schema.ts")
  const { model, dataset } = await sampleData("yolov8-car-inspection")
  assert.equal(inputSpecOf(model, dataset, "image", null).kind, "image")
  assert.equal(inputSpecOf(model, dataset, "table", null), null)
  assert.equal(inputSpecOf(model, dataset, "unsupported", null), null)
})

test("준비 안 된 모델 · 모르는 입력 종류 · 견본 값이 없는 출처에는 실행 단추가 없다", async () => {
  const { Inference } = await load("components/works/inference.tsx")
  const ready = await sampleData("yolov8-car-inspection")
  assert.match(text(render(Inference, ready)), /AI 실행하기/)

  const blocked = text(render(Inference, await sampleData("surface-defect-classifier")))
  assert.match(blocked, /이 AI는 아직 추론할 수 없어요 AAS에 추론 입력 정보가 없어요 \(빠진 항목 2개\)\. 다른 AI 찾아보기/)
  assert.doesNotMatch(blocked, /AI 실행하기|예시 이미지로 해보기/)

  const audio = text(render(Inference, { ...ready, model: { ...ready.model, dataType: "오디오" } }))
  assert.match(audio, /이 입력 종류의 추론 화면은 아직 없어요 데이터 종류: 오디오/)
  assert.doesNotMatch(audio, /AI 실행하기|이미지를 여기로 끌어 놓으세요/)

  const noDemo = text(render(Inference, { ...ready, demo: null, detailHref: null }))
  assert.match(noDemo, /이 AI의 추론 화면은 아직 없어요/)
  assert.doesNotMatch(noDemo, /AI 실행하기|AI 소개로 돌아가기/)
})

test("견본 값은 부품이 아니라 입구가 준다 — 브라우저로 가는 소스에 견본 글이 없고, 받은 값은 그대로 그려진다", async () => {
  const browserFiles = [
    "components/works/inference.tsx",
    "components/works/inference-image.tsx",
    "components/works/inference-series.tsx",
    "components/works/inference-series-direct.tsx",
    "components/works/inference-shared.tsx",
    "lib/works/io-schema.ts",
    "lib/works/inference-lane.ts",
  ]
  const words = ["MOTOR_A", "TEMP_01", "VIB_VEL", "2026-1124", "AX-3012", "도장 후 외관 검사", "검사자 서명", "진동 이상 예시", "과열 예시", "Bearing Wear", "Misalignment", "베어링 마모", "축 정렬 불량", "09:00:00,62.1"]
  const found = browserFiles.flatMap((f) => {
    const src = readFileSync(join(root, f), "utf8")
    return words.filter((w) => src.includes(w)).map((w) => `${f}: ${w}`)
  })
  assert.deepEqual(found, [])

  const { Inference } = await load("components/works/inference.tsx")
  const seen = text(render(Inference, await sampleData("predictive-maintenance")))
  assert.match(seen, /정상 예시 진동 이상 예시 과열 예시/)
  assert.match(seen, /허용 범위 -20–150 °C/)
  assert.match(seen, /허용 범위 0–50 mm\/s/)
  assert.match(seen, /허용 범위 0–100 A/)
})

// ---- 표 모델 입력 (칸 이름 · 값은 이 시험이 지어낸 것)

const fields = [
  { name: "sample_a", dtype: "float", train_min: 0, train_max: 10 },
  { name: "sample_b", dtype: "int", train_min: 1, train_max: 5 },
  { name: "sample_kind", dtype: "category", allowed_values: ["one", "two"] },
  { name: "sample_note", dtype: "string", is_required: false },
]

test("칸 검사 · 줄↔JSON 왕복 · 기준 입력은 첫 줄 하나", async () => {
  const f = await load("lib/works/table-infer/fields.ts")
  const good = { sample_a: "2.5", sample_b: "3", sample_kind: "one", sample_note: "" }
  assert.deepEqual(f.checkRows(fields, [good]), { rows: [{ sample_a: 2.5, sample_b: 3, sample_kind: "one" }], errors: [] })
  assert.deepEqual(
    f.checkRows(fields, [{ sample_a: "x", sample_b: "1.5", sample_kind: "three", sample_note: "" }, f.emptyRow(fields)]).errors.map((e) => e.message),
    [
      "1번째 줄 sample_a: 숫자로 입력해 주세요.",
      "1번째 줄 sample_b: 정수로 입력해 주세요.",
      "1번째 줄 sample_kind: 고를 수 있는 값이 아니에요.",
      "2번째 줄 sample_a: 비워 둘 수 없어요.",
      "2번째 줄 sample_b: 비워 둘 수 없어요.",
      "2번째 줄 sample_kind: 비워 둘 수 없어요.",
    ],
  )
  const json = f.rowsToJsonText(fields, [good])
  assert.deepEqual(f.parseJsonRows(json), { ok: true, rows: [{ sample_a: 2.5, sample_b: 3, sample_kind: "one" }] })
  assert.deepEqual(f.toTextRows(fields, f.parseJsonRows(json).rows), [good])
  assert.equal(f.parseJsonRows("[]").ok, false)
  assert.equal(f.parseJsonRows("{").ok, false)

  const baseline = [{ sample_a: 4, sample_b: 2, sample_kind: "two", other: 9 }, { sample_a: 5 }]
  assert.deepEqual(f.initialRows(fields, baseline), [{ sample_a: "4", sample_b: "2", sample_kind: "two", sample_note: "" }])
  assert.deepEqual(f.initialRows(fields, null), [f.emptyRow(fields)])
})

test("CSV — 따옴표 · BOM · 없는 필수 칸 · 정답 열, 파일 그대로 보내는 것은 남는 열이 없는 큰 파일뿐", async () => {
  const { loadCsv, toCsv } = await load("lib/works/table-infer/csv.ts")
  const f = await load("lib/works/table-infer/fields.ts")
  const source = (text, size = text.length) => ({ name: "t.csv", size, file: new Blob([text]), text })
  const withAnswer = loadCsv(fields, "sample_out", source('﻿sample_b,sample_a,sample_kind,sample_note,sample_out\r\n2,1.5,one,"a, b",7\n\n3,2,two,,8'))
  assert.deepEqual(withAnswer.rows, [
    { sample_a: "1.5", sample_b: "2", sample_kind: "one", sample_note: "a, b" },
    { sample_a: "2", sample_b: "3", sample_kind: "two", sample_note: "" },
  ])
  assert.deepEqual(withAnswer.answers, ["7", "8"])
  assert.deepEqual(withAnswer.ignored, ["sample_out"])

  const missing = loadCsv(fields, null, source("sample_a\n1"))
  assert.deepEqual(missing.missingRequired, ["sample_b", "sample_kind"])
  const state = (csv) => ({ tab: "csv", rows: [], jsonText: "[]", csv })
  assert.deepEqual(f.prepareInput(fields, null, state(missing)), { ok: false, reason: "필수 칸이 없어요: sample_b, sample_kind", errors: [] })
  assert.equal(f.prepareInput(fields, null, state(null)).reason, "먼저 CSV 파일을 골라 주세요.")

  const limits = { online_max_table_bytes: 10, job_max_input_bytes: 5000 }
  const plain = loadCsv(fields, null, source("sample_a,sample_b,sample_kind,sample_note\n1,2,one,"))
  assert.equal(f.prepareInput(fields, limits, state(plain)).input.file, plain.file)
  assert.equal(f.prepareInput(fields, limits, state(withAnswer)).input.file, null)
  assert.equal(f.prepareInput(fields, limits, state(withAnswer)).input.route, "job")
  assert.equal(f.prepareInput(fields, null, state(plain)).input.file, null)
  assert.match(f.prepareInput(fields, limits, state({ ...plain, size: 6000 })).reason, /큰 추론 상한 5\.0 KB를 넘어요/)
  assert.equal(toCsv(["a", "b"], [["=1+1", -2]]), "a,b\r\n'=1+1,-2\r\n")
})

test("학습 범위 밖은 세기만 하고 막지 않는다 — 표 · 시계열 직접 입력 · 시계열 CSV", async () => {
  const f = await load("lib/works/table-infer/fields.ts")
  const rows = [
    { sample_a: "99", sample_b: "3", sample_kind: "one", sample_note: "" },
    { sample_a: "3", sample_b: "3", sample_kind: "one", sample_note: "" },
    { sample_a: "-1", sample_b: "9", sample_kind: "two", sample_note: "" },
  ]
  const prepared = f.prepareInput(fields, null, { tab: "direct", rows, jsonText: "[]", csv: null })
  assert.equal(prepared.ok, true)
  assert.deepEqual(prepared.input.outOfRange, [0, 2])
  const json = f.prepareInput(fields, null, { tab: "json", rows: [], jsonText: '[{"sample_a": 11}]', csv: null })
  assert.deepEqual(json.input.outOfRange, [0])
  assert.equal(f.rangeText(fields[0]), "학습 범위 0~10")
  assert.equal(f.rangeText({ name: "n", dtype: "float", train_min: null, train_max: null }), null)

  const io = await load("lib/works/io-schema.ts")
  const ch = { name: "s", label: "값", unit: "u", required: true, range: { min: 0, max: 50 } }
  assert.equal(io.channelError(ch, "999"), null)
  assert.match(io.channelWarning(ch, "999"), /^범위 밖이에요 \(0–50 u\)\. 그대로 실행할 수 있어요\.$/)
  assert.equal(io.channelWarning(ch, "10"), null)
  assert.equal(io.channelWarning({ ...ch, range: null }, "999"), null)
  assert.equal(io.channelError(ch, ""), "값을 입력해 주세요.")
  const spec = { windowLength: 2, channels: [ch] }
  const series = [{ values: { s: 999 } }, { values: { s: 1 } }]
  assert.deepEqual(io.validateSeries(series, spec), [])
  assert.deepEqual(io.rangeWarnings(series, spec).map((w) => w.row), [1])
  assert.equal(io.validateSeries([{ values: { s: null } }, { values: { s: 1 } }], spec).length, 1)
})

test("입력 카드 — 탭 셋 · 기준 입력 · 범위와 「아직 없음」 · 설명이 없으면 이름만", async () => {
  const { TableInputCard } = await load("components/works/inference-table/input-tabs.tsx")
  const f = await load("lib/works/table-infer/fields.ts")
  const draw = (fs, state, more = {}) =>
    text(render(TableInputCard, { fields: fs, state, prepared: f.prepareInput(fs, null, state), attempted: false, baseline: null, sampleCsv: null, answerColumn: null, templateName: "t.csv", disabled: false, onChange() {}, ...more }))
  const direct = { tab: "direct", rows: [{ sample_a: "99", sample_b: "3", sample_kind: "one", sample_note: "" }], jsonText: "[]", csv: null }
  const full = draw([{ ...fields[0], unit: "mm", description: "지어낸 설명" }, ...fields.slice(1)], direct, { baseline: [{ sample_a: 1 }] })
  assert.match(full, /직접 입력 JSON CSV 기준 입력/)
  assert.match(full, /sample_a ?\* 지어낸 설명 단위 mm 학습 범위 0~10/)
  assert.match(full, /범위 밖 1줄 — 그대로 실행할 수 있어요/)
  assert.doesNotMatch(full, /학습 범위 아직 없음/)

  const bareFields = fields.map(({ train_min, train_max, ...rest }) => rest)
  const bare = draw(bareFields, direct)
  assert.match(bare, /학습 범위 아직 없음/)
  assert.doesNotMatch(bare, /기준 입력|단위|범위 밖/)

  const csv = draw(fields, { ...direct, tab: "csv" }, { sampleCsv: { name: "s.csv", text: "" } })
  assert.match(csv, /CSV 고르기 CSV 양식 받기 견본 CSV로 채우기/)
  assert.doesNotMatch(draw(fields, { ...direct, tab: "csv" }), /견본 CSV로 채우기/)
})

// ---- 표 모델 실행 (견본 둘로 돈다)

const runSample = async (id, state) => {
  const { runTable, idleView } = await load("lib/works/table-infer/run.ts")
  const { replayPort } = await load("lib/works/table-infer/replay.ts")
  const f = await load("lib/works/table-infer/fields.ts")
  const { table } = await sampleData(id)
  const prepared = f.prepareInput(table.spec.features, table.spec.limits, state(table, f))
  assert.equal(prepared.ok, true)
  const port = replayPort(table.replay, table.spec.ai_model_version_id)
  const seen = []
  await runTable(port, prepared.input, idleView, (v) => seen.push(v), () => false)
  return { seen, last: seen.at(-1), port, table, input: prepared.input }
}
const baselineState = (table, f) => ({ tab: "direct", rows: f.initialRows(table.spec.features, table.extra.baseline.rows), jsonText: "[]", csv: null })

test("꺼진 모델은 켜고 나서 보낸다 — 저장해 둔 입력에만 답이 있고, 끄면 기록에 남는다", async () => {
  const { sleepModel, runTable } = await load("lib/works/table-infer/run.ts")
  const run = await runSample("table-sample-full", baselineState)
  assert.deepEqual([...new Set(run.seen.map((v) => v.phase))], ["waking", "sending", "done"])
  assert.deepEqual(run.last.steps.map((s) => s.state), ["off", "waking", "on"])
  assert.deepEqual(run.last.result.predictions, run.table.extra.baseline.answers)
  assert.equal(run.last.result.execution_ms, 38)
  const slept = await sleepModel(run.port, run.last)
  assert.equal(slept.serving, "off")
  assert.deepEqual(slept.steps.map((s) => s.state), ["off", "waking", "on", "off"])
  let again = slept
  await runTable(run.port, run.input, slept, (v) => (again = v), () => false)
  assert.equal(again.phase, "done")
  assert.deepEqual(again.steps.map((s) => s.state), ["off", "waking", "on"], "끈 뒤 다시 실행하면 꺼짐부터 새 기록")

  const other = await runSample("table-sample-full", (table, f) => ({ tab: "json", rows: [], jsonText: '[{"sample_temp": 55}]', csv: null }))
  assert.equal(other.last.phase, "failed")
  assert.equal(other.last.error, other.table.replay.noAnswer)
  assert.equal(other.last.result, null)
  assert.deepEqual(other.last.steps.map((s) => s.state), ["off", "waking", "on"])
})

test("견본 CSV 120줄은 큰 추론 길로 간다 — 들은 줄 수를 보이고 끝난 뒤 결과를 받는다", async () => {
  const { loadCsv } = await load("lib/works/table-infer/csv.ts")
  const run = await runSample("table-sample-full", (table) => {
    const { name, text: csvText } = table.extra.sampleCsv
    return { tab: "csv", rows: [], jsonText: "[]", csv: loadCsv(table.spec.features, "sample_wear", { name, size: csvText.length, file: null, text: csvText }) }
  })
  assert.equal(run.input.route, "job")
  assert.equal(run.input.answers.length, 120)
  assert.deepEqual(run.seen.filter((v) => v.phase === "job").map((v) => `${v.job.status} ${v.job.processed}/${v.job.total}`), ["running 60/120", "succeeded 120/120"])
  assert.equal(run.last.phase, "done")
  assert.equal(run.last.result.prediction_count, 120)
})

test("기다림 · 켜기 실패 · 멈춤 · 결과 조회 실패 — 그리고 표 갈래에는 타이머가 없다", async () => {
  const { runTable, idleView } = await load("lib/works/table-infer/run.ts")
  const ok = (data) => ({ kind: "ok", status: 200, data })
  const fail = { kind: "error", status: 500, code: "x", message: "못 읽음", retryable: false, deMessage: null }
  const at = (state, changed_at, more = {}) => ok({ ai_model_version_id: 1, prepare: null, serving: { state, desired_state: "on", changed_at, ...more } })
  const port = (servings, more = {}) => ({
    paused: [],
    serving: async () => servings.shift(),
    wake: async () => ok({ ai_model_version_id: 1, state: "waking" }),
    send: async () => ok({ result_id: 7, predictions: [3] }),
    result: async () => fail,
    async pause(s) {
      this.paused.push(s)
    },
    ...more,
  })
  const input = { rows: [{}], outOfRange: [], file: null, answers: null, bytes: 2, route: "online" }
  const go = async (p, stopped = () => false) => {
    const seen = []
    await runTable(p, input, idleView, (v) => seen.push(v), stopped)
    return seen
  }

  const bad = port([at("off", "2026-01-05T00:00:00Z"), at("waking", "2026-01-05T00:00:02Z"), at("failed", "2026-01-05T00:00:09Z", { error_code: "serving.oom" })])
  assert.equal((await go(bad)).at(-1).error, "모델을 켜지 못했어요. (serving.oom)")

  const slow = port([{ kind: "wait", retryAfterSeconds: 5, code: "busy", message: "" }, at("on", null)])
  const slowLast = (await go(slow)).at(-1)
  assert.deepEqual(slow.paused, [5])
  assert.equal(slowLast.phase, "done", "바로 받은 답은 결과 조회가 실패해도 보인다")
  assert.deepEqual(slowLast.result.predictions, [3])
  assert.equal(slowLast.result.execution_ms, null)

  assert.deepEqual(await go(port([at("on", null)]), () => true), [])

  const { appendStep, tookSeconds, stepText } = await load("lib/works/table-infer/wake-steps.ts")
  let steps = appendStep([], { state: "waking", changed_at: "2026-01-05T00:00:02Z" })
  assert.equal(appendStep(steps, { state: "waking", changed_at: "2026-01-05T00:00:03Z" }), steps)
  assert.equal(appendStep(steps, { state: "off", changed_at: "2026-01-05T00:00:01Z" }), steps)
  steps = appendStep(steps, { state: "on", changed_at: "2026-01-05T00:00:44Z" })
  assert.equal(stepText(steps[1], tookSeconds(steps, 1), "UTC"), "켜짐 00:00:44 · 걸린 42초")
  assert.equal(stepText({ state: "on", at: null, errorCode: null }), "켜짐")

  const lane = [
    ...["workbench.tsx", "run-progress.tsx", "input-tabs.tsx"].map((x) => `components/works/inference-table/${x}`),
    ...["run.ts", "replay.ts", "wake-steps.ts", "fields.ts", "csv.ts"].map((x) => `lib/works/table-infer/${x}`),
  ]
  assert.deepEqual(lane.filter((p) => /setTimeout|setInterval|requestAnimationFrame|useSimulatedRun/.test(readFileSync(join(root, p), "utf8"))), [])
})

test("표 모델 쪽 — 견본 둘이 열리고, 단계 · 예상 시간은 출처가 준 때만, 연결이 없으면 실행이 꺼진다", async () => {
  const { sample } = await load("lib/data-source/sample.ts")
  const ids = await sample.staticIds("inference")
  assert.deepEqual(ids.slice(-2), ["table-sample-full", "table-sample-bare"])
  assert.equal((await sample.staticIds("model")).some((id) => id.startsWith("table-sample")), false)

  const { Inference } = await load("components/works/inference.tsx")
  const fullData = await sampleData("table-sample-full")
  const full = render(Inference, fullData)
  assert.match(text(full), /직접 입력 JSON CSV 기준 입력/)
  assert.match(full, /value="42\.5"/)
  assert.match(text(full), /켜는 데 보통 40초쯤 걸려요/)
  assert.match(text(full), /자리 잡기 모델 파일 받기 모델 불러오기 첫 답 확인/)
  assert.doesNotMatch(text(full), /AI 소개로 돌아가기|단계 기록 아직 없음|lucide-check/)

  const bare = text(render(Inference, await sampleData("table-sample-bare")))
  assert.match(bare, /학습 범위 아직 없음/)
  assert.match(bare, /예상 시간 아직 없음 단계 기록 아직 없음/)
  assert.doesNotMatch(bare, /기준 입력|자리 잡기/)

  const offline = render(Inference, { ...fullData, table: { ...fullData.table, replay: null } })
  assert.match(offline, /<button[^>]*\sdisabled=""[^>]*>AI 실행하기/)
  assert.match(text(offline), /추론 연결 아직 없음/)
})

// ---- 표 모델 결과

test("요약 · 오차 · 처리 시간 · 기준 답 대조", async () => {
  const r = await load("lib/works/table-infer/result.ts")
  assert.deepEqual(r.summarize([1, 3, "2", null]), { count: 2, mean: 2, min: 1, max: 3 })
  assert.deepEqual(r.errorStats([1, 5, 9, "x"], ["2", "3", "", "4"]), { withAnswer: 2, mae: 1.5, rmse: Math.sqrt(2.5), maxAbs: 2 })
  assert.equal(r.errorStats([1], null), null)
  assert.equal(r.errorStats([1], [""]), null)
  assert.equal(r.histogram([0, 5, 10], 2).map((b) => b.count).join(), "1,2")
  assert.deepEqual([null, 38, 1840].map(r.durationText), ["처리 시간 아직 없음", "처리 시간 38ms", "처리 시간 1.8초"])

  const baseline = { rows: [{ a: 1.5 }], answers: [0.3] }
  assert.equal(r.answerCheckOf(true, baseline, [{ a: 1.5 }], [0.1 + 0.2]), "same")
  assert.equal(r.answerCheckOf(true, baseline, [{ a: 1.5 }], [0.31]), "differs")
  assert.equal(r.answerCheckOf(true, baseline, [{ a: 9 }], [0.3]), null)
  assert.equal(r.answerCheckOf(true, { rows: [{ a: 1.5 }], answers: null }, [{ a: 1.5 }], [0.3]), "off", "기준 답이 없으면 깃발과 상관없이 대조 안 함")
  assert.equal(r.answerCheckOf(true, null, [{ a: 1.5 }], [0.3]), "off")
  assert.equal(r.answerCheckOf(false, baseline, [{ a: 1.5 }], [0.3]), "off")
  assert.equal(r.resultCsv(["a"], { rows: [{ a: 1 }], answers: ["2"] }, [3]), "a,예측,정답\r\n1,3,2\r\n")
})

test("결과 화면 — 기준 답과 같음 · 오차와 쪽 넘김 · 답 대조 안 함 · 파일로만 온 결과", async () => {
  const { TableResult } = await load("components/works/inference-table/result.tsx")
  const { answerCheckOf } = await load("lib/works/table-infer/result.ts")
  const { loadCsv } = await load("lib/works/table-infer/csv.ts")
  const draw = (run, result = run.last.result) =>
    text(render(TableResult, { fields: run.table.spec.features, input: run.input, result, check: answerCheckOf(run.table.extra.answerCheck, run.table.extra.baseline, run.input.rows, result.predictions ?? []), fileName: "r.csv" }))
  const csvState = (table) => {
    const { name, text: csvText } = table.extra.sampleCsv
    return { tab: "csv", rows: [], jsonText: "[]", csv: loadCsv(table.spec.features, table.spec.output_contract.outputs[0].name, { name, size: csvText.length, file: null, text: csvText }) }
  }

  const one = draw(await runSample("table-sample-full", baselineState))
  assert.match(one, /예측 1개 기준 답과 같음 처리 시간 38ms/)
  assert.doesNotMatch(one, /평균|MAE|예측 분포|이전|답 대조 안 함/)

  const big = await runSample("table-sample-full", csvState)
  const many = draw(big)
  assert.match(many, /예측 120개 처리 시간 1\.8초 평균/)
  assert.match(many, /정답과 비교 \(120줄\) 평균 절대 오차 \(MAE\)/)
  assert.match(many, /예측 분포/)
  assert.match(many, /이전 1 \/ 3 다음/)
  assert.doesNotMatch(many, /기준 답과 같음|기준 답과 다름/)

  const bare = draw(await runSample("table-sample-bare", csvState))
  assert.match(bare, /예측 3개 답 대조 안 함 처리 시간 아직 없음/)
  assert.doesNotMatch(bare, /MAE|범위 밖/)

  assert.match(draw(big, { ...big.last.result, predictions: null }), /예측 120개 처리 시간 1\.8초 결과가 파일로 저장됐어요\. 파일 받기는 아직 없음/)
})

test("다음에 할 일 — 끄기는 켜져 있을 때만, 복사는 한 곳을 지난다", async () => {
  const { TableNextSteps } = await load("components/works/inference-table/result.tsx")
  const none = () => {}
  const draw = (props) => render(TableNextSteps, { modelId: "m1", detailHref: null, servingOn: true, onCsv: none, onSleep: none, ...props })
  const on = draw({})
  assert.match(text(on), /다음에 할 일 .*내 데이터로 추가 학습 CSV로 여러 줄 추론 모델 끄기/)
  assert.match(on, /href="\/training"/)
  assert.doesNotMatch(text(on), /AI 소개로 돌아가기/)
  const off = draw({ servingOn: false, detailHref: "/models/m1" })
  assert.doesNotMatch(text(off), /모델 끄기|꺼 주세요/)
  assert.match(off, /href="\/training\?model=m1"/)
  assert.match(text(off), /AI 소개로 돌아가기/)

  const { copyText } = await load("lib/works/copy-text.ts")
  const saved = Object.getOwnPropertyDescriptor(globalThis, "navigator")
  const give = (value) => Object.defineProperty(globalThis, "navigator", { configurable: true, value })
  try {
    const got = []
    give({ clipboard: { writeText: async (t) => void got.push(t) } })
    assert.equal(await copyText("가나"), "clipboard")
    assert.deepEqual(got, ["가나"])
    give({})
    assert.equal(await copyText("가나"), "failed", "클립보드도 문서도 없으면 복사했다고 하지 않는다")
  } finally {
    Object.defineProperty(globalThis, "navigator", saved)
  }
  const direct = ["components/works/inference-image.tsx", "components/works/inference-table/result.tsx"].filter((p) => readFileSync(join(root, p), "utf8").includes("navigator.clipboard"))
  assert.deepEqual(direct, [])
})

// ---- 출처에 따른 실행 연결(쓰기2)

test("화면: 실제 출처에서 짝 번호가 있으면 실행 단추가 켜지고, 없으면 꺼지고 「추론 연결 아직 없음」 — 견본은 그대로", async () => {
  const { Inference } = await load("components/works/inference.tsx")
  const { sample } = await load("lib/data-source/sample.ts")
  const data = (await sample.inference("table-sample-full")).data
  const enabled = (html) => !/<button[^>]*\sdisabled=""[^>]*>AI 실행하기/.test(html)

  const sampled = render(Inference, data)
  assert.equal(enabled(sampled), true)
  const real = render(Inference, { ...data, mode: "real", table: { ...data.table, replay: null, compositionId: 3 } })
  assert.equal(enabled(real), true)
  assert.doesNotMatch(text(real), /추론 연결 아직 없음/)
  const noPair = render(Inference, { ...data, mode: "real", table: { ...data.table, replay: null, compositionId: null } })
  assert.equal(enabled(noPair), false)
  assert.match(text(noPair), /추론 연결 아직 없음/)
})
