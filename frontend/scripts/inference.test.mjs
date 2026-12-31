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
    if (spec === "next/navigation") return { url: stub("export const useRouter = () => ({ push() {} }), usePathname = () => '/', useSearchParams = () => new URLSearchParams()"), shortCircuit: true }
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
  assert.match(text(render(Inference, ready)), /추론하기/)

  const blocked = text(render(Inference, await sampleData("surface-defect-classifier")))
  assert.match(blocked, /이 AI는 아직 추론할 수 없어요 AAS에 추론 입력 정보가 없어요 \(빠진 항목 2개\)\. 다른 AI 찾아보기/)
  assert.doesNotMatch(blocked, /추론하기|예시 이미지로 해보기/)

  const audio = text(render(Inference, { ...ready, model: { ...ready.model, dataType: "오디오" } }))
  assert.match(audio, /이 입력 종류의 추론 화면은 아직 없어요 데이터 종류: 오디오/)
  assert.doesNotMatch(audio, /추론하기|이미지를 여기로 끌어 놓으세요/)

  const noDemo = text(render(Inference, { ...ready, demo: null, detailHref: null }))
  assert.match(noDemo, /이 AI의 추론 화면은 아직 없어요/)
  assert.doesNotMatch(noDemo, /추론하기|AI 소개로 돌아가기/)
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
  const one = f.prepareInput(fields, null, { tab: "direct", rows: [{ sample_a: "11", sample_b: "3", sample_kind: "one", sample_note: "" }], csv: null })
  assert.deepEqual(one.input.outOfRange, [0])
  assert.equal(f.rangeText(fields[0]), "학습 범위 0~10")
  assert.equal(f.rangeText({ name: "n", dtype: "float", train_min: null, train_max: null }), null)

  const io = await load("lib/works/io-schema.ts")
  const ch = { name: "s", label: "값", unit: "u", required: true, range: { min: 0, max: 50 } }
  assert.equal(io.channelError(ch, "999"), null)
  assert.match(io.channelWarning(ch, "999"), /^범위 밖이에요 \(0–50 u\)\. 그대로 추론할 수 있어요\.$/)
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
  assert.match(full, /직접 입력 CSV 기준 입력/)
  assert.doesNotMatch(full, /JSON/)
  assert.match(full, /sample_a ?\* 지어낸 설명 단위 mm 학습 범위 0~10/)
  assert.match(full, /범위 밖 1줄 — 그대로 추론할 수 있어요/)
  assert.doesNotMatch(full, /학습 범위 아직 없음/)

  const bareFields = fields.map(({ train_min, train_max, ...rest }) => rest)
  const bare = draw(bareFields, direct)
  assert.doesNotMatch(bare, /학습 범위 아직 없음/)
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

  const other = await runSample("table-sample-full", (table, f) => {
    const base = baselineState(table, f)
    return { ...base, rows: base.rows.map((r) => ({ ...r, sample_temp: "55" })) }
  })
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
    now: () => 0,
    watch: () => () => {},
    ...more,
  })
  const input = { rows: [{}], outOfRange: [], file: null, answers: null, bytes: 2, route: "online" }
  const go = async (p, stopped = () => false) => {
    const seen = []
    await runTable(p, input, idleView, (v) => seen.push(v), stopped)
    return seen
  }

  const bad = port([at("off", "2026-01-05T00:00:00Z"), at("waking", "2026-01-05T00:00:02Z"), at("failed", "2026-01-05T00:00:09Z", { error_code: "serving.oom" })])
  const badLast = (await go(bad)).at(-1)
  assert.equal(badLast.error, "모델을 켜지 못했어요. 알 수 없는 까닭으로 실패했습니다. 잠시 뒤 다시 시도하고, 계속되면 관리자에게 알려 주세요.")
  assert.doesNotMatch(badLast.error, /serving\.oom/, "코드는 글에 없고 errorCode 에만 있다")
  assert.equal(badLast.errorCode, "serving.oom")
  assert.doesNotMatch(badLast.log.map((s) => s.note ?? "").join(" "), /serving\.oom/, "단계 기록 글에도 코드가 없다")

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
    ...["workbench.tsx", "run-progress.tsx", "input-tabs.tsx", "result.tsx"].map((x) => `components/works/inference-table/${x}`),
    ...["run.ts", "run-log.ts", "replay.ts", "wake-steps.ts", "fields.ts", "csv.ts", "result.ts"].map((x) => `lib/works/table-infer/${x}`),
  ]
  assert.deepEqual(lane.filter((p) => /setTimeout|setInterval|requestAnimationFrame|useSimulatedRun/.test(readFileSync(join(root, p), "utf8"))), [])
})

test("표 모델 쪽 — 견본 둘이 열리고, 예상 시간은 출처가 준 때만(없으면 줄이 없다), 연결이 없으면 추론이 꺼진다", async () => {
  const { sample } = await load("lib/data-source/sample.ts")
  const ids = await sample.staticIds("inference")
  assert.deepEqual(ids.slice(-2), ["table-sample-full", "table-sample-bare"])
  assert.equal((await sample.staticIds("model")).some((id) => id.startsWith("table-sample")), false)

  const { Inference } = await load("components/works/inference.tsx")
  const fullData = await sampleData("table-sample-full")
  const full = render(Inference, fullData)
  assert.match(text(full), /직접 입력 CSV 기준 입력/)
  assert.doesNotMatch(text(full), /JSON/)
  assert.match(full, /value="42\.5"/)
  assert.doesNotMatch(text(full), /예상 시간|켜는 데 보통|자리 잡기|아직 없음 단계|단계 기록 아직 없음|lucide-check/)
  const given = text(render(Inference, { ...fullData, table: { ...fullData.table, extra: { ...fullData.table.extra, expectedReadySeconds: 40 } } }))
  assert.match(given, /켜는 데 보통 40초쯤 걸려요/, "출처가 예상 시간을 주면 그때만 보인다")

  const bare = text(render(Inference, await sampleData("table-sample-bare")))
  assert.doesNotMatch(bare, /학습 범위 아직 없음/)
  assert.doesNotMatch(bare, /예상 시간|단계 기록 아직 없음|아직 없음 단계/)
  assert.doesNotMatch(bare, /기준 입력|자리 잡기/)

  const offline = render(Inference, { ...fullData, table: { ...fullData.table, replay: null } })
  assert.match(offline, /<button[^>]*\sdisabled=""[^>]*>추론하기/)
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

test("예측이 {이름: 값} 사전이면 이름을 칸 머리로, 값만 칸에 — 요약 · 오차 · 파일도 그 값으로", async () => {
  const r = await load("lib/works/table-infer/result.ts")
  const preds = [{ A1523: 1.2 }, { A1523: 1.4 }]
  assert.deepEqual(r.predictionKeys(preds), ["A1523"])
  assert.deepEqual(r.predictionScalars(preds), [1.2, 1.4])
  assert.equal(r.predictionKeys([1.2, 1.4]), null, "맨 값은 그대로")
  assert.equal(r.predictionKeys([{ a: 1 }, { b: 2 }]), null, "줄마다 이름이 다르면 그대로")
  assert.equal(r.predictionKeys([{ a: [1, 2] }]), null, "값이 목록이면 그대로")
  assert.deepEqual(r.predictionKeys([{ a: 1, b: 2 }]), ["a", "b"])
  assert.deepEqual(r.predictionScalars([{ a: 1, b: 2 }]), [{ a: 1, b: 2 }], "이름이 둘이면 요약은 세지 않는다")
  assert.equal(r.resultCsv(["x"], { rows: [{ x: 1 }, { x: 2 }], answers: null }, preds), "x,예측 A1523\r\n1,1.2\r\n2,1.4\r\n")

  const { TableResult } = await load("components/works/inference-table/result.tsx")
  const html = render(TableResult, {
    fields: [{ name: "x" }],
    input: { rows: [{ x: 1 }, { x: 2 }], answers: ["1.0", "1.5"], outOfRange: [] },
    result: { prediction_count: 2, predictions: preds, execution_ms: 16 },
    check: "off",
    fileName: "r.csv",
  })
  const shown = text(html)
  assert.doesNotMatch(html, /\{&quot;A1523&quot;|\{"A1523"/, "날 JSON 을 보이지 않는다")
  assert.match(shown, /예측\s*A1523/)
  assert.match(shown, /평균 1\.3/)
  assert.match(shown, /평균 절대 오차 \(MAE\) 0\.15/)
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
  assert.doesNotMatch(one, /평균|MAE|예측 분포|이전|대조 안 함/)

  const big = await runSample("table-sample-full", csvState)
  const many = draw(big)
  assert.match(many, /예측 120개 처리 시간 1\.8초 평균/)
  assert.match(many, /정답과 비교 \(120줄\) 평균 절대 오차 \(MAE\)/)
  assert.match(many, /예측 분포/)
  assert.match(many, /1–20 \/ 전체 120 이전 1 2 3 4 5 6 다음/)
  assert.doesNotMatch(many, /기준 답과 같음|기준 답과 다름/)

  const bare = draw(await runSample("table-sample-bare", csvState))
  assert.match(bare, /예측 3개 등록 예시 답과 대조 안 함 평균/)
  assert.doesNotMatch(bare, /처리 시간/)
  assert.doesNotMatch(bare, /MAE|범위 밖/)

  assert.match(draw(big, { ...big.last.result, predictions: null }), /예측 120개 처리 시간 1\.8초 결과가 파일로 저장됐어요\. 파일 받기는 아직 없음/)
})

test("다음에 할 일 — 끄기는 켜져 있을 때만, 복사는 한 곳을 지난다", async () => {
  const { TableNextSteps } = await load("components/works/inference-table/result.tsx")
  const none = () => {}
  const draw = (props) => render(TableNextSteps, { servingOn: true, onCsv: none, onSleep: none, ...props })
  const on = draw({})
  assert.match(text(on), /다음에 할 일 .*CSV로 여러 줄 추론 모델 끄기/)
  assert.doesNotMatch(on, /href=|추가 학습|AI 소개로 돌아가기/, "추론 화면에는 학습 · 상세로 가는 길이 없다")
  const off = draw({ servingOn: false })
  assert.doesNotMatch(text(off), /모델 끄기|꺼 주세요/)
  assert.doesNotMatch(off, /href=|추가 학습/)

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
  const enabled = (html) => !/<button[^>]*\sdisabled=""[^>]*>추론하기/.test(html)

  const sampled = render(Inference, data)
  assert.equal(enabled(sampled), true)
  const real = render(Inference, { ...data, mode: "real", table: { ...data.table, replay: null, compositionId: 3 } })
  assert.equal(enabled(real), true)
  assert.doesNotMatch(text(real), /추론 연결 아직 없음/)
  const noPair = render(Inference, { ...data, mode: "real", table: { ...data.table, replay: null, compositionId: null } })
  assert.equal(enabled(noPair), false)
  assert.match(text(noPair), /추론 연결 아직 없음/)
})

// ---- 추론 화면 다듬기(12-17 사람 의견): 바꾸기 · 학습 상자 없음 / 추론하기 / 잰 단계 기록 / 쪽 나누기

test("추론 화면에는 「다른 AI로 바꾸기」 도 학습으로 가는 상자도 없다 — 견본 · 실제, 표 · 사진 · 센서 모두. 모델 상세로 돌아가는 길만 있다", async () => {
  const { Inference } = await load("components/works/inference.tsx")
  const { sample } = await load("lib/data-source/sample.ts")
  const gone = /다른 AI로 바꾸기|우리 라인 데이터로|추가 학습|내 데이터로|href="\/training/
  const withDetail = (data, extra = {}) => ({ ...data, detailHref: "/models/made-up", ...extra })

  const table = (await sample.inference("table-sample-full")).data
  const pages = {
    "견본 표": withDetail(table),
    "실제 표": withDetail(table, { mode: "real", table: { ...table.table, replay: null, compositionId: 3 } }),
    "실제 표, 연결 없음": withDetail(table, { mode: "real", table: { ...table.table, replay: null, compositionId: null } }),
    사진: withDetail(await sampleData("yolov8-car-inspection")),
    센서: withDetail(await sampleData("predictive-maintenance")),
  }
  for (const [name, data] of Object.entries(pages)) {
    const html = render(Inference, data)
    assert.doesNotMatch(html, gone, name)
    for (const m of data.models) assert.ok(!html.includes(`<option value="${m.id}"`), `${name}: 모델 고르기 목록이 없다(${m.id})`)
    assert.match(html, /<a[^>]*href="\/models\/made-up"[^>]*>[^]*모델 상세/, `${name}: 모델 상세로 돌아가는 길`)
  }
  assert.doesNotMatch(text(render(Inference, { ...table, detailHref: null })), /모델 상세/, "상세 주소가 없으면 길도 없다")
})

test("단추 글은 「추론하기」 — 표 · 사진 · 센서가 모두 같고, 「AI 실행하기」 · 「실행 중」 은 어디에도 없다", async () => {
  const { Inference } = await load("components/works/inference.tsx")
  for (const id of ["table-sample-full", "yolov8-car-inspection", "predictive-maintenance"]) {
    const html = text(render(Inference, await sampleData(id)))
    assert.match(html, /추론하기/, id)
    assert.doesNotMatch(html, /AI 실행하기|실행 중|AI가 판단하는 중|실행 진행/, id)
  }
  for (const file of ["components/works/inference-table/workbench.tsx", "components/works/inference-shared.tsx", "components/works/inference-series-direct.tsx"]) {
    const src = readFileSync(join(root, file), "utf8")
    assert.match(src, /추론 중…/, `${file}: 돌고 있는 동안의 글`)
    assert.doesNotMatch(src, /AI 실행하기|실행 중|AI가 판단하는 중/, file)
  }
  assert.match(readFileSync(join(root, "components/works/inference-table/workbench.tsx"), "utf8"), /다시 추론하기/)
})

/** 가짜 시계 한 벌. 포트의 호출마다 정해 둔 ms 가 흐른다. */
const clocked = (servings, { ms = {}, execution = 38, sendFails = false } = {}) => {
  let t = 5_000_000
  const ok = (data) => ({ kind: "ok", status: 200, data })
  const tick = (name) => void (t += ms[name] ?? 0)
  const queue = [...servings]
  return {
    clock: () => t,
    port: {
      serving: async () => {
        tick("serving")
        return ok({ ai_model_version_id: 1, prepare: null, serving: { state: queue.length > 1 ? queue.shift() : queue[0], desired_state: "on", changed_at: null } })
      },
      wake: async () => (tick("wake"), ok({ ai_model_version_id: 1, state: "waking" })),
      send: async () => {
        tick("send")
        return sendFails ? { kind: "error", status: 422, code: "x", message: "못 보냄", retryable: false, deMessage: "지어낸 거절" } : ok({ result_id: 7, predictions: [3] })
      },
      result: async () => (tick("result"), ok({ result_id: 7, inference_job_id: null, input_row_count: 1, prediction_count: 1, predictions: [3], storage_object_id: null, execution_ms: execution, created_at: "" })),
      pause: async (s) => void (t += s * 1000),
      now: () => t,
      watch: () => () => {},
    },
  }
}
const oneRow = { rows: [{}], outOfRange: [], file: null, answers: null, bytes: 2, route: "online" }
const runClocked = async (c) => {
  const { runTable, idleView } = await load("lib/works/table-infer/run.ts")
  const seen = []
  await runTable(c.port, oneRow, idleView, (v) => seen.push(v), () => false)
  return { seen, last: seen.at(-1) }
}
const brief = (log) => log.map((s) => `${s.id}:${s.status}:${s.took}`)

test("단계 기록 — 꺼져 있던 모델: 상태 확인 · 깨우기 요청 · 켜짐 · 요청 보냄 · 답 받음을 포트 시계로 잰 ms 로 남긴다", async () => {
  const c = clocked(["off", "waking", "on"], { ms: { serving: 100, wake: 300, send: 500, result: 200 } })
  const { seen, last } = await runClocked(c)
  assert.equal(last.phase, "done")
  // 상태 확인 100 · 깨우기 요청 300 · 켜짐 = 요청 시작부터 켜졌다고 들을 때까지(300 + 100 + 쉼 2000 + 100) · 요청 보냄 500 · 답 받음 200
  assert.deepEqual(brief(last.log), ["check:done:100", "wake:done:300", "ready:done:2500", "send:done:500", "answer:done:200"])
  assert.deepEqual(last.log.map((s) => s.label), ["상태 확인", "모델 깨우기 요청", "모델 켜짐", "추론 요청 보냄", "답 받음"])
  assert.equal(last.log[0].note, "꺼져 있음")
  assert.equal(last.log[4].note, "엔진 처리 38ms")
  assert.equal(last.finishedAt - last.startedAt, 3300, "전체 = 단계 시간 + 켜는 동안 쉰 시간")
  // 켜지는 동안에는 「켜짐」 이 진행 중으로 먼저 보인다 — 끝난 뒤에야 한꺼번에 생기지 않는다
  const mid = seen.find((v) => v.log.at(-1)?.id === "ready" && v.log.at(-1).status === "running")
  assert.ok(mid, "진행 중인 켜짐 줄이 한 번은 보였다")
  assert.equal(mid.log.at(-1).took, null)
  assert.equal(mid.log.length, 3)
})

test("단계 기록 — 이미 켜져 있으면 깨우기 · 켜짐 줄이 없고, 엔진 처리 시간이 없으면 그 말도 없다", async () => {
  const { last } = await runClocked(clocked(["on"], { ms: { serving: 50, send: 400, result: 100 }, execution: null }))
  assert.deepEqual(brief(last.log), ["check:done:50", "send:done:400", "answer:done:100"])
  assert.equal(last.log[0].note, "켜져 있음")
  assert.equal(last.log[2].note, null)
  assert.equal(last.finishedAt - last.startedAt, 550)
})

test("단계 기록 — 실패하면 그 단계가 실패로 끝나고 걸린 시간이 남는다(켜기 실패 · 요청 거절)", async () => {
  const wake = await runClocked(clocked(["off", "failed"], { ms: { serving: 100, wake: 300 } }))
  assert.equal(wake.last.phase, "failed")
  assert.deepEqual(brief(wake.last.log), ["check:done:100", "wake:done:300", "ready:failed:400"])
  assert.equal(wake.last.finishedAt - wake.last.startedAt, 500)

  const sent = await runClocked(clocked(["on"], { ms: { serving: 100, send: 700 }, sendFails: true }))
  assert.equal(sent.last.phase, "failed")
  assert.equal(sent.last.error, "지어낸 거절")
  assert.deepEqual(brief(sent.last.log), ["check:done:100", "send:failed:700"])
})

test("단계 기록 — 견본 포트도 같은 단계를 같은 방식으로 잰다(견본이 따로 지어낸 단계 이름 · 시간이 없다)", async () => {
  const { runTable, idleView } = await load("lib/works/table-infer/run.ts")
  const { replayPort } = await load("lib/works/table-infer/replay.ts")
  const f = await load("lib/works/table-infer/fields.ts")
  const { table } = await sampleData("table-sample-full")
  const prepared = f.prepareInput(table.spec.features, table.spec.limits, baselineState(table, f))
  let t = 100
  const port = replayPort(table.replay, table.spec.ai_model_version_id, () => (t += 10))
  let last
  await runTable(port, prepared.input, idleView, (v) => (last = v), () => false)
  assert.deepEqual(last.log.map((s) => s.id), ["check", "wake", "ready", "send", "answer"])
  assert.ok(last.log.every((s) => s.status === "done" && Number.isInteger(s.took) && s.took > 0), "시계가 준 만큼만 걸린 시간이 된다")
  assert.equal(last.log.at(-1).note, "엔진 처리 38ms")
  assert.equal(port.watch(() => {})(), undefined, "견본은 1초마다 부르기를 하지 않는다")
})

test("「추론 진행」 — 시작 전엔 아무 줄도 없고(예상 시간 · 아직 없음 글 없음), 도는 동안 경과 초와 진행 중 단계를, 끝나면 전체 초를 보인다", async () => {
  const { TableRunProgress } = await load("components/works/inference-table/run-progress.tsx")
  const { idleView } = await load("lib/works/table-infer/run.ts")
  const draw = (view, now = null, expectedSeconds = null) => text(render(TableRunProgress, { view, now, expectedSeconds }))

  const before = draw(idleView)
  assert.match(before, /추론 진행/)
  assert.doesNotMatch(before, /예상 시간|아직 없음|단계 기록|경과|전체/)

  const c = clocked(["off", "waking", "on"], { ms: { serving: 100, wake: 300, send: 500, result: 200 } })
  const { seen, last } = await runClocked(c)
  const mid = seen.find((v) => v.log.at(-1)?.id === "ready" && v.log.at(-1).status === "running")
  const live = draw(mid, mid.startedAt + 1500)
  assert.match(live, /모델을 켜는 중 · 경과 1\.5초/)
  assert.match(live, /상태 확인 · 완료 · 0\.1초 · 꺼져 있음/)
  assert.match(live, /모델 깨우기 요청 · 완료 · 0\.3초/)
  assert.match(live, /모델 켜짐 · 진행 중 · 1\.4초/, "진행 중인 단계는 지금까지 지난 시간")

  const done = draw(last)
  assert.match(done, /완료 · 전체 3\.3초/)
  assert.match(done, /모델 켜짐 · 완료 · 2\.5초 추론 요청 보냄 · 완료 · 0\.5초 답 받음 · 완료 · 0\.2초 · 엔진 처리 38ms/)
  assert.doesNotMatch(done, /예상 시간|아직 없음/)
  assert.match(draw(last, null, 40), /켜는 데 보통 40초쯤 걸려요/, "출처가 준 예상 시간만 보인다")

  const failed = (await runClocked(clocked(["on"], { ms: { send: 700 }, sendFails: true }))).last
  assert.match(draw(failed), /멈춤 · 전체 0\.7초 .*추론 요청 보냄 · 실패 · 0\.7초/)
})

test("예측 표 — 줄이 많으면 20줄씩 끊고(45줄 → 3쪽: 20 · 20 · 5), 「n–m / 전체 N」 과 쪽 단추를 보인다", async () => {
  const { pageRange, pageButtons, PAGE_SIZE } = await load("lib/works/table-infer/result.ts")
  assert.equal(PAGE_SIZE, 20)
  const spans = [0, 1, 2].map((p) => pageRange(p, 45))
  assert.deepEqual(spans.map((s) => [s.from, s.to, s.to - s.from + 1, s.pages]), [[1, 20, 20, 3], [21, 40, 20, 3], [41, 45, 5, 3]])
  assert.deepEqual(pageRange(9, 45), { from: 41, to: 45, pages: 3, page: 2 }, "넘친 쪽은 마지막 쪽")
  assert.deepEqual(pageRange(0, 0), { from: 0, to: 0, pages: 1, page: 0 })
  assert.deepEqual(pageButtons(0, 3), [0, 1, 2])
  assert.deepEqual(pageButtons(0, 10), [0, 1, null, 9], "199줄 = 10쪽: 처음 곁 · 끝만")
  assert.deepEqual(pageButtons(5, 10), [0, null, 4, 5, 6, null, 9])

  const { TableResult } = await load("components/works/inference-table/result.tsx")
  const rows = Array.from({ length: 45 }, (_, i) => ({ sample_a: i * 1.5, sample_b: (i % 5) + 1, sample_kind: i % 2 ? "one" : "two" }))
  const predictions = rows.map((_, i) => i * 10 + 0.5)
  const input = { rows, outOfRange: [], file: null, answers: null, bytes: 2, route: "online" }
  const result = { result_id: 1, inference_job_id: null, input_row_count: 45, prediction_count: 45, predictions, storage_object_id: null, execution_ms: null, created_at: "" }
  const html = render(TableResult, { fields, input, result, check: "off", fileName: "r.csv" })
  const body = html.slice(html.indexOf("<tbody"), html.indexOf("</tbody>"))
  assert.equal(body.split("<tr").length - 1, 20, "첫 쪽은 20줄")
  assert.match(text(html), /1–20 \/ 전체 45 이전 1 2 3 다음/)
  assert.match(html, /aria-current="page"[^>]*>1</)
  assert.match(html, /<button[^>]*disabled=""[^>]*>이전/)
  const one = render(TableResult, { fields, input: { ...input, rows: rows.slice(0, 7) }, result: { ...result, predictions: predictions.slice(0, 7), prediction_count: 7 }, check: "off", fileName: "r.csv" })
  assert.match(text(one), /1–7 \/ 전체 7/)
  assert.doesNotMatch(one, /aria-label="결과 쪽"/, "한 쪽이면 쪽 단추가 없다")
})

test("예측 표 — 줄마다 보낸 입력 칸과 그 줄의 예측이 한 줄에 나란히 있어, 어느 줄에서 나온 답인지 보인다", async () => {
  const { TableResult } = await load("components/works/inference-table/result.tsx")
  const rows = Array.from({ length: 6 }, (_, i) => ({ sample_a: 100 + i, sample_b: (i % 5) + 1, sample_kind: i % 2 ? "one" : "two", sample_note: `n${i}` }))
  const predictions = rows.map((_, i) => 7000 + i)
  const input = { rows, outOfRange: [], file: null, answers: null, bytes: 2, route: "online" }
  const result = { result_id: 1, inference_job_id: null, input_row_count: 6, prediction_count: 6, predictions, storage_object_id: null, execution_ms: null, created_at: "" }
  const html = render(TableResult, { fields, input, result, check: "off", fileName: "r.csv" })
  assert.match(text(html), /줄 sample_a sample_b sample_kind sample_note 예측/, "입력 칸 이름 뒤에 예측 칸")
  const body = html.slice(html.indexOf("<tbody"), html.indexOf("</tbody>"))
  const lines = body.split("<tr").slice(1).map((r) => text(`<tr${r}`).trim())
  assert.deepEqual(
    lines,
    rows.map((r, i) => `${i + 1} ${r.sample_a} ${r.sample_b} ${r.sample_kind} ${r.sample_note} ${predictions[i]}`),
  )
  assert.doesNotMatch(text(html), /보낸 줄 .*받은 예측/, "줄 수가 맞으면 안내 글이 없다")
  const short = text(render(TableResult, { fields, input, result: { ...result, predictions: predictions.slice(0, 4), prediction_count: 4 }, check: "off", fileName: "r.csv" }))
  assert.match(short, /보낸 줄 6개, 받은 예측 4개예요/)
})
