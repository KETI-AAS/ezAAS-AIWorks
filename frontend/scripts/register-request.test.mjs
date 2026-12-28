// 등록 2단계 초안 → 등록 요청 재료. 머리글 이름은 계약 문서의 표와 맞대 본다.
// 의존 없음:  node --test scripts/register-request.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")

registerHooks({
  resolve(spec, context, next) {
    let base = null
    if (spec.startsWith("@/")) base = join(root, spec.slice(2))
    else if (spec.startsWith(".") && context.parentURL?.startsWith("file:") && !context.parentURL.includes("node_modules"))
      base = resolve(dirname(fileURLToPath(context.parentURL)), spec)
    if (base)
      for (const c of [`${base}.ts`, join(base, "index.ts")])
        if (existsSync(c) && statSync(c).isFile()) return { url: pathToFileURL(c).href, shortCircuit: true }
    return next(spec, context)
  },
})

const load = (path) => import(pathToFileURL(join(root, path)).href)
const { aasFactsOf, checkDraft, newDraft, readFiles, withModelFile } = await load("lib/register/draft.ts")
const { registerHeaders, registerMaterials, withDatasetSha } = await load("lib/register/request.ts")

const property = (idShort, value) => ({ modelType: "Property", idShort, value })
const group = (idShort, value) => ({ modelType: "SubmodelElementCollection", idShort, value })
const environment = {
  submodels: [
    {
      idShort: "AIModelNameplate",
      submodelElements: [
        group("Inputs", [property("KindOfInput", "tabular")]),
        group("Outputs", [group("Dimension1", [property("Result", "score")])]),
        property("ProgramLanguage", "Python 3.11"),
        property("Framework", "CatBoost"),
      ],
    },
    {
      idShort: "AIDataset",
      submodelElements: [
        group("Metadata", [property("TargetVariable", "y"), property("Filetype", "csv")]),
        group("Labeled", [group("Regression", [property("Kind", "continuous")])]),
      ],
    },
  ],
}
const facts = aasFactsOf(environment)
const picked = { item: { instance_key: 42 }, environment }

const text = { title: "시험 제목", task: "Regression", summary: "시험 개요", keywords: ["검사"] }
const ready = (change = {}) => ({
  ...newDraft(facts),
  path: "files",
  modelFile: new File([new Uint8Array([1, 2, 3])], "모델.cbm"),
  datasetFile: new File(["a,b,y\n1,2.5,3\n"], "학습.csv"),
  model: text,
  dataset: { ...text, title: "시험 데이터" },
  visibility: "비공개",
  ...change,
})
const readsOf = (d) => readFiles({ dataset: d.datasetFile, input: d.inputFile, answer: d.answerFile }, facts)
const materialsOf = async (d, env = environment) => registerMaterials({ picked: { ...picked, environment: env }, draft: d, facts: aasFactsOf(env), reads: await readsOf(d), entry: "# stub entry\n" })

test("만드는 머리글의 이름은 계약 5-2 표의 15개와 같다(올리기 지문은 뒤에 끼우고, Aasx 지문은 Hub 길이라 없다)", () => {
  const doc = readFileSync(join(root, "../contracts/screen-data/계약.md"), "utf8")
  const table = doc.split("### 5-2. 등록 머리글")[1].split("### 5-3.")[0]
  const contract = [...table.matchAll(/^\| `((?:X-|Content-)[^`]+)` \|/gm)].map((m) => m[1])
  assert.equal(contract.length, 15)

  const all = registerHeaders({
    fileName: "m.zip",
    hubInstanceKey: 42,
    modelName: "m",
    taskType: "Regression",
    pythonVersion: "3.11",
    inferenceFields: {},
    datasetTitle: "d",
    modelSummary: "s",
    modelKeywords: ["k"],
    visibility: "공개",
    datasetDetailType: "공정 데이터",
    baseModel: "b",
  })
  assert.equal(all["X-Aasx-Sha256"], undefined)
  const made = [...Object.keys(withDatasetSha(all, "0".repeat(64))), "X-Aasx-Sha256"]
  assert.deepEqual(made.sort(), [...contract].sort())
})

test("빈 선택 값은 머리글을 만들지 않는다 — 고르지 않은 공개 범위도 그렇다", () => {
  const bare = registerHeaders({
    fileName: "m.zip",
    hubInstanceKey: 42,
    modelName: "m",
    taskType: "Regression",
    pythonVersion: "",
    inferenceFields: {},
    datasetTitle: "  ",
    modelSummary: "",
    modelKeywords: [],
    visibility: "",
    datasetDetailType: "",
    baseModel: "",
  })
  assert.deepEqual(Object.keys(bare), ["Content-Type", "X-File-Name", "X-Hub-Instance-Key", "X-Model-Name", "X-Task-Type", "X-Inference-Fields"])
})

test("값 꼴: 글과 파일 이름은 퍼센트 인코딩, 공개 범위는 public · private, 추론 칸은 인코딩한 JSON", async () => {
  const got = await materialsOf(ready({ detailType: "공정 데이터", baseModel: "__none__" }))
  assert.ok(got.ok, JSON.stringify(got))
  const h = got.materials.headers
  assert.equal(h["Content-Type"], "application/zip")
  assert.equal(decodeURIComponent(h["X-File-Name"]), "모델.zip")
  assert.equal(h["X-Hub-Instance-Key"], "42")
  assert.equal(decodeURIComponent(h["X-Model-Name"]), "시험 제목")
  assert.equal(h["X-Task-Type"], "Regression")
  assert.equal(h["X-Python-Version"], "3.11")
  assert.equal(h["X-Visibility"], "private")
  assert.equal(h["X-Base-Model"], "__none__")
  assert.equal(decodeURIComponent(h["X-Dataset-Detail-Type"]), "공정 데이터")
  assert.deepEqual(JSON.parse(decodeURIComponent(h["X-Model-Keywords"])), ["검사"])
  assert.deepEqual(JSON.parse(decodeURIComponent(h["X-Inference-Fields"])), {
    modality: { value: "tabular", source: "aas" },
    output_target: { value: "y", source: "aas" },
    output_dimensions: { value: ["score"], source: "aas" },
    problem: { value: "regression", source: "aas" },
    class_values: { value: [], source: "screen" },
  })
  assert.ok(Object.values(h).every((v) => /^[\x20-\x7e]*$/.test(v)))
})

test("데이터셋 파일은 먼저 올릴 재료로, 개요 · 키워드 · 공개 범위는 카드 본문으로 나온다", async () => {
  const d = ready()
  const got = await materialsOf(d)
  assert.equal(got.materials.dataset.file, d.datasetFile)
  assert.equal(decodeURIComponent(got.materials.dataset.headers["X-File-Name"]), "학습.csv")
  assert.deepEqual(got.materials.datasetCard, { summary: "시험 개요", keywords: ["검사"], visibility: "private" })
  assert.equal(got.materials.headers["X-Dataset-Sha256"], undefined)
  assert.equal(withDatasetSha(got.materials.headers, "ab")["X-Dataset-Sha256"], "ab")
})

// 12-17 사람: 데이터셋 파일은 필수(AAS · 모델 · 데이터셋 한 짝). 앞의 「데이터셋 파일 없이도 재료가 나온다」 를 뒤집음.
test("묶음 zip 길: 고른 파일이 몸통 그대로고, 데이터셋 파일이 없으면 그 칸을 짚는다", async () => {
  const zip = new File([new Uint8Array([80, 75, 3, 4])], "ready.zip")
  const without = await materialsOf(ready({ path: "zip", modelFile: zip, datasetFile: null }))
  assert.equal(without.ok, false)
  assert.equal(without.missing.key, "dataset.file")
  const dataset = new File(["a,b,y\n1,2.5,3\n"], "학습.csv")
  const got = await materialsOf(ready({ path: "zip", modelFile: zip, datasetFile: dataset }))
  assert.ok(got.ok, JSON.stringify(got))
  assert.equal(got.materials.bundle, zip)
  assert.equal(got.materials.dataset.file, dataset)
})

test("파일 하나씩 길: 기준 입력은 데이터셋 첫 줄이거나 고른 파일이고, 둘 다 없으면 그 칸을 짚는다", async () => {
  const none = await materialsOf(ready({ datasetFile: null }))
  assert.equal(none.ok, false)
  assert.equal(none.missing.key, "dataset.file", "데이터셋이 먼저라 데이터셋 칸을 먼저 짚는다(기준 입력은 그 뒤)")

  const ownNoDataset = await materialsOf(ready({ datasetFile: null, inputFile: new File(["a,b\n1,2\n"], "input.csv") }))
  assert.equal(ownNoDataset.missing.key, "dataset.file", "기준 입력을 따로 줘도 데이터셋 파일은 필수")
  const own = await materialsOf(ready({ inputFile: new File(["a,b\n1,2\n"], "input.csv") }))
  assert.ok(own.ok, JSON.stringify(own))
  assert.ok(Buffer.from(await own.materials.bundle.arrayBuffer()).includes("entry.py"))
})

test("모자라면 화면 차례로 첫 칸을 짚는다", async () => {
  const first = async (change) => (await materialsOf(ready(change))).missing?.key
  assert.equal(await first({ path: null, modelFile: null }), "model.file")
  assert.equal(await first({ modelFile: null }), "model.file")
  assert.equal(await first({ modelFile: new File(["x"], "weights.safetensors") }), "model.file")
  assert.equal(await first({ answerFile: new File(["y\n1\n2\n3\n"], "answer.csv") }), "model.answer")
  assert.equal(await first({ model: { ...text, title: " " } }), "model.title")
  assert.equal(await first({ model: { ...text, summary: "가".repeat(501) } }), "model.summary")
  assert.equal(await first({ dataset: { ...text, keywords: [] } }), "dataset.keywords")
  assert.equal(await first({ visibility: "" }), "pair.visibility")

  const bare = { submodels: [] }
  assert.equal((await materialsOf(ready({ path: "zip", modelFile: new File(["x"], "a.zip") }), bare)).missing.key, "model.inference")
})

test("파일을 바꾸면 다시 읽기 전까지 「확인 중」 이고, 모델 파일을 바꾸면 길(zip · files)이 파일에서 정해진다", async () => {
  const d = ready()
  const reads = await readsOf(d)
  assert.equal(checkDraft(d, environment, facts, reads).states.input.kind, "ok")
  const changed = { ...d, datasetFile: new File(["a,b,y\n9,9,9\n"], "other.csv") }
  assert.equal(checkDraft(changed, environment, facts, reads).states.input.kind, "checking")

  const withInput = { ...d, inputFile: new File(["a,b\n1,2\n"], "input.csv") }
  const zipped = withModelFile(withInput, new File(["x"], "a.zip"))
  assert.equal(zipped.path, "zip")
  assert.equal(zipped.modelFile.name, "a.zip")
  assert.equal(zipped.inputFile, null, "길이 바뀌면 길에 딸린 기준 입력 · 기준 답은 비운다")
  assert.equal(zipped.datasetFile, d.datasetFile)
  const same = withModelFile(withInput, new File(["y"], "다른.cbm"))
  assert.equal(same.path, "files")
  assert.equal(same.inputFile, withInput.inputFile, "같은 길이면 기준 입력은 그대로")
  const cleared = withModelFile(d, null)
  assert.deepEqual([cleared.path, cleared.modelFile], [null, null])
})

// 12-17 사람: AAS 로 채운 칸도 고칠 수 있다 — 고친 파이썬 버전 · 바탕 모델이 머리글로 간다(전에는 AAS 값이 있으면 화면 값을 버렸다).
test("AAS 로 채운 파이썬 버전 · 바탕 모델을 고치면 고친 값이 머리글로 간다", async () => {
  const kept = await materialsOf(ready())
  assert.equal(kept.materials.headers["X-Python-Version"], "3.11", "고치지 않으면 AAS 값 그대로")
  const edited = await materialsOf(ready({ pythonVersion: "3.12", baseModel: "시험 바탕" }))
  assert.ok(edited.ok, JSON.stringify(edited))
  assert.equal(edited.materials.headers["X-Python-Version"], "3.12")
  assert.equal(decodeURIComponent(edited.materials.headers["X-Base-Model"]), "시험 바탕")
})
