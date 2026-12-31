// 등록 묶음 짜기. 옮겨 온 조각이 예전 화면(feat/v1front-polish 757707f)과 같은 zip 을 내는지 본다.
// 의존 없음:  node --test scripts/register-bundle.test.mjs
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { existsSync, statSync } from "node:fs"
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
const { autoTable, readDatasetHead, tableRead } = await load("lib/register/bundle/auto-input.ts")
const { judgeMaterials } = await load("lib/register/bundle/materials.ts")
const { assembleBundle } = await load("lib/register/bundle/assemble.ts")
const { readReferenceFile } = await load("lib/register/bundle/reference.ts")
const { toModelBundle } = await load("lib/api/model-bundle.ts")
const { labelsFromDataset } = await load("lib/register/pcb-defaults.ts")

const ENTRY = "# stub entry\n"
const model = new File([new Uint8Array([1, 2, 3, 4, 5])], "m.cbm")
const dataset = new File(["a,b,y\n1,2.5,3\n4,5,6\n"], "d.csv")
const sha256 = async (file) => createHash("sha256").update(Buffer.from(await file.arrayBuffer())).digest("hex")

async function judged(change = {}) {
  const head = await readDatasetHead(dataset, "y")
  assert.ok(head.ok)
  return judgeMaterials({
    modelFileName: model.name,
    entry: null,
    requirements: null,
    input: tableRead(autoTable(head, null, {})),
    answer: null,
    answerPicked: false,
    target: "y",
    problem: "regression",
    classValues: [],
    aasTool: "CatBoost",
    ...change,
  })
}

test("같은 모델 · 데이터셋 · 실행 코드 글이면 묶음이 예전 화면과 바이트까지 같다", async () => {
  const { materials } = await judged()
  const zip = await assembleBundle(model, materials, ENTRY)
  assert.equal(zip.name, "m.zip")
  assert.equal(zip.size, 793)
  // 757707f 의 lib/register/v1-bundle.ts 를 같은 입력으로 돌려 잰 값
  assert.equal(await sha256(zip), "76e1442121f9840f9cee3f50364ea3cc26e0eb1a030974412ee91f57e06f9820")
})

test("기준 입력은 데이터셋 첫 줄에서 타깃 열을 뺀 것이다", async () => {
  const { materials } = await judged()
  assert.deepEqual(materials.columns, ["a", "b"])
  assert.deepEqual(JSON.parse(materials.inputJson), [{ a: 1, b: 2.5 }])
  assert.equal(materials.answerJson, null)
  assert.equal(materials.outputs, null)
})

test("기준 답을 주면 묶음에 reference/output.json 이 들어가고, 줄 수가 다르면 재료가 안 나온다", async () => {
  const answer = await readReferenceFile(new File(["y\n3\n"], "answer.csv"), "기준 답")
  const { materials } = await judged({ answer, answerPicked: true })
  assert.deepEqual(materials.outputs, ["y"])
  const bytes = Buffer.from(await (await assembleBundle(model, materials, ENTRY)).arrayBuffer())
  assert.ok(bytes.includes("reference/output.json"))

  const two = await readReferenceFile(new File(["y\n3\n6\n"], "answer.csv"), "기준 답")
  const off = await judged({ answer: two, answerPicked: true })
  assert.equal(off.materials, null)
  assert.match(off.answerGap, /줄 수가 같아야 합니다/)
})

test("이미 묶인 zip 은 고른 파일 그대로 나간다", async () => {
  const zip = new File([new Uint8Array([80, 75, 3, 4])], "ready.zip")
  assert.equal(await toModelBundle(zip), zip)
})

test("화면이 묶을 수 없는 모델 파일은 까닭과 함께 막힌다", async () => {
  // 0343: .onnx 는 이제 만든 실행 코드로 묶는다 — 그 시험은 register-onnx.test.mjs
  for (const name of ["m.safetensors"]) {
    const got = await judged({ modelFileName: name })
    assert.equal(got.materials, null, name)
    assert.match(got.gap, /실행 코드\(entry\.py\)가 있어야/, name)
  }
})

test("분류 값은 데이터셋 파일의 타깃 열에서 모으고, 그 열이 없으면 까닭이 나온다", async () => {
  const file = new File(["a,y\n1,1\n2,0\n3,1\n"], "d.csv")
  assert.deepEqual(await labelsFromDataset(file, "y"), { ok: true, classValues: ["0", "1"], rows: 3 })
  assert.equal((await labelsFromDataset(file, "z")).ok, false)
  assert.equal((await labelsFromDataset(new File(["x"], "d.parquet"), "y")).ok, false)
})
