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
