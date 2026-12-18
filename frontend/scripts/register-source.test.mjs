// 출처 줄과 AAS 에서 읽는 값. 의존 없음:  node --test scripts/register-source.test.mjs
import assert from "node:assert/strict"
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

test("출처 줄 일곱: AAS 그대로 · 고침 · 데이터셋 파일 · 모델 파일 · 기본값 · 직접 · 빔", async () => {
  const { originOf, sourceLine } = await load("lib/register/source-line.ts")
  const line = (value, from) => sourceLine(originOf(value, from))
  assert.equal(line("Regression", { aas: "Regression" }), "AAS에는 Regression로 적혀 있어요.")
  assert.equal(line("OCR", { aas: "Regression" }), "직접 고쳤어요. AAS에는 Regression로 적혀 있어요.")
  assert.equal(line("표형 데이터", { aas: null, derived: { value: "표형 데이터", kind: "datasetFile" } }), "데이터셋 파일에서 읽었어요.")
  assert.equal(line("CatBoost", { derived: { value: "CatBoost", kind: "modelFile" } }), "모델 파일에서 정했어요.")
  assert.equal(line("회귀", { aas: null, derived: { value: "회귀", kind: "default" } }), "AAS에 없어서 기본값을 넣었어요.")
  assert.equal(line("내 제목", {}), "직접 입력했어요.")
  assert.equal(line("", { aas: null }), "AAS에 적혀 있지 않아요.")
  assert.equal(line("", {}), "직접 적는 값이에요.")
})

test("파이썬 버전은 3.x 하나가 분명할 때만 읽는다", async () => {
  const { aasPythonVersion } = await load("lib/register/aas-values.ts")
  const env = (value) => ({ submodels: [{ idShort: "AIModelNameplate", submodelElements: [{ modelType: "SubmodelElementCollection", idShort: "Runtime", value: [{ modelType: "Property", idShort: "ProgramLanguage", value }] }] }] })
  assert.equal(aasPythonVersion(env("Python 3.11")), "3.11")
  assert.equal(aasPythonVersion(env("python 3.10.4")), "3.10")
  assert.equal(aasPythonVersion(env("Python >=3.8")), null)
  assert.equal(aasPythonVersion(env("Python 3.9, 3.11")), null)
  assert.equal(aasPythonVersion(env("R 4.3")), null)
  assert.equal(aasPythonVersion({ submodels: [] }), null)
})

test("바탕 모델은 TransferLearning/Name 이 하나로 읽힐 때만 있다", async () => {
  const { aasBaseModel } = await load("lib/register/aas-values.ts")
  const transfer = (name) => ({ modelType: "SubmodelElementCollection", idShort: "TransferLearning", value: [{ modelType: "Property", idShort: "Name", value: name }] })
  const env = (...names) => ({ submodels: [{ idShort: "AIModelNameplate", submodelElements: [{ modelType: "SubmodelElementCollection", idShort: "AITypeSpecificInformation", value: names.map(transfer) }] }] })
  assert.equal(aasBaseModel(env("base-a")), "base-a")
  assert.equal(aasBaseModel(env("base-a", "base-a")), "base-a")
  assert.equal(aasBaseModel(env("base-a", "base-b")), null)
  assert.equal(aasBaseModel(env("  ")), null)
  assert.equal(aasBaseModel(env()), null)
})

test("12-17: 적을 수 있는 칸이 AAS 에 없으면 그렇게 말하고, 읽기만 하는 칸은 말하지 않는다. AAS 값을 비우면 고친 것이다", async () => {
  const { originOf, sourceLine } = await load("lib/register/source-line.ts")
  const line = (value, from) => sourceLine(originOf(value, from))
  assert.equal(line("", { aas: null, editable: true }), "AAS에 적혀 있지 않아요 \u2014 직접 적을 수 있어요.")
  assert.equal(line("", { aas: null }), "AAS에 적혀 있지 않아요.")
  assert.equal(line("3.9", { aas: null, editable: true }), "직접 입력했어요.")
  assert.equal(line("", { aas: "3.11", editable: true }), "직접 고쳤어요. AAS에는 3.11로 적혀 있어요.")
  assert.equal(line("3.11", { aas: "3.11", editable: true }), "AAS에는 3.11로 적혀 있어요.")
})
