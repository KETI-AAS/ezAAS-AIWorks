// AAS 값이 「적혀 있는가」 — 자리 글은 안 적힘. 의존 없음:  node --test scripts/aas-blank.test.mjs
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
const { aasText, isBlank } = await load("lib/aas/blank.ts")

const PLACEHOLDERS = ["Null", "NULL", "null", "None", "none", "nil", "N/A", "n/a", "NA", "na", "NaN", "undefined", "unknown", "Unknown", "TBD", "tbd", "-", "--", "\u2014", "없음", "미정", "해당 없음", "모름"]

test("자리 글은 전부 안 적힘이다 — 대소문자 · 앞뒤 공백 · 가운데 겹공백이 달라도", () => {
  for (const word of PLACEHOLDERS) {
    assert.equal(aasText(word), null, word)
    assert.equal(aasText(`  ${word}\t`), null, `${word} + 공백`)
    assert.equal(isBlank(word), true, word)
  }
  assert.equal(aasText("해당   없음"), null)
  for (const empty of ["", "   ", "\n", null, undefined, {}, [], Number.NaN]) assert.equal(aasText(empty), null, String(empty))
})

test("「0」 은 값이다 — 글로 와도 숫자로 와도. 거짓(false)도 값이다", () => {
  assert.equal(aasText("0"), "0")
  assert.equal(aasText(" 0 "), "0")
  assert.equal(aasText(0), "0")
  assert.equal(aasText(-1.5), "-1.5")
  assert.equal(aasText(false), "false")
  assert.equal(aasText("0:정상"), "0:정상")
  assert.equal(aasText("Nullable"), "Nullable")
  assert.equal(aasText("Noneuclidean"), "Noneuclidean")
})

test("여러 말 값은 ko → en → 첫 것이고, 자리 글인 말은 건너뛴다. 모두 자리 글이면 안 적힘", () => {
  const ls = (...pairs) => pairs.map(([language, text]) => ({ language, text }))
  assert.equal(aasText(ls(["en", "base"], ["ko", "기반"])), "기반")
  assert.equal(aasText(ls(["de", "x"], ["en", "base"])), "base")
  assert.equal(aasText(ls(["de", "eins"], ["fr", "un"])), "eins")
  assert.equal(aasText(ls(["ko", "Null"], ["en", "real"])), "real", "ko 가 자리 글이면 en 의 값을 쓴다")
  assert.equal(aasText(ls(["ko", "없음"], ["en", "-"])), null)
  assert.equal(aasText(ls(["en", "  "], ["ko", ""])), null)
  assert.equal(aasText(ls(["ko", "기반"], ["en", "base"]), "en"), "base", "고른 말을 앞세울 수 있다")
  assert.equal(aasText([{ language: "ko" }, null, 3]), null)
})

test("읽는 곳이 모두 aasText 를 지난다 — 파이썬 · 바탕 모델 · 구역 펴기 · 추론 칸", async () => {
  const { aasPythonVersion, aasBaseModel } = await load("lib/register/aas-values.ts")
  const { submodelSections, classNames, inferencePrefill, isPlaceholder } = await load("lib/aas/ai-submodel.ts")
  const prop = (idShort, value) => ({ modelType: "Property", idShort, value })
  const group = (idShort, value) => ({ modelType: "SubmodelElementCollection", idShort, value })
  const model = (...els) => ({ submodels: [{ idShort: "AIModelNameplate", submodelElements: els }] })
  const transfer = (name) => group("TransferLearning", [prop("Name", name)])
  const base = (...names) => model(group("AITypeSpecificInformation", names.map(transfer)))

  for (const word of ["-", "--", "Null", "없음"]) assert.equal(aasPythonVersion(model(prop("ProgramLanguage", word))), null, word)
  assert.equal(aasPythonVersion(model(prop("ProgramLanguage", "Python 3.11"))), "3.11")
  for (const word of ["Null", "NULL", "None", "-", "없음", "해당 없음", ""]) assert.equal(aasBaseModel(base(word)), null, word)
  assert.equal(aasBaseModel(base("Null", "base-a")), "base-a", "자리 글과 진짜 이름이 같이 있으면 진짜 이름 하나")
  assert.equal(aasBaseModel(base("Null", "Null")), null)
  assert.equal(aasBaseModel(base("0")), "0")

  const sm = { idShort: "S", submodelElements: [group("Meta", [prop("A", "Null"), prop("B", "-"), prop("C", "0"), prop("D", "real")]), prop("E", "none")] }
  assert.deepEqual(submodelSections(sm), [{ title: "Meta", rows: [{ path: "C", value: "0" }, { path: "D", value: "real" }] }])
  assert.equal(isPlaceholder("미정"), true)
  assert.equal(isPlaceholder("0"), false)
  const dataset = { idShort: "AIDataset", submodelElements: [group("Metadata", [prop("TargetVariable", "Null")])] }
  assert.equal(inferencePrefill(undefined, dataset).outputTarget.value, "")
  const labels = group("Labeled", [group("Classification", [group("Labels", [group("L1", [prop("ClassName", "해당 없음")]), group("L2", [prop("ClassName", "0:정상")])])])])
  assert.deepEqual(classNames({ idShort: "AIDataset", submodelElements: [labels] }), ["0:정상"])
})

test("프레임워크 글: 제조 명판의 Details / AIFramework 를 읽고, AIFramework 가 Framework 보다 앞선다(엔진 · RE 와 같은 순위)", async () => {
  const { aasToolText } = await load("lib/register/aas-values.ts")
  const prop = (idShort, value) => ({ modelType: "Property", idShort, value })
  const group = (idShort, value) => ({ modelType: "SubmodelElementCollection", idShort, value })
  const nameplate = (...els) => ({ submodels: [{ idShort: "AIModelNameplateForManufacturing", submodelElements: els }] })
  assert.equal(aasToolText(nameplate(group("Details", [prop("ModelName", "m"), prop("AIFramework", "tool-x 1.0")]))), "tool-x 1.0", "안쪽 Details 의 AIFramework")
  assert.equal(aasToolText(nameplate(prop("Framework", "tool-y"), group("Details", [prop("AIFramework", "tool-x")]))), "tool-x", "AIFramework 가 앞 순위")
  assert.equal(aasToolText(nameplate(prop("Framework", "tool-y"))), "tool-y", "예전 이름도 그대로 읽는다")
  assert.equal(aasToolText(nameplate(group("Details", [prop("AIFramework", "Null")]))), "", "자리 글은 안 적힘")
})
