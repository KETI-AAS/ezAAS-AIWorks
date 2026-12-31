// 0343 12-23 사람 「1번으로 가자」: 파이썬이 아닌 모델은 ONNX 로 내보내 서빙한다. 화면이 .onnx 를 읽고(라이브러리 없이) · AAS 와 맞대고 · 실행 코드로 묶는다.
// 실제 모델 시험은 D:\tmp 의 사본을 읽는다(회사 데이터라 리포에 넣지 않는다 — 없으면 건너뛴다). 열 이름은 쓰지 않고 수만 본다.
//   node --test scripts/register-onnx.test.mjs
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
const React = require("react")
const { renderToStaticMarkup } = require("react-dom/server")
const O = await load("lib/register/onnx-read.ts")
const { readModelFacts } = await load("lib/register/model-read.ts")
const M = await load("lib/register/model-match.ts")
const G = await load("lib/register/language-gate.ts")
const T = await load("lib/register/bundle/tools.ts")
const { truthOfFacts, modelInputsOf } = await load("lib/register/input-truth.ts")
const { judgeMaterials, orderedColumns, aasOrderedColumns } = await load("lib/register/bundle/materials.ts")
const { assembleBundle, REQUIREMENTS } = await load("lib/register/bundle/assemble.ts")
const { autoTable, readDatasetHead, tableRead } = await load("lib/register/bundle/auto-input.ts")
const { readZip, itemText } = await load("lib/register/bundle/zip-top.ts")
const { toolLabelOf } = await load("lib/register/model-review.ts")
const { warningRows } = await load("lib/register/step-sections.ts")
const { factRows, LanguageNotice } = await load("components/works/register-input/model-materials.tsx")

const REAL = "D:/tmp/aiworks-v2/onnx/pcb_catboost.onnx"
const REAL_MISSING = !existsSync(REAL) && `실제 ONNX 사본이 없어 건너뜀: ${REAL}`

// ── 작은 protobuf 쓰개(시험 전용) ─────────────────────────────

const varint = (n) => {
  let v = BigInt(n)
  if (v < 0n) v += 1n << 64n // 음수 int64 는 10바이트
  const out = []
  do {
    let b = Number(v & 0x7fn)
    v >>= 7n
    if (v) b |= 0x80
    out.push(b)
  } while (v)
  return out
}
const key = (no, wire) => varint(no * 8 + wire)
const vf = (no, n) => [...key(no, 0), ...varint(n)]
const lf = (no, payload) => {
  const b = typeof payload === "string" ? [...new TextEncoder().encode(payload)] : payload
  return [...key(no, 2), ...varint(b.length), ...b]
}
const dim = (d) => lf(1, typeof d === "string" ? lf(2, d) : vf(1, d))
/** TypeProto(tensor_type): 원소 꼴 번호 · 모양 */
const tensor = (elem, shape) => lf(1, [...vf(1, elem), ...(shape ? lf(2, shape.flatMap(dim)) : [])])
const valueInfo = (name, type) => [...lf(1, name), ...lf(2, type)]
const FLOAT = 1
const INT64 = 7
const DOUBLE = 11
const big = (n) => new Array(n).fill(7)

/** 입력 둘(a · b 각 [N, 1]) + initializer w(graph.input 에도 적힘) + 라벨 · 확률(seq) 출력인 분류기 꼴. 큰 node · raw_data 를 품는다. */
function tinyNamed() {
  const graph = [
    ...lf(1, big(150_000)), // node: 통째로 건너뛰어야 한다
    ...lf(2, "g"),
    ...lf(5, [...vf(1, 3), ...vf(2, FLOAT), ...lf(9, big(120_000)), ...lf(8, "w")]), // initializer: 이름이 값 뒤에 있다
    ...lf(11, valueInfo("a", tensor(FLOAT, ["N", 1]))),
    ...lf(11, valueInfo("b", tensor(DOUBLE, ["N", 1]))),
    ...lf(11, valueInfo("w", tensor(FLOAT, [3]))),
    ...lf(12, valueInfo("label", tensor(INT64, ["N"]))),
    ...lf(12, valueInfo("probabilities", lf(4, []))),
  ]
  return new Uint8Array([
    ...vf(1, 7),
    ...lf(2, "skl2onnx"),
    ...lf(3, "1.16.0"),
    ...lf(7, graph),
    ...lf(8, [...lf(1, ""), ...vf(2, 15)]),
    ...lf(8, [...lf(1, "ai.onnx.ml"), ...vf(2, 3)]),
  ])
}

/** 입력 하나 [N, k](k 는 숫자 · 이름 · -1) + 실수 출력 하나 — 표 회귀 모델 꼴. */
function tinyStacked({ k = 3, producer = "CatBoost", elem = FLOAT, shape = null, outputs = 1 } = {}) {
  const graph = [
    ...lf(11, valueInfo("x", tensor(elem, shape ?? ["N", k]))),
    ...Array.from({ length: outputs }, (_, i) => lf(12, valueInfo(`out${i}`, tensor(FLOAT, ["N"])))).flat(),
  ]
  return new Uint8Array([...vf(1, 8), ...lf(2, producer), ...lf(3, "9.9"), ...lf(7, graph), ...lf(8, [...lf(1, ""), ...vf(2, 17)])])
}

/** 읽은 조각 크기를 적는 Blob(통째로 올리지 않는지 본다). */
function counted(bytes) {
  const blob = new Blob([bytes])
  const log = []
  return { log, blob: { size: blob.size, slice: (a = 0, b = blob.size) => (log.push(Math.min(b, blob.size) - a), blob.slice(a, b)) } }
}

// ── 읽기 ─────────────────────────────────────────────

test("실제 ONNX(CatBoost 가 내보낸 표 회귀 모델): 입력 하나 [N, 5] float · 출력 하나 [N] float · 내보낸 도구 · 연산자 묶음", { skip: REAL_MISSING }, async () => {
  const bytes = readFileSync(REAL)
  const got = await readModelFacts(new File([bytes], "m.onnx"))
  assert.equal(got.kind, "onnx")
  assert.equal(got.producer, "CatBoost")
  assert.match(got.producerVersion, /^\d+\.\d+(\.\d+)?$/, "빌드 정보 여러 줄 · 메일이 아니라 버전 숫자만")
  assert.deepEqual(got.opsets, ["ai.onnx.ml 2"])
  assert.equal(got.inputs.length, 1)
  assert.deepEqual([got.inputs[0].type, got.inputs[0].elem, got.inputs[0].shape], ["tensor", "float", ["N", 5]])
  assert.equal(got.outputs.length, 1)
  assert.deepEqual([got.outputs[0].type, got.outputs[0].elem, got.outputs[0].shape], ["tensor", "float", ["N"]])
  assert.deepEqual(O.onnxInputs(got), { kind: "stacked", name: got.inputs[0].name, count: 5 })
  // 큰 node(트리 값)는 건너뛴다 — 창 하나를 넘게 읽지 않고, 읽은 합도 파일보다 훨씬 작다
  const c = counted(bytes)
  assert.equal((await O.readOnnx(c.blob)).kind, "onnx")
  assert.ok(Math.max(...c.log) <= 64 * 1024, `가장 큰 조각 ${Math.max(...c.log)}`)
  assert.ok(c.log.reduce((s, n) => s + n, 0) < bytes.length / 4, `읽은 합 ${c.log.reduce((s, n) => s + n, 0)} / ${bytes.length}`)
})

test("손으로 지은 ONNX: initializer 이름은 입력에서 빼고, 입력 여럿 · 원소 꼴 · 모양 · seq 출력 · 연산자 묶음을 읽는다", async () => {
  const c = counted(tinyNamed())
  const got = await O.readOnnx(c.blob)
  assert.equal(got.kind, "onnx")
  assert.deepEqual([got.irVersion, got.producer, got.producerVersion], [7, "skl2onnx", "1.16.0"])
  assert.deepEqual(got.opsets, ["ai.onnx 15", "ai.onnx.ml 3"])
  assert.deepEqual(got.inputs.map((v) => [v.name, v.elem, v.shape]), [["a", "float", ["N", 1]], ["b", "double", ["N", 1]]])
  assert.deepEqual(got.outputs.map((v) => [v.name, v.type, v.elem]), [["label", "tensor", "int64"], ["probabilities", "sequence", null]])
  assert.deepEqual(O.onnxInputs(got), { kind: "named", names: ["a", "b"] })
  assert.equal(O.usedOutput(got).name, "label", "라벨 · 확률 둘이면 tensor 인 첫 출력(라벨)")
  assert.ok(Math.max(...c.log) <= 64 * 1024, "node · raw_data 를 통째로 읽지 않는다")
  assert.equal(O.valueText(got.inputs[1]), "b · double · [N, 1]")
  assert.equal(O.valueText(got.outputs[1]), "probabilities · sequence · 모양 모름")
})

test("모양: 숫자 · 이름(dim_param) · 음수(-1, 10바이트 varint)는 모름 · 모양 없음 — 입력 꼴 가르기", async () => {
  const minus = await O.readOnnx(new Blob([tinyStacked({ shape: ["batch", -1] })]))
  assert.deepEqual(minus.inputs[0].shape, ["batch", null])
  assert.deepEqual(O.onnxInputs(minus), { kind: "stacked", name: "x", count: null })
  assert.equal(O.shapeText(minus.inputs[0].shape), "[batch, ?]")
  const named = await O.readOnnx(new Blob([tinyStacked({ shape: ["N", "features"] })]))
  assert.deepEqual(O.onnxInputs(named), { kind: "stacked", name: "x", count: null })
  const image = await O.readOnnx(new Blob([tinyStacked({ shape: ["N", 3, 224, 224] })]))
  const kind = O.onnxInputs(image)
  assert.equal(kind.kind, "other")
  assert.match(kind.why, /이미지 · 소리 같은 입력은 아직 안 돼요/)
  const text = await O.readOnnx(new Blob([tinyStacked({ elem: 8 })]))
  assert.match(O.onnxInputs(text).why, /float · double · int64 만 돼요/)
})

test("읽지 못하는 파일은 예외 없이 「읽지 못함」 과 까닭: 잘림 · 아무 바이트 · 글 · 빈 파일 · 출력 없음", async () => {
  const whole = tinyNamed()
  for (const cut of [whole.length - 1, Math.floor(whole.length / 2), 40]) {
    assert.deepEqual(await O.readOnnx(new Blob([whole.subarray(0, cut)])), { kind: "unreadable", reason: O.ONNX_TRUNCATED }, `앞 ${cut}바이트`)
  }
  let seed = 7
  const noise = new Uint8Array(4096).map(() => (seed = (seed * 1103515245 + 12345) % 2 ** 31) & 0xff)
  for (const [label, bytes] of [["아무 바이트", noise], ["글", new TextEncoder().encode("x")], ["글 여러 줄", new TextEncoder().encode("hello,world\n1,2\n")], ["빈 파일", new Uint8Array(0)]]) {
    const got = await O.readOnnx(new Blob([bytes]))
    assert.equal(got.kind, "unreadable", label)
    assert.equal(got.reason, O.ONNX_NOT_ONNX, label)
  }
  const noOutput = new Uint8Array([...vf(1, 7), ...lf(7, lf(11, valueInfo("x", tensor(FLOAT, ["N", 2]))))])
  assert.deepEqual(await O.readOnnx(new Blob([noOutput])), { kind: "unreadable", reason: O.ONNX_NO_OUTPUT })
  // 화면이 읽는 길(readModelFacts)도 같은 답이다
  assert.deepEqual(await readModelFacts(new File(["x"], "m.onnx")), { kind: "unreadable", reason: O.ONNX_NOT_ONNX })
})

test("내보낸 도구 버전 글: 버전 꼴이면 그대로, 빌드 정보 여러 줄이면 그 안의 첫 숫자.숫자만, 없으면 빈 글", () => {
  assert.equal(O.versionOf("1.16.0"), "1.16.0")
  assert.equal(O.versionOf("v2.3.1rc1"), "v2.3.1rc1")
  assert.equal(O.versionOf("Git info:\n  Commit: abc123def\n  Branch: tags/v1.2.10\n  Author: someone <someone@example.com>\n"), "1.2.10")
  assert.equal(O.versionOf("unknown build"), "")
  assert.equal(O.versionOf(""), "")
})

// ── 도구 표 · 길 ──────────────────────────────────────────

test("도구 표: .onnx 는 아는 도구(만든 실행 코드 · onnx 갈래) — 막지 않고, AAS 프레임워크가 학습 도구여도 알림 없이 받는다", () => {
  assert.equal(T.TOOLS.filter((t) => t.extension === ".onnx").length, 1)
  assert.deepEqual(T.toolOf("m.onnx"), { extension: ".onnx", algorithm: "onnx", label: "ONNX", framework: "onnx" })
  assert.equal(T.MODEL_ACCEPT.split(",").filter((e) => e === ".onnx").length, 1, "고르기 창에 한 번만")
  assert.equal(T.noRuntimeReason("m.onnx"), null)
  assert.equal(T.frameworkLabelOf("model/m.onnx"), "ONNX")
  for (const aas of ["", "CatBoost 1.2", "ONNX", "R randomForest", "PyTorch → ONNX"]) {
    const plan = T.modelPlan("m.onnx", aas, false)
    assert.deepEqual([plan.kind, plan.tool?.algorithm, plan.note], ["generated", "onnx", null], aas)
  }
  assert.deepEqual(T.modelPlan("m.onnx", "CatBoost", true), { kind: "own-code", note: null }, "실행 코드를 주면 그 코드로")
  assert.equal(T.modelPlan("m.pt", "", false).kind, "blocked", "PyTorch 는 그대로 막힌다")
})

test("ONNX 칸: AAS 입력(Dimension 번호 순서)을 기준 입력의 열에서 모두 찾으면 그 칸만 그 순서, 하나라도 못 찾으면 파일 순서", () => {
  assert.deepEqual(orderedColumns(["c3", "c1", "c2"], ["c1", "c2", "c3"]), ["c1", "c2", "c3"])
  // 실제 데이터셋처럼 모델 입력이 아닌 열이 섞여 있으면 AAS 입력 칸만 쓴다(안 그러면 [N, k] 에 칸이 넘친다)
  assert.deepEqual(orderedColumns(["c1", "x1", "c2", "c3", "x2"], ["c1", "c2", "c3"]), ["c1", "c2", "c3"])
  assert.deepEqual(orderedColumns(["C3", "c_1", "c2"], [" c1", "c2", "c-3"]), ["c_1", "c2", "C3"], "입력 맞대기와 같은 열쇠(공백 · _ · - · 대소문자 무시), 돌려주는 것은 파일의 열 이름")
  assert.deepEqual(orderedColumns(["c3", "c1"], ["c1", "c2", "c3"]), ["c3", "c1"], "AAS 입력 하나라도 못 찾으면 그대로")
  assert.deepEqual(orderedColumns(["a b", "a_b", "c"], ["ab", "c"]), ["a b", "a_b", "c"], "열쇠가 둘에 맞으면 고르지 않는다")
  assert.deepEqual(orderedColumns(["c2", "c1"], undefined), ["c2", "c1"])
  assert.equal(aasOrderedColumns(["c2", "c1"], []), null)
})

// ── AAS 와 대조 ──────────────────────────────────────────

const aasIn = (names, ordered = true) => ({ items: names.map((name, i) => ({ name, meaning: "", unit: "", range: "", index: ordered ? i + 1 : null })), ordered })
const aasFacts = ({ tool = "", inputs = [], ordered = true, outputs = [], language } = {}) => ({
  prefill: { problem: { value: "" }, outputTarget: { value: "yy" }, outputNames: { value: outputs } },
  inputs: aasIn(inputs, ordered),
  tool,
  ...(language ? { language } : {}),
})
async function matchOf(bytes, opts = {}, name = "m.onnx", datasetColumns = null) {
  const got = await readModelFacts(new File([bytes], name))
  const facts = aasFacts(opts)
  const modelInputs = modelInputsOf(got, null)
  return { got, table: M.buildMatch({ fileName: name, got, facts, chosenProblem: "", truth: truthOfFacts(facts, modelInputs, datasetColumns), modelInputs, datasetColumns }) }
}
const rowOf = (t, item) => t.rows.find((r) => r.item === item)
const R43 = { kind: "not-python", raw: "R 4.3" }

test("입력 하나 [N, k]: 프레임워크는 내보낸 도구와 AAS 를, 입력 개수는 k 를, 출력은 개수를 맞댄다 — 이름 · 순서는 맞대지 못함(경고 아님)", async () => {
  const { table } = await matchOf(tinyStacked({ k: 3 }), { tool: "CatBoost 1.2.5", inputs: ["p1", "p2", "p3"], outputs: ["yy"] })
  const fw = rowOf(table, "프레임워크")
  assert.deepEqual([fw.fileValue, fw.result, fw.shape], ["ONNX (CatBoost 9.9 에서 내보냄 · 파일 안을 읽음)", "same", false])
  assert.match(fw.why, /ONNX 로 내보낸 파일이에요 — AI 엔진은 ONNX 런타임으로 띄워요/)
  assert.equal(rowOf(table, "문제 유형").result, "unable")
  assert.match(rowOf(table, "문제 유형").why, /ONNX 파일은 문제 유형/)
  assert.deepEqual([rowOf(table, "입력 개수").fileValue, rowOf(table, "입력 개수").result], ["3개 (입력 x [N, 3])", "same"])
  assert.equal(rowOf(table, "입력 이름").result, "unable")
  assert.match(rowOf(table, "입력 이름").why, /2차원 텐서 하나/)
  assert.equal(rowOf(table, "입력 순서").result, "unable")
  assert.match(rowOf(table, "입력 순서").why, /AAS 입력 순서\(Dimension 번호\)대로 그 칸만 넣어요/)
  const out = rowOf(table, "출력")
  assert.deepEqual([out.result, out.aasValue], ["same", "1개 (yy)"])
  assert.match(out.why, /파일 안의 출력 이름은 달라도 돼요/)
  assert.deepEqual(table.verdict.issues, [], "ONNX 의 입력 · 출력 이름이 AAS 와 다른 것은 확인할 것이 아니다")
  assert.equal(table.verdict.state, "ok")
  assert.match(table.verdict.note, /항목을 맞대 봤고 어긋난 것이 없어요/)
})

test("입력 하나 [N, k] 의 어긋남: k ≠ AAS 입력 수 · 내보낸 도구 ≠ AAS · AAS 출력 여럿 · 번호 없는 AAS 입력", async () => {
  const { table } = await matchOf(tinyStacked({ k: 4, producer: "pytorch" }), { tool: "CatBoost", inputs: ["p1", "p2", "p3"], outputs: ["y1", "y2"], ordered: false })
  assert.equal(rowOf(table, "입력 개수").result, "diff")
  assert.equal(rowOf(table, "프레임워크").result, "diff")
  assert.match(rowOf(table, "프레임워크").why, /pytorch 에서 내보낸 것으로 적혀 있어요/)
  assert.equal(rowOf(table, "출력").result, "diff")
  assert.match(rowOf(table, "출력").why, /AAS 출력은 2개인데 실행 코드는 첫 출력 하나만 내요/)
  assert.equal(rowOf(table, "입력 순서").result, "diff", "칸 이름도 번호도 없으면 값이 조용히 틀릴 수 있다 — 확인할 것")
  assert.match(rowOf(table, "입력 순서").why, /AAS 입력에 번호\(Dimension 번호\)가 없어 데이터셋 열 순서대로 넣어요/)
  assert.equal(table.verdict.state, "warn")
  assert.equal(table.verdict.issues.length, 4)
  // 번호는 있는데 데이터셋 열에서 AAS 입력을 못 찾으면 그것도 확인할 것 · 다 찾으면 맞대지 못함(알림)
  const missing = await matchOf(tinyStacked({ k: 3 }), { inputs: ["p1", "p2", "p3"] }, "m.onnx", ["p1", "p2", "other"])
  assert.equal(rowOf(missing.table, "입력 순서").result, "diff")
  assert.match(rowOf(missing.table, "입력 순서").why, /데이터셋 열에서 AAS 입력을 다 찾지 못해/)
  const found = await matchOf(tinyStacked({ k: 3 }), { inputs: ["p1", "p2", "p3"] }, "m.onnx", ["p3", "extra", "p1", "p2"])
  assert.equal(rowOf(found.table, "입력 순서").result, "unable")
  // 내보낸 도구를 모르면 맞대지 못함(경고 아님) · AAS 가 ONNX 면 같음
  assert.equal(rowOf((await matchOf(tinyStacked({ producer: "" }), { tool: "CatBoost" })).table, "프레임워크").result, "unable")
  assert.equal(rowOf((await matchOf(tinyStacked({ producer: "skl2onnx" }), { tool: "scikit-learn (joblib)" })).table, "프레임워크").result, "same")
  assert.equal(rowOf((await matchOf(tinyStacked({ producer: "" }), { tool: "ONNX 1.15" })).table, "프레임워크").result, "same")
})

test("입력 여럿([N, 1] 마다 이름): 이름이 칸 이름이라 AAS 와 이름 · 순서를 맞댄다 · 숫자 표가 아닌 입력은 확인할 것", async () => {
  const same = await matchOf(tinyNamed(), { inputs: ["a", "b"] })
  assert.deepEqual(modelInputsOf(same.got, null), { names: ["a", "b"], order: true, level: "모델", source: "ONNX 입력 이름" })
  assert.deepEqual(["입력 개수", "입력 이름", "입력 순서"].map((i) => rowOf(same.table, i).result), ["same", "same", "same"])
  const other = await matchOf(tinyNamed(), { inputs: ["a", "z"] })
  assert.equal(rowOf(other.table, "입력 이름").result, "diff")
  const image = await matchOf(tinyStacked({ shape: ["N", 3, 32, 32] }), { inputs: ["p1"] })
  assert.ok(image.table.verdict.issues.some((l) => l.startsWith("ONNX 입력: ") && /이미지 · 소리/.test(l)))
})

test("실제 ONNX × AAS(입력 5 · 출력 1 · CatBoost): 어긋남 없음", { skip: REAL_MISSING }, async () => {
  const { table } = await matchOf(readFileSync(REAL), { tool: "CatBoost", inputs: ["p1", "p2", "p3", "p4", "p5"], outputs: ["yy"], language: R43 })
  assert.deepEqual(table.verdict.issues, [])
  assert.equal(table.verdict.state, "ok")
  assert.deepEqual(["프레임워크", "입력 개수", "출력"].map((i) => rowOf(table, i).result), ["same", "same", "same"])
  assert.equal(rowOf(table, G.LANGUAGE_ITEM).result, "pass")
})

// ── 언어 관문 ─────────────────────────────────────────────

test("파이썬이 아닌 AAS 에 .onnx 를 고르면 「추론 안 됨」 이 아니라 「언어와 상관없이 ONNX 런타임으로 돌려요」 (엔진 NOTICE_ONNX_NOT_PYTHON)", async () => {
  assert.equal(G.languageIssue(R43, "m.onnx"), null)
  assert.equal(G.languageNotice(R43, "M.ONNX"), null)
  assert.ok(G.languageIssue(R43, "m.cbm"), "ONNX 가 아니면 그대로 알린다")
  assert.ok(G.languageIssue(R43, null), "파일을 아직 안 골랐으면 그대로 알린다")
  assert.equal(G.languageOnnxNote(R43, "m.onnx"), "AAS 의 프로그래밍 언어는 「R 4.3」 이지만 ONNX 파일이라 언어와 상관없이 AI 엔진이 ONNX 런타임(ONNX Runtime)으로 돌려요.")
  assert.match(G.languageOnnxNote({ kind: "unknown", raw: null }, "m.onnx"), /알 수 없지만 ONNX 파일이라/)
  assert.equal(G.languageOnnxNote({ kind: "python", raw: "Python 3.12" }, "m.onnx"), null)
  assert.equal(G.languageOnnxNote(R43, "m.cbm"), null)
  for (const line of [G.ONNX_PATH, G.languageOnnxNote(R43, "m.onnx")]) assert.doesNotMatch(line, /판|견본|적재|반영|걷기|준비/)

  const row = M.languageRow(R43, "m.onnx")
  assert.deepEqual([row.result, row.aasOnly, row.why], ["pass", true, G.languageOnnxNote(R43, "m.onnx")])
  assert.deepEqual(warningRows(null, R43, "m.onnx"), [])
  assert.equal(warningRows(null, R43, "m.cbm").length, 1)

  const onnx = renderToStaticMarkup(React.createElement(LanguageNotice, { language: R43, fileName: "m.onnx" }))
  assert.match(onnx, /data-language-notice="onnx"/)
  assert.match(onnx, /ONNX 파일이라 추론할 수 있어요/)
  assert.doesNotMatch(onnx, /추론은 안 돼요/)
  assert.match(renderToStaticMarkup(React.createElement(LanguageNotice, { language: R43, fileName: "m.cbm" })), /이 모델은 등록은 되지만 추론은 안 돼요/)

  // 묶음(zip) 안 model/ 파일이 ONNX 여도 같다 — 엔진은 안의 모델 파일로 본다
  const { storeZip } = await load("lib/register/bundle/store-zip.ts")
  const { reviewModelFile } = await load("lib/register/model-review.ts")
  const zip = new File([await storeZip([{ name: "entry.py", data: new Blob(["x"]) }, { name: "model/m.onnx", data: new Blob([tinyStacked()]) }])], "pack.zip")
  const review = await reviewModelFile(zip, () => {})
  assert.equal(G.servedFileName("pack.zip", review.facts), "model/m.onnx")
  assert.equal(G.servedFileName("pack.zip", null), "pack.zip", "읽기 전에는 zip 이름")
  assert.equal(G.languageIssue(R43, G.servedFileName("pack.zip", review.facts)), null)
  const facts = aasFacts({ language: R43 })
  const table = M.buildMatch({ fileName: "pack.zip", got: review.facts, facts, chosenProblem: "", truth: truthOfFacts(facts, null, null), modelInputs: null, datasetColumns: null })
  assert.equal(rowOf(table, G.LANGUAGE_ITEM).result, "pass")
})

// ── 화면에 보이는 것 ─────────────────────────────────────────

test("「파일에서 알아낸 것」: ONNX 는 프레임워크 · 내보낸 도구 · 연산자 버전 · 입력 · 넣는 법 · 출력 · 쓰는 출력 (XGBoost 로 보이지 않는다)", async () => {
  const got = await O.readOnnx(new Blob([tinyNamed()]))
  const rows = Object.fromEntries(factRows(got).map((r) => [r.label, r.value]))
  assert.equal(rows["프레임워크"], "ONNX")
  assert.equal(rows["내보낸 도구 (Producer)"], "skl2onnx 1.16.0")
  assert.equal(rows["연산자 버전 (Opset)"], "ai.onnx 15 · ai.onnx.ml 3")
  assert.equal(rows["입력 (Inputs) 2개"], "a · float · [N, 1] / b · double · [N, 1]")
  assert.equal(rows["입력 넣는 법"], "칸마다 입력 이름으로 넣어요")
  assert.equal(rows["출력 (Outputs) 2개"], "label · int64 · [N] / probabilities · sequence · 모양 모름")
  assert.equal(rows["쓰는 출력"], "label (첫 tensor 출력)")
  assert.equal(toolLabelOf(got, "m.onnx"), "ONNX")
  const stacked = Object.fromEntries(factRows(await O.readOnnx(new Blob([tinyStacked({ k: 5 })]))).map((r) => [r.label, r.value]))
  assert.equal(stacked["입력 넣는 법"], "칸 5개를 한 줄로 쌓아 넣어요")
  assert.equal(stacked["쓰는 출력"], undefined, "출력이 하나면 줄을 만들지 않는다")
})

// ── 묶음 ─────────────────────────────────────────────────

test(".onnx 묶음: entry.py(실행 코드 본) · meta.json(algorithm onnx · AAS 순서의 칸) · 주석뿐인 requirements.txt · model/model.onnx · reference/input.json", async () => {
  const model = new File([tinyStacked({ k: 3 })], "pcb.onnx")
  // 모델 입력이 아닌 글 열(when)이 섞인 데이터셋 — ONNX 는 AAS 입력 칸만 쓰므로 글 칸으로 막히지 않는다
  const head = await readDatasetHead(new File(["c3,when,c1,c2,yy\n3,a,1,2,9\n6,b,4,5,9\n"], "d.csv"), "yy")
  const entry = readFileSync(join(root, "assets/bundle/entry.py"), "utf8")
  const judged = judgeMaterials({ modelFileName: model.name, entry: null, requirements: null, input: tableRead(autoTable(head, null, {})), answer: null, answerPicked: false, target: "yy", problem: "regression", classValues: [], aasTool: "CatBoost", inputOrder: ["c1", "c2", "c3"] })
  assert.equal(judged.gap, null)
  assert.equal(judged.modelGap, null)
  assert.equal(judged.plan.kind, "generated")
  const zip = await assembleBundle(model, judged.materials, entry)
  assert.equal(zip.name, "pcb.zip")
  const items = await readZip(zip)
  assert.deepEqual(items.map((i) => i.name).sort(), ["entry.py", "meta.json", "model/model.onnx", "reference/input.json", "requirements.txt"])
  const read = async (name) => itemText(zip, items.find((i) => i.name === name), 1_000_000)
  const meta = JSON.parse(await read("meta.json"))
  assert.deepEqual([meta.algorithm, meta.model_file, meta.columns, meta.target, meta.problem_type, meta.original_file], ["onnx", "model.onnx", ["c1", "c2", "c3"], "yy", "regression", "pcb.onnx"])
  const requirements = await read("requirements.txt")
  assert.equal(requirements, REQUIREMENTS)
  assert.equal(requirements.split("\n").filter((l) => l.trim() && !l.trim().startsWith("#")).length, 0, "설치할 것 없음 — 엔진은 짓지 않고(none_needed) onnxruntime 기준 이미지를 쓴다")
  assert.equal(await read("entry.py"), entry)
  // 실행 코드 본이 onnx 갈래를 안다(실제 실행은 엔진 이미지에서 확인 — 카드 보고에 숫자)
  for (const piece of ["def open_onnx(", 'if algorithm == "onnx":', '"tensor(float)": "float32"', '"tensor(double)": "float64"', '"tensor(int64)": "int64"', "session.run([outputs[0]], feed)"]) assert.ok(entry.includes(piece), piece)
  assert.equal(judged.columnsLine, "이 열 3개가 추론 · 학습의 입력 칸이 됩니다: c1, c2, c3")
  // AAS 순서가 없으면 파일의 열 그대로 — 글 칸이 있으면 지금까지처럼 막는다
  const plain = judgeMaterials({ modelFileName: model.name, entry: null, requirements: null, input: tableRead(autoTable(head, null, {})), answer: null, answerPicked: false, target: "yy", problem: "regression", classValues: [], aasTool: "" })
  assert.equal(plain.materials, null)
  assert.match(plain.inputGap, /글 칸 1개\(when\)/)
  // 다른 도구는 AAS 순서를 넘겨도 지금까지와 같다(파일의 열 전부 · 글 칸은 막음)
  const cbm = judgeMaterials({ modelFileName: "m.cbm", entry: null, requirements: null, input: tableRead(autoTable(head, null, {})), answer: null, answerPicked: false, target: "yy", problem: "regression", classValues: [], aasTool: "CatBoost", inputOrder: ["c1", "c2", "c3"] })
  assert.match(cbm.inputGap, /글 칸 1개\(when\)/)
  assert.equal(cbm.columnsLine, "이 열 4개가 추론 · 학습의 입력 칸이 됩니다: c3, when, c1, c2")
})

test("동료 등록 화면(v1-bundle): 단독 ONNX 는 AAS 입력 순서를 알고 그 열이 데이터셋에 모두 있을 때만 묶는다", async () => {
  const { bundleFromDataset } = await load("lib/register/v1-bundle.ts")
  const { ONNX_NO_ORDER } = await load("lib/register/register-plan.ts")
  const ask = { model: new File(["x"], "M.ONNX"), dataset: new File(["b,a,y\n1,2,3\n"], "d.csv"), target: "y", problem: "regression", classValues: [], aasTool: "" }
  const noOrder = await bundleFromDataset(ask)
  assert.equal(noOrder.ok, false)
  assert.equal(noOrder.error.message, ONNX_NO_ORDER)
  const missing = await bundleFromDataset({ ...ask, inputOrder: ["a", "c"] })
  assert.equal(missing.ok, false)
  assert.match(missing.error.message, /찾지 못한 열: c/)
})
