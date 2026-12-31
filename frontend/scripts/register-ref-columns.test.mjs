// 0343 12-23: 자동 기준 입력(reference/input.json)은 AAS 입력 열을 데이터셋에서 모두 찾으면 그 열만 AAS 순서로 담는다. 합성 입력만 쓴다(열 이름은 실제 데이터셋의 모양을 본뜬 가짜).
//   node --test scripts/register-ref-columns.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")

registerHooks({
  resolve(spec, context, next) {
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
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      })
      return { format: "module", source: outputText, shortCircuit: true }
    }
    return next(url, context)
  },
})


const load = (path) => import(pathToFileURL(join(root, path)).href)

const { aasFactsOf, checkDraft, newDraft, readFiles } = await load("lib/register/draft.ts")
const { sample } = await load("lib/data-source/sample.ts")
const { datasetReadView } = await load("lib/register/dataset-read.ts")
const { judgeMaterials } = await load("lib/register/bundle/materials.ts")
const { assembleBundle } = await load("lib/register/bundle/assemble.ts")
const { readZip, itemText } = await load("lib/register/bundle/zip-top.ts")

const query = (q) => ({ q, includeDeleted: false, limit: 50, offset: 0 })
const [item] = (await sample.hubItems(query("sample-tabular-molding"))).data.items
const environment = (await sample.hubEnvironment(item.instance_key)).data.environment
const base = aasFactsOf(environment)

// AAS: 입력 다섯(번호 순서) · 맞히는 열 하나. 데이터셋은 열 16개 — AAS 입력 5 · 맞히는 열 1 · 나머지 10(글 칸 둘 · 빈 칸 많음). 열 순서는 일부러 AAS 와 다르게.
const AAS_ORDER = ["CU", "H2SO4_2", "H2O2", "C/V SPEED", "TEMPERATE"]
const TARGET = "A1523"
const input = (name, i) => ({ name, meaning: "", unit: "", range: "", index: i + 1 })
const fake = (tool) => ({ ...base, tool, prefill: { ...base.prefill, outputTarget: { ...base.prefill.outputTarget, value: TARGET } }, inputs: { items: AAS_ORDER.map(input), ordered: true } })
const NUMERIC_EXTRA = ["H2SO4_1", "LAYERNR", "FLOW1", "FLOW2", "PRESS", "WIDTH", "T_IN", "T_OUT"]
const TEXT_EXTRA = ["LOTGROUP", "KDMAT"]
const cell = { CU: "1.5", H2SO4_2: "2.5", H2O2: "3.5", "C/V SPEED": "4.5", TEMPERATE: "5.5", A1523: "9.5", LOTGROUP: "GA", KDMAT: "M1" }
/** 열 이름 목록 → CSV(앞 두 줄). 숫자 나머지 열은 한 줄만 값이 있고 빈 칸이 많다. */
function dataset(columns) {
  const row = (r) => columns.map((c) => (c in cell ? (r === 0 || !TEXT_EXTRA.includes(c) ? cell[c] : "") : r === 0 ? "7" : "")).join(",")
  return new File([[columns.join(","), row(0), row(1)].join("\n") + "\n"], "pre_complete.csv")
}
const SCRAMBLED = ["LOTGROUP", "TEMPERATE", "H2SO4_1", "CU", "KDMAT", "LAYERNR", "H2O2", "FLOW1", "A1523", "FLOW2", "C/V SPEED", "PRESS", "WIDTH", "T_IN", "H2SO4_2", "T_OUT"]
assert.equal(SCRAMBLED.length, 16)

async function check(model, columns, change = {}) {
  const facts = fake(model.endsWith(".cbm") ? "CatBoost" : "")
  const draft = { ...newDraft(facts), path: "files", modelFile: new File(["x"], model), datasetFile: dataset(columns), ...change }
  const reads = await readFiles({ dataset: draft.datasetFile, input: draft.inputFile, answer: null }, facts)
  const c = checkDraft(draft, environment, facts, reads)
  return { c, facts, draft, reads }
}
const keysOf = (json) => Object.keys(JSON.parse(json)[0])

for (const model of ["pcb.onnx", "pcb.cbm"]) {
  test(`${model}: 데이터셋이 AAS 입력을 다 가지면 기준 입력은 AAS 입력 5개만 AAS 순서로 담긴다(글 칸 · 빈 칸이 많은 나머지 열은 넣지 않는다)`, async () => {
    const { c, facts, draft, reads } = await check(model, SCRAMBLED)
    assert.ok(c.materials, c.missing.map((m) => m.message).join(" / "))
    assert.deepEqual(keysOf(c.materials.inputJson), AAS_ORDER)
    assert.deepEqual(c.materials.columns, AAS_ORDER)
    assert.equal(JSON.parse(c.materials.inputJson).length, 1)
    assert.deepEqual(c.autoInput, { rows: 1, columns: 5, narrowed: AAS_ORDER })
    // 묶음 안 input.json · meta.json 도 같다
    const zip = await assembleBundle(draft.modelFile, c.materials, "# entry")
    const items = await readZip(zip)
    const read = async (name) => itemText(zip, items.find((i) => i.name === name), 1_000_000)
    assert.deepEqual(keysOf(await read("reference/input.json")), AAS_ORDER)
    assert.deepEqual(JSON.parse(await read("meta.json")).columns, AAS_ORDER)
    // 읽은 결과 줄: 사실대로 「넣지 않아요」
    const view = datasetReadView(draft.datasetFile, reads, facts, c.states.dataset, c.autoInput.narrowed)
    const line = view.lines.find((l) => /AAS 입력에 없는 열/.test(l.text))
    assert.equal(line.tone, "info")
    assert.match(line.text, /^AAS 입력에 없는 열 10개\(.*\)는 기준 입력 · 추론 입력에 넣지 않아요\.$/)
    assert.doesNotMatch(line.text, /함께 들어가요/)
    assert.ok(!view.lines.some((l) => /함께 들어가요/.test(l.text)))
    // 표의 「적혀 있지 않음」 줄도 같은 사실을 말한다(dataset-read.tsx 가 extraLeftOut 을 따른다)
    assert.equal(view.extraLeftOut, true)
  })

  test(`${model}: AAS 입력 하나를 데이터셋에서 빼면 예전처럼 나머지 열 전부가 기준 입력에 들어가고 「함께 들어가요」 로 알린다`, async () => {
    // H2O2 를 빼고 숫자 나머지 열 하나를 더해 입력 열을 15개로 맞춘다(글 칸 없음 — 막히지 않는 경우)
    const columns = [...AAS_ORDER.filter((n) => n !== "H2O2"), TARGET, ...NUMERIC_EXTRA, "EXTRA9", "EXTRA10", "EXTRA11", "EXTRA12", "EXTRA13"].slice(0, 16)
    assert.equal(columns.length, 16)
    const { c, facts, draft, reads } = await check(model, columns)
    assert.ok(c.materials, c.missing.map((m) => m.message).join(" / "))
    assert.equal(c.autoInput.columns, 15)
    assert.equal(c.autoInput.narrowed, null)
    assert.deepEqual(keysOf(c.materials.inputJson), columns.filter((n) => n !== TARGET))
    const view = datasetReadView(draft.datasetFile, reads, facts, c.states.dataset, c.autoInput.narrowed)
    const line = view.lines.find((l) => /AAS 입력에 없는 열/.test(l.text))
    assert.equal(line.tone, "warn")
    assert.match(line.text, /함께 들어가요/)
    assert.equal(view.extraLeftOut, false)
  })
}

test("AAS 입력을 못 찾으면(글 칸이 섞인 16열) 예전처럼 15칸이고 글 칸 때문에 막힌다 — 줄이지 않는다", async () => {
  const columns = SCRAMBLED.filter((n) => n !== "H2O2").concat("EXTRA")
  for (const model of ["pcb.onnx", "pcb.cbm"]) {
    const { c } = await check(model, columns)
    assert.equal(c.materials, null)
    assert.equal(c.autoInput, null)
    assert.match(c.missing.find((m) => m.key === "model.input").message, /글 칸 2개\(LOTGROUP, KDMAT\)/)
  }
})

test("AAS 에 입력 순서가 없으면 줄이지 않는다", async () => {
  const facts = { ...fake("CatBoost"), inputs: { items: AAS_ORDER.map(input), ordered: false } }
  const draft = { ...newDraft(facts), path: "files", modelFile: new File(["x"], "pcb.cbm"), datasetFile: dataset(["CU", "H2SO4_2", "H2O2", "C/V SPEED", "TEMPERATE", TARGET, ...NUMERIC_EXTRA]) }
  const reads = await readFiles({ dataset: draft.datasetFile, input: null, answer: null }, facts)
  const c = checkDraft(draft, environment, facts, reads)
  assert.deepEqual(c.autoInput, { rows: 1, columns: 13, narrowed: null })
})

test("사용자가 기준 입력 파일을 직접 올렸으면 그 파일 그대로(줄이지 않는다)", async () => {
  const names = [...AAS_ORDER, ...NUMERIC_EXTRA]
  const own = new File([[names.join(","), names.map(() => "1").join(",")].join("\n") + "\n"], "mine.csv")
  const { c, draft } = await check("pcb.cbm", SCRAMBLED, { inputFile: own })
  assert.equal(c.autoInput, null)
  assert.ok(c.materials, c.missing.map((m) => m.message).join(" / "))
  assert.deepEqual(keysOf(c.materials.inputJson), names)
  assert.equal(draft.inputFile, own)
})

test("실행 코드를 사용자가 가져온 길(own-code)이면 줄이지 않는다", async () => {
  const head = await (await load("lib/register/bundle/auto-input.ts")).readDatasetHead(dataset(SCRAMBLED), TARGET)
  const { autoTable, tableRead } = await load("lib/register/bundle/auto-input.ts")
  const run = (entry, inputAuto) => judgeMaterials({ modelFileName: "pcb.onnx", entry, requirements: null, input: tableRead(autoTable(head, null, {})), answer: null, answerPicked: false, target: TARGET, problem: "regression", classValues: [], aasTool: "", inputOrder: AAS_ORDER, inputAuto })
  const own = run(new Blob(["# own"]), true)
  assert.equal(own.plan.kind, "own-code")
  assert.equal(own.narrowed, null)
  assert.equal(keysOf(own.materials.inputJson).length, 15)
  const generated = run(null, true)
  assert.equal(generated.plan.kind, "generated")
  assert.deepEqual(generated.narrowed.kept, AAS_ORDER)
  assert.equal(generated.narrowed.dropped.length, 10)
  assert.equal(run(null, false).narrowed, null, "자동으로 채운 기준 입력이 아니면(inputAuto 없음) 줄이지 않는다")
})
