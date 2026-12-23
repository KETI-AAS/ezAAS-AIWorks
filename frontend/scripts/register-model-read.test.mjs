// 등록 2단계 모델 파일 읽기(lib/register/model-read)와 「파일에서 알아낸 것」 칸. 합성 입력만 쓴다.  node --test scripts/register-model-read.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")

// node 24 는 .ts 를 그대로 읽는다. 더하는 것은 「@/」 · 확장자 없는 경로, 그리고 이미 있는 typescript 로 .tsx 풀기다.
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
const { readModelFacts, XGBOOST_JSON_MAX } = await load("lib/register/model-read.ts")
const { storeZip } = await load("lib/register/bundle/store-zip.ts")
const { ModelMaterials, problemWarning, columnsWarning } = await load("components/works/register-input/model-materials.tsx")

const file = (content, name) => new File([content], name)
const lgbm = (lines) => ["tree", "version=v4", ...lines, "feature_infos=none", "", "Tree=0", "objective=binary", "num_class=9", ""].join("\n")
const json = (learner) => file(JSON.stringify({ version: [2, 1, 0], learner }), "m.json")
const xgb = (objective, extra = {}, param = {}) => json({ objective: { name: objective }, learner_model_param: { num_class: "0", num_feature: "3", ...param }, ...extra })

test("LightGBM 회귀: 문제 유형 · 입력 칸 이름을 머리에서 읽고, 클래스 수는 없다", async () => {
  const got = await readModelFacts(file(lgbm(["num_class=1", "max_feature_idx=2", "objective=regression", "feature_names=alpha beta gamma"]), "m.txt"))
  assert.deepEqual(got, { kind: "lightgbm", problem: "regression", classes: null, features: ["alpha", "beta", "gamma"], featureCount: 3 })
})

test("LightGBM 이진 · 다중 분류: 클래스 수가 나오고, 첫 Tree= 뒤의 줄은 읽지 않는다", async () => {
  const binary = await readModelFacts(file(lgbm(["num_class=1", "max_feature_idx=1", "objective=binary sigmoid:1", "feature_names=a b"]), "m.txt"))
  assert.deepEqual([binary.problem, binary.classes, binary.featureCount], ["classification", 2, 2])
  const multi = await readModelFacts(file(lgbm(["num_class=3", "max_feature_idx=1", "objective=multiclass num_class:3", "feature_names=Column_0 Column_1"]), "m.txt"))
  assert.deepEqual([multi.problem, multi.classes, multi.features, multi.featureCount], ["classification", 3, null, 2])
})

test("LightGBM 이 아닌 .txt 는 읽지 못했다고 이유를 말한다", async () => {
  const got = await readModelFacts(file("그냥 메모\nkey=value\n", "notes.txt"))
  assert.equal(got.kind, "unreadable")
  assert.match(got.reason, /LightGBM/)
})

test("XGBoost JSON: 회귀 · 이진 · 다중 분류, 입력 칸 이름은 있을 때만", async () => {
  assert.deepEqual(await readModelFacts(xgb("reg:squarederror")), { kind: "xgboost", problem: "regression", classes: null, features: null, featureCount: 3 })
  const binary = await readModelFacts(xgb("binary:logistic", { feature_names: ["p", "q", "r"] }))
  assert.deepEqual([binary.problem, binary.classes, binary.features], ["classification", 2, ["p", "q", "r"]])
  const multi = await readModelFacts(xgb("multi:softprob", { feature_names: [] }, { num_class: "4" }))
  assert.deepEqual([multi.problem, multi.classes, multi.features], ["classification", 4, null])
  const other = await readModelFacts(xgb("rank:ndcg"))
  assert.deepEqual([other.problem, other.classes], [null, null])
})

test("XGBoost: 깨진 JSON · 모델이 아닌 JSON 은 읽지 못함, .ubj 와 너무 큰 JSON 은 도구만", async () => {
  assert.equal((await readModelFacts(file("{not json", "m.json"))).kind, "unreadable")
  assert.equal((await readModelFacts(file(JSON.stringify({ a: 1 }), "m.json"))).kind, "unreadable")
  assert.deepEqual(await readModelFacts(file("x", "m.ubj")), { kind: "tool-only", tool: "XGBoost", ext: ".ubj" })
  const big = { name: "big.json", size: XGBOOST_JSON_MAX + 1, slice: () => assert.fail("큰 JSON 은 읽지 않는다"), text: () => assert.fail("큰 JSON 은 풀지 않는다") }
  assert.deepEqual(await readModelFacts(big), { kind: "tool-only", tool: "XGBoost", ext: ".json" })
})

test("zip: 중앙 목록만 보고 맨 위 부품이 있는지 · 모델 안 도구 · 없는 것을 말한다(묶는 도구가 붙인 항목은 센 것에서 뺀다)", async () => {
  const zip = await storeZip([
    { name: "entry.py", data: new Blob(["# x\n"]) },
    { name: "requirements.txt", data: new Blob(["numpy\n"]) },
    { name: "model/model.cbm", data: new Blob(["m"]) },
    { name: "reference/input.json", data: new Blob(["[]"]) },
    { name: "__MACOSX/reference/output.json", data: new Blob(["x"]) },
  ])
  const got = await readModelFacts(new File([zip], "bundle.zip"))
  assert.deepEqual(got.has, { entry: true, requirements: true, meta: false, model: true, refInput: true, refOutput: false })
  assert.deepEqual(got.missing, ["meta.json", "reference/output.*"])
  assert.equal(got.tool, "CatBoost")
  assert.equal((await readModelFacts(file("zip 이 아님", "x.zip"))).kind, "unreadable")
})

test("그 밖의 파일은 확장자가 말하는 도구만 말하고 안을 열지 않는다(pickle 포함)", async () => {
  assert.deepEqual(await readModelFacts(file("x", "m.pkl")), { kind: "tool-only", tool: "scikit-learn", ext: ".pkl" })
  assert.deepEqual(await readModelFacts(file("x", "m.cbm")), { kind: "tool-only", tool: "CatBoost", ext: ".cbm" })
  assert.deepEqual(await readModelFacts(file("x", "weights.safetensors")), { kind: "tool-only", tool: null, ext: ".safetensors" })
})

test("문제 유형 · 입력 칸 맞대기: 다를 때만 한 줄, AAS 값은 덮지 않는다", () => {
  assert.equal(problemWarning("classification", "regression", ""), "AAS 는 회귀, 파일은 분류로 읽혀요 — 확인해 주세요")
  assert.equal(problemWarning("classification", "", "regression"), "고른 값은 회귀, 파일은 분류로 읽혀요 — 확인해 주세요")
  assert.equal(problemWarning("regression", "regression", ""), null)
  assert.equal(problemWarning("regression", "", ""), null, "맞댈 값이 없으면 줄이 없다(채우기는 칸이 한다)")
  assert.equal(problemWarning(null, "regression", ""), null)
  assert.equal(columnsWarning(["a", "b"], 2, ["a", "b"]), null)
  assert.match(columnsWarning(["a", "b"], 2, ["a", "c"]), /데이터셋에 없는 것: b.*모델에 없는 것: c/)
  assert.match(columnsWarning(null, 5, ["a", "b"]), /입력 칸은 5개, 데이터셋 파일의 열은 2개/)
  assert.equal(columnsWarning(null, 2, ["a", "b"]), null)
  assert.equal(columnsWarning(["a"], 1, null), null)
})

test("모델 파일 칸: 파일을 고르면 읽는 동안 「읽는 중」 이 보이고, 「더 필요한 것」 목록은 없다(사람 12-23 — 남은 입력 항목 한 곳)", () => {
  const none = { kind: "empty" }
  const check = { states: { model: { kind: "ok" }, input: none, answer: none, dataset: none }, missing: [{ key: "model.title", message: "제목을 입력해 주세요." }, { key: "dataset.title", message: "데이터셋 이름을 입력해 주세요." }], passThrough: false }
  const facts = { prefill: { outputTarget: { value: "y" }, problem: { value: "" } } }
  const draft = { path: "files", modelFile: file("x", "m.txt"), inputFile: null, answerFile: null, datasetFile: null, problem: "" }
  const html = renderToStaticMarkup(React.createElement(ModelMaterials, { scope: 1, draft, facts, check, error: () => undefined, onChange: () => {} }))
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
  assert.match(text, /파일을 읽는 중이에요/)
  assert.doesNotMatch(text, /더 필요한 것/)
  assert.doesNotMatch(text, /제목을 입력해 주세요/)
  assert.doesNotMatch(text, /데이터셋 이름을 입력/)
  const empty = renderToStaticMarkup(React.createElement(ModelMaterials, { scope: 1, draft: { ...draft, path: null, modelFile: null }, facts, check, error: () => undefined, onChange: () => {} }))
  assert.doesNotMatch(empty, /data-model-read/)
})
