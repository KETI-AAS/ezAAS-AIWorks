// 등록 2단계 자동 확인(카드 0360): 미리보기와 보내는 재료가 같은가 · ONNX 열 순서 · 빠진 입력 열은 막지 않는가.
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

const { judgeDataset, registerPlan, inputPick, modelFileProblem, datasetView, ONNX_NO_ORDER } = await load("lib/register/register-plan.ts")
const { validateModel } = await load("lib/works/register-fields.ts")
const { readDatasetHead } = await load("lib/register/bundle/auto-input.ts")

const csv = (text) => new File([text], "d.csv")
const ask = (o = {}) => ({ modelFileName: "m.onnx", target: "y", problem: "regression", classValues: [], aasTool: "", ...o })

test("ONNX: 데이터셋 열 순서가 달라도 AAS 순서로 놓고 값도 함께 옮긴다. AAS 에 없는 열은 넣지 않는다", async () => {
  const head = await readDatasetHead(csv("c,b,a,y\n3,2,1,9\n"), "y")
  const r = judgeDataset(head, ask({ inputOrder: ["a", "b"] }))
  assert.equal(r.gap, null)
  assert.deepEqual(r.materials.columns, ["a", "b"])
  assert.match(r.materials.inputJson.replace(/\s/g, ""), /"a":1.*"b":2/)
  assert.doesNotMatch(r.materials.inputJson, /"c"/)
})

test("ONNX: 순서를 모르거나 입력 열이 빠지면 파일 순서로 넘어가지 않고 막는다", async () => {
  const head = await readDatasetHead(csv("b,a,y\n2,1,9\n"), "y")
  assert.equal(judgeDataset(head, ask()).gap, ONNX_NO_ORDER)
  const gone = judgeDataset(head, ask({ inputOrder: ["a", "z"] }))
  assert.equal(gone.materials, null)
  assert.match(gone.gap, /찾지 못한 열: z/)
})

test("ONNX 가 아니어도 AAS 입력이 모두 있으면 그 열만 AAS 순서로 쓴다(원래 등록 화면과 같은 규칙)", async () => {
  const head = await readDatasetHead(csv("c,b,a,y\n3,2,1,9\n"), "y")
  const r = judgeDataset(head, ask({ modelFileName: "m.pkl", aasTool: "scikit-learn", inputColumns: ["b", "a"], inputOrder: ["a", "b"] }))
  assert.deepEqual(r.materials.columns, ["a", "b"])
})

test("ONNX 가 아니면 빠진 AAS 입력 열은 막지 않는다", async () => {
  const head = await readDatasetHead(csv("a,b,y\n1,2,9\n"), "y")
  const picks = inputPick(head, ["a", "b", "z"])
  const plan = registerPlan({ modelFile: new File(["x"], "m.cbm"), datasetFile: csv(""), head, fileProblem: null, ask: ask({ modelFileName: "m.cbm", inputColumns: picks.columns, inputOrder: ["a", "b", "z"] }) })
  assert.equal(plan.gap, null)
  assert.deepEqual(plan.check.materials.columns, ["a", "b"])
})

test("글 열이 섞인 데이터셋: 미리보기의 재료와 보내는 재료가 같다", async () => {
  const head = await readDatasetHead(csv("lot,a,b,y\nL-1,1,2,9\n"), "y")
  const a = ask({ modelFileName: "m.cbm", inputColumns: inputPick(head, []).columns })
  const plan = registerPlan({ modelFile: new File(["x"], "m.cbm"), datasetFile: csv(""), head, fileProblem: null, ask: a })
  assert.deepEqual(plan.check.materials, judgeDataset(head, a).materials)
  assert.deepEqual(plan.check.materials.columns, ["a", "b"])
  assert.equal(plan.check.states.input.kind, "ok")
})

test("모델 파일 하나로 못 돌리는 꼴은 고른 순간 까닭이 있고, 묶음(zip)과 되는 꼴은 없다", () => {
  assert.ok(modelFileProblem("m.pt", ""))
  assert.equal(modelFileProblem("m.zip", ""), null)
  assert.equal(modelFileProblem("m.cbm", ""), null)
})

test("받지 않는 형식(aasx)은 실행 코드가 없다는 말 대신 형식이 다르다고 말한다. 「등록」 때 검사와 같은 글이다", () => {
  for (const name of ["m.aasx", "m.csv", "m"]) {
    const form = { title: "t", summary: "s", keywords: ["k"], task: "x" }
    assert.match(modelFileProblem(name, ""), /^지원하지 않는 형식이에요/, name)
    assert.equal(modelFileProblem(name, ""), validateModel(form, new File(["x"], name)).file, name)
  }
  assert.match(modelFileProblem("m.pt", ""), /entry\.py/, "받는 형식인데 실행 코드가 필요한 것은 그대로")
})

test("데이터셋을 읽는 중이거나 없으면 모델 파일 하나는 다음으로 가지 못한다. 묶음(zip)은 데이터셋을 기다리지 않는다", () => {
  const one = new File(["x"], "m.cbm")
  assert.match(registerPlan({ modelFile: one, datasetFile: null, head: null, fileProblem: null, ask: null }).gap, /데이터셋 파일/)
  assert.match(registerPlan({ modelFile: one, datasetFile: csv("a"), head: null, fileProblem: null, ask: null }).gap, /읽고 있어요/)
  assert.equal(registerPlan({ modelFile: new File(["x"], "m.zip"), datasetFile: null, head: null, fileProblem: null, ask: null }).gap, null)
})

test("읽은 결과: 빠진 입력 열은 사실만 말하고 할 일을 시키지 않는다. 맞히는 열이 없으면 어긋남으로 남는다", async () => {
  const inputs = { ordered: true, items: ["a", "z"].map((name, i) => ({ name, order: i, type: "", unit: "", range: "", description: "" })) }
  const facts = { inputs, prefill: { outputTarget: { value: "y" }, outputNames: { value: [] } } }
  const viewOf = async (text) => {
    const file = csv(text)
    const reads = { of: { dataset: file, input: null, answer: null }, head: await readDatasetHead(file, "y"), labels: null, input: null, answer: null }
    return datasetView(file, reads, facts, { columns: ["a"], fromAas: true }, null)
  }
  const gone = (await viewOf("a,y\n1,2\n")).verdict
  assert.deepEqual([gone.tone, gone.title, gone.todo], ["info", "AAS 입력 열 1개는 데이터셋에 없어요", null])
  assert.equal((await viewOf("a,b\n1,2\n")).verdict.tone, "fail")
})

test("AASX 의 데이터셋: 파일이면 원래 이름의 File, 여럿이면 이름들, 못 받으면 failed 이고 지어내지 않는다", async () => {
  const { loadHubDataset } = await load("lib/register/hub-dataset.ts")
  const answer = (body, init) => async () => new Response(body, init)
  const got = await loadHubDataset(5, undefined, answer("a,y\n1,2\n", { headers: { "content-disposition": "attachment; filename=\"download.csv\"; filename*=UTF-8''%EB%8D%B0%EC%9D%B4%ED%84%B0.csv" } }))
  assert.deepEqual([got.kind, got.file.name, await got.file.text()], ["file", "데이터.csv", "a,y\n1,2\n"])
  assert.deepEqual(await loadHubDataset(5, undefined, answer(JSON.stringify({ state: "choose", names: ["a.csv", "b.csv"] }))), { kind: "choose", names: ["a.csv", "b.csv"] })
  for (const state of ["no_table", "not_utf8", "not_extracted"]) assert.equal((await loadHubDataset(5, undefined, answer(JSON.stringify({ state, names: [] })))).kind, state)
  assert.equal((await loadHubDataset(5, undefined, answer(JSON.stringify({ state: "not_connected", names: [] })))).kind, "none")
  assert.equal((await loadHubDataset(5, undefined, answer("{}", { status: 502 }))).kind, "failed")
})

test("데이터 카테고리: 사람 → 파일 확장자 → AAS 차례이고, 이 화면의 고르기 값으로 준다", async () => {
  const { categoryPick } = await load("lib/register/register-plan.ts")
  const { DATA_CATEGORIES } = await load("lib/works/register-fields.ts")
  assert.equal(categoryPick("", null, "표형 데이터"), "표")
  assert.equal(categoryPick("", { name: "d.csv" }, "이미지 데이터"), "표")
  assert.equal(categoryPick("오디오 데이터", { name: "d.csv" }, "표형 데이터"), "오디오 데이터")
  assert.equal(categoryPick("", null, "모르는 말"), "")
  for (const name of ["d.csv", "d.xlsx", "d.png", "d.wav", "d.mp4"]) assert.ok(DATA_CATEGORIES.includes(categoryPick("", { name }, "")), name)
})

test("못 읽은 데이터셋: 까닭마다 글이 다르고, 「다음」 을 막을 때만 빨갛다. 없앤 칸(기준 입력 파일)을 올리라고 하지 않는다", async () => {
  const { labelsFromDataset } = await load("lib/register/pcb-defaults.ts")
  const facts = { inputs: { ordered: true, items: [] }, prefill: { outputTarget: { value: "y" }, outputNames: { value: [] } } }
  const zip = new File(["x"], "m.zip")
  const one = new File(["x"], "m.cbm")
  const look = async (file, modelFile) => {
    const head = await readDatasetHead(file, "y")
    const labels = await labelsFromDataset(file, "y")
    const view = datasetView(file, { of: { dataset: file, input: null, answer: null }, head, labels, input: null, answer: null }, facts, { columns: [], fromAas: false }, modelFile)
    const gap = registerPlan({ modelFile, datasetFile: file, head, fileProblem: null, ask: ask({ modelFileName: modelFile.name }) }).gap
    return { view, blocked: !labels.ok || gap !== null, texts: [view.reason, labels.reason ?? "", gap ?? ""].join(" ") }
  }
  const cases = [
    [new File(["PK"], "d.xlsx"), /CSV 가 아니라/, true],
    [new File([new Uint8Array([0xbf, 0xc2, 0x2c, 0x79, 0x0a, 0x31, 0x2c, 0x32, 0x0a])], "d.csv"), /UTF-8 로 저장되지 않아/, true],
    [csv("a,y\n"), /값 줄이 모두 있어야/, true],
    [csv("a,a,y\n1,2,3\n"), /겹치는 열 이름/, false],
    [csv("a,y\n1,2,3\n"), /칸 수가/, false],
  ]
  for (const [file, why, blocksZip] of cases)
    for (const model of [zip, one]) {
      const r = await look(file, model)
      assert.equal(r.view.state, "unreadable")
      assert.match(r.view.reason, why)
      assert.equal(r.blocked, model === one || blocksZip, `${why} ${model.name}`)
      assert.equal(r.view.severe, r.blocked, `${why} ${model.name}: 글과 막힘이 어긋난다`)
      assert.equal(/이대로도 등록할 수 있어요/.test(r.view.reason), !r.blocked)
      assert.doesNotMatch(r.texts, /기준 입력 파일|필요 없어요/)
    }
})
