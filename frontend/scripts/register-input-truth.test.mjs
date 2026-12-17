// 입력 맞대기: 모델 파일(사실) · AAS(선언) · 데이터셋(관측)을 사실 기준에 맞대고 어긋남을 종류별로 이름 붙인다. 지어낸 이름만 쓴다.  node --test scripts/register-input-truth.test.mjs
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
const { aasFactsOf, checkDraft, newDraft, readFiles } = await load("lib/register/draft.ts")
const { AssetInputView } = await load("components/works/register-form.tsx")
const { InputCheck } = await load("components/works/register-input/input-check.tsx")
const { RemainingPanel } = await load("components/works/register-input/status-panel.tsx")
const { inputTruth, modelInputsOf, warningsOf } = await load("lib/register/input-truth.ts")
const { splitInformation } = await load("lib/aas/inputs.ts")
const { readModelFacts } = await load("lib/register/model-read.ts")
const { reviewModelFile, applyMatch } = await load("lib/register/model-review.ts")
const { storeZip } = await load("lib/register/bundle/store-zip.ts")
const { sample } = await load("lib/data-source/sample.ts")
const { statusOf } = await load("lib/register/status-items.ts")
const S = await load("lib/register/step-sections.ts")

const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
const count = (html, pattern) => (html.match(pattern) ?? []).length

// ---- 지어낸 입력 정의 ------------------------------------------------------
const aasIn = (names, ordered = true) => ({
  items: names.map((name, i) => ({ name, meaning: `${name} 의 뜻`, unit: i === 0 ? "mm" : "", range: i === 1 ? "0~9" : "", index: ordered ? i + 1 : null })),
  ordered,
})
const model = (names) => ({ names, order: true, level: "사실", source: "reference/input.json" })
const base = { aasInputs: aasIn(["p1", "p2", "p3"]), aasTarget: "yy", aasOutputs: ["pred"], modelInputs: model(["p1", "p2", "p3"]), datasetColumns: ["p1", "p2", "p3", "yy"] }
const kinds = (t) => t.issues.map((i) => i.kind)

test("정답 열이 입력에 섞임: AAS 입력 6 · 6번째가 정답 열 · 모델 입력 5 → 이 경고 하나만, 「AAS 에만 있음」 으로 또 말하지 않는다", () => {
  const five = ["f1", "f2", "f3", "f4", "f5"]
  const t = inputTruth({ ...base, aasInputs: aasIn([...five, "yy"]), modelInputs: model(five), datasetColumns: [...five, "yy"] })
  assert.deepEqual(kinds(t), ["target-in-inputs"])
  const [issue] = t.issues
  assert.equal(issue.severity, "경고")
  assert.deepEqual(issue.names, ["yy"])
  assert.match(issue.text, /등록과 추론은 되지만/)
  assert.match(issue.text, /학습 데이터를 만들 때 .*실패/)
  assert.deepEqual(t.items.map((i) => i.name), five, "작업 목록은 모델 파일의 5개")
  assert.equal(t.rows.find((r) => r.role === "target").flag, "target-in-inputs")
  assert.equal(warningsOf(t).length, 1)
})

test("AAS 에만 있음 · 모델에만 있음: 각자 이름을 대고, 모델에만 있는 것은 의미 · 단위를 모른다고 말한다", () => {
  const onlyAas = inputTruth({ ...base, aasInputs: aasIn(["p1", "p2", "p3", "extra1"]) })
  assert.deepEqual(kinds(onlyAas), ["aas-only"])
  assert.deepEqual(onlyAas.issues[0].names, ["extra1"])
  assert.equal(onlyAas.issues[0].severity, "알림")
  const onlyModel = inputTruth({ ...base, modelInputs: model(["p1", "p2", "p3", "hidden1"]), datasetColumns: ["p1", "p2", "p3", "hidden1", "yy"] })
  assert.deepEqual(kinds(onlyModel), ["model-only"])
  assert.deepEqual(onlyModel.issues[0].names, ["hidden1"])
  assert.match(onlyModel.issues[0].text, /의미 · 단위를 알 수 없어요/)
  assert.equal(onlyModel.items.find((i) => i.name === "hidden1").meaning, "")
})

test("이름 다름(비슷함): 대소문자 · 공백 · 밑줄만 다르면 짝으로 보여 주고, 「AAS 에만」 · 「모델에만」 에는 넣지 않는다", () => {
  const t = inputTruth({ ...base, aasInputs: aasIn(["P1", "p_2", "p3"]) })
  assert.deepEqual(kinds(t), ["similar-name", "similar-name"])
  assert.deepEqual(t.issues.map((i) => i.names), [["p1", "P1"], ["p2", "p_2"]])
  assert.equal(t.rows.find((r) => r.name === "p1").aasName, "P1")
  assert.equal(t.items.find((i) => i.name === "p1").meaning, "P1 의 뜻", "짝이 된 AAS 의 의미를 쓴다")
})

test("순서 다름: 이름이 모두 짝지어졌고 두 쪽 모두 순서를 줄 때만 말한다", () => {
  const swapped = inputTruth({ ...base, aasInputs: aasIn(["p2", "p1", "p3"]) })
  assert.deepEqual(kinds(swapped), ["order"])
  assert.equal(swapped.issues[0].severity, "경고")
  assert.deepEqual(swapped.issues[0].names, ["p1", "p2", "p3"])
  assert.deepEqual(kinds(inputTruth({ ...base, aasInputs: aasIn(["p2", "p1", "p3"], false) })), [], "AAS 쪽 번호가 없으면 순서를 말하지 않는다")
  assert.deepEqual(kinds(inputTruth({ ...base, modelInputs: { ...model(["p1", "p2", "p3"]), order: false }, aasInputs: aasIn(["p2", "p1", "p3"]) })), [], "모델 쪽이 순서를 안 주면 말하지 않는다")
  assert.deepEqual(kinds(inputTruth({ ...base, aasInputs: aasIn(["p2", "p1", "zz"]) })), ["aas-only", "model-only"], "이름이 안 맞으면 순서 말고 그것부터")
})

test("데이터셋에 없음: 모델 입력과 정답 열 모두 보고, 열을 못 읽었으면 말하지 않는다", () => {
  const t = inputTruth({ ...base, datasetColumns: ["p1", "other"] })
  assert.deepEqual(kinds(t), ["dataset-missing"])
  assert.deepEqual(t.issues[0].names, ["p2", "p3", "yy"])
  assert.match(t.issues[0].text, /정답 열 포함/)
  assert.equal(t.issues[0].severity, "경고")
  assert.deepEqual(kinds(inputTruth({ ...base, datasetColumns: null })), [])
  assert.equal(inputTruth({ ...base, datasetColumns: null }).rows[0].dataset, null)
})

test("모델 파일을 못 읽으면 AAS 입력이 작업 목록이고 「선언」 이라 붙으며, 모델이 받는지는 모른다고 말한다", () => {
  const t = inputTruth({ ...base, modelInputs: null })
  assert.equal(t.basis, "aas")
  assert.deepEqual(t.items.map((i) => [i.name, i.level]), [["p1", "선언"], ["p2", "선언"], ["p3", "선언"]])
  assert.match(t.notes[0], /선언일 뿐/)
  assert.deepEqual(t.rows.filter((r) => r.role === "input").map((r) => r.model), [null, null, null])
  const bare = inputTruth({ ...base, modelInputs: null, aasInputs: { items: [], ordered: false } })
  assert.deepEqual(bare.items, [])
  assert.match(bare.notes.join(" "), /AAS 에 입력 정의/)
})

test("어긋남이 없으면 사실 · 선언 · 관측 배지가 붙고 어긋남 줄은 없다 · 의미 · 단위 · 범위는 AAS 에서 온다", () => {
  const t = inputTruth(base)
  assert.deepEqual(t.issues, [])
  assert.deepEqual(t.items.map((i) => i.level), ["사실", "사실", "사실"])
  assert.deepEqual([t.items[0].unit, t.items[1].range, t.items[0].meaning], ["mm", "0~9", "p1 의 뜻"])
  assert.deepEqual(t.compared, { model: true, aas: true, dataset: true })
  assert.equal(t.rows.at(-1).role, "target")
})

// ---- 읽기 ----------------------------------------------------------------
const nameplate = (inputs, extra = []) => ({
  modelType: "Submodel", id: "urn:t:np", idShort: "AIModelNameplateForManufacturing",
  submodelElements: [{ modelType: "SubmodelElementCollection", idShort: "Inputs", value: inputs }, ...extra],
})
const prop = (idShort, value) => ({ modelType: "Property", idShort, valueType: "xs:string", value })
const dim = (idShort, info, rest = []) => ({ modelType: "SubmodelElementCollection", idShort, value: [prop("Information", info), ...rest] })

test("AAS 읽기: Dimension 번호 순 · 「이름: 설명」 갈라 읽기 · 단위는 개념 설명에서 · 범위는 Range 에서", async () => {
  const { aasInputs } = await load("lib/register/inference-from-aas.ts")
  const env = {
    submodels: [nameplate([
      dim("Dimension10", "tt: 열 번째"),
      dim("Dimension2", "pp：둘째 압력", [{ modelType: "Range", idShort: "R", valueType: "xs:double", min: "0", max: "5" }]),
      dim("Dimension1", "aa: 첫째 길이", []),
    ])],
    conceptDescriptions: [],
  }
  env.submodels[0].submodelElements[0].value[2].semanticId = { type: "ExternalReference", keys: [{ type: "GlobalReference", value: "urn:cd:len" }] }
  env.conceptDescriptions.push({ id: "urn:cd:len", embeddedDataSpecifications: [{ dataSpecificationContent: { unit: "mm" } }] })
  const got = aasInputs(env)
  assert.deepEqual(got.items.map((i) => [i.name, i.index]), [["aa", 1], ["pp", 2], ["tt", 10]])
  assert.deepEqual([got.items[0].meaning, got.items[0].unit, got.items[1].range, got.items[1].meaning], ["첫째 길이", "mm", "0~5", "둘째 압력"])
  assert.equal(got.ordered, true)
  assert.deepEqual(splitInformation("그냥이름"), { name: "그냥이름", meaning: "" })
  assert.deepEqual(aasInputs({ submodels: [nameplate([prop("KindOfInput", "tabular")])] }).items, [], "Dimension 이 없으면 빈 목록")
  assert.equal(aasInputs({ submodels: [] }).ordered, false)
})

test("검수 중 단계가 묶음의 reference/input.json · csv 머리글을 읽고, 「AAS 와 대조」 에 맞댄 어긋남 수가 실린다", async () => {
  const zip = (entries) => storeZip(entries.map(([n, c]) => ({ name: n, data: new Blob([c]) }))).then((b) => new File([b], "pack.zip"))
  const json = await reviewModelFile(await zip([["entry.py", "x"], ["meta.json", "{}"], ["reference/input.json", JSON.stringify([{ q1: 1, q2: 2, q3: 3 }])]]), () => {})
  assert.deepEqual(json.refInput, { names: ["q1", "q2", "q3"], file: "reference/input.json" })
  const csv = await reviewModelFile(await zip([["entry.py", "x"], ["reference/input.csv", "c2,c1\n1,2\n"]]), () => {})
  assert.deepEqual(csv.refInput, { names: ["c2", "c1"], file: "reference/input.csv" }, "csv 는 머리글 순서 그대로")
  const none = await reviewModelFile(await zip([["entry.py", "x"]]), () => {})
  assert.equal(none.refInput, null)
  const broken = await reviewModelFile(await zip([["reference/input.json", "{not json"]]), () => {})
  assert.equal(broken.refInput, null, "못 읽으면 null — 작업 목록은 AAS 로 돌아간다")
  assert.equal(json.steps.find((s) => s.key === "read").note, "meta.json 읽음", "읽기 걸음의 글은 그대로")
  const t = inputTruth({ ...base, modelInputs: modelInputsOf(json.facts, json.refInput), datasetColumns: null })
  assert.equal(t.basis, "model")
  assert.deepEqual(kinds(t), ["aas-only", "model-only"], "AAS p1~p3 ↔ 모델 q1~q3 는 이름이 다 달라 서로 짝이 없다")
  const steps = applyMatch(json.steps, t.issues.map((i) => i.text), false)
  assert.equal(steps.at(-1).state, "warn")
  assert.equal(steps.at(-1).note, "확인할 것 2개")
})

test("LightGBM · XGBoost 는 feature_names 에서, 이름을 못 지은 모델(Column_N)은 읽지 못한 것으로 둔다", async () => {
  const lgbm = (names) => new File([["tree", "version=v4", "num_class=1", "max_feature_idx=1", "objective=regression", `feature_names=${names}`, "", "Tree=0", ""].join("\n")], "m.txt")
  const got = modelInputsOf(await readModelFacts(lgbm("ga gb")), null)
  assert.deepEqual([got.names, got.level, got.source], [["ga", "gb"], "사실", "LightGBM feature_names"])
  assert.equal(modelInputsOf(await readModelFacts(lgbm("Column_0 Column_1")), null), null)
  const xgb = new File([JSON.stringify({ learner: { objective: { name: "reg:squarederror" }, learner_model_param: { num_feature: "2" }, feature_names: ["xa", "xb"] } })], "m.json")
  assert.deepEqual(modelInputsOf(await readModelFacts(xgb), null).names, ["xa", "xb"])
  assert.equal(modelInputsOf(await readModelFacts(new File(["x"], "m.cbm")), null), null, "CatBoost .cbm 은 안을 읽지 않는다")
  assert.equal(modelInputsOf(null, null), null)
})

// ---- 화면 ----------------------------------------------------------------
test("표: 이름 · 모델 파일(사실) · AAS(선언) · 데이터셋(관측) 머리글마다 ⓘ · 칸마다 ✓ / — · 이름 옆 배지", () => {
  const t = inputTruth({ ...base, aasInputs: aasIn(["p1", "p2"]), datasetColumns: ["p1", "p3", "yy"] })
  const html = renderToStaticMarkup(React.createElement(InputCheck, { truth: t }))
  const seen = text(html)
  for (const head of ["이름", "모델 파일", "AAS", "데이터셋"]) assert.ok(seen.includes(head), head)
  for (const label of ["사실 (Fact) 설명", "선언 (Declared) 설명", "관측 (Observed) 설명"]) assert.ok(html.includes(`aria-label="${label}"`), label)
  assert.equal(count(html, /<th scope="col"/g), 4)
  assert.equal(count(html, /data-row="input"/g), 3)
  assert.equal(count(html, /data-row="target"/g), 1)
  assert.ok(count(html, /data-cell="yes"/g) > 0 && count(html, /data-cell="no"/g) > 0)
  assert.equal(count(html, /data-level="사실"/g), 4, "머리글 1 + 모델 입력 3")
  assert.match(html, /data-row="input" data-flag="model-only"/)
  assert.match(seen, /p3 사실 의미 · 단위 모름/)
  const unread = renderToStaticMarkup(React.createElement(InputCheck, { truth: inputTruth({ ...base, datasetColumns: null }) }))
  assert.ok(count(unread, /data-cell="unknown"/g) >= 4, "데이터셋 열을 못 읽은 칸은 ✓ 도 — 도 아니다")
  const aasOnly = renderToStaticMarkup(React.createElement(InputCheck, { truth: inputTruth({ ...base, modelInputs: null }) }))
  assert.equal(count(aasOnly, /data-level="선언"/g), 4, "머리글 1 + 작업 목록 3")
})

test("어긋남 줄: 경고는 노랑 · 알림은 흐리게 · 어긋남이 없으면 초록 한 줄", () => {
  const five = ["f1", "f2", "f3", "f4", "f5"]
  const bad = renderToStaticMarkup(React.createElement(InputCheck, { truth: inputTruth({ ...base, aasInputs: aasIn([...five, "yy", "x9"]), modelInputs: model(five), datasetColumns: [...five, "yy"] }) }))
  assert.match(bad, /data-issue="target-in-inputs" data-severity="경고" class="[^"]*bg-warning\/10/)
  assert.match(bad, /data-issue="aas-only" data-severity="알림" class="[^"]*text-muted-foreground/)
  assert.match(text(bad), /경고 정답 열 〈yy〉 이 AAS 의 입력 목록에도 들어 있어요\. 등록과 추론은 되지만, 학습 데이터를 만들 때 입력 개수가 맞지 않아 실패해요\./)
  assert.doesNotMatch(bad, /data-input-clean/)
  const clean = renderToStaticMarkup(React.createElement(InputCheck, { truth: inputTruth(base) }))
  assert.equal(count(clean, /data-input-clean/g), 1)
  assert.match(text(clean), /맞대 본 곳\(모델 파일 · AAS · 데이터셋 파일\)에서 어긋난 것이 없어요/)
  assert.equal(count(clean, /data-issue=/g), 0)
})

// ---- 등록 2단계 화면 -------------------------------------------------------
async function screen(inputs) {
  const [item] = (await sample.hubItems({ q: "sample-tabular-molding", includeDeleted: false, limit: 50, offset: 0 })).data.items
  const environment = structuredClone((await sample.hubEnvironment(item.instance_key)).data.environment)
  const np = environment.submodels.find((sm) => sm.idShort === "AIModelNameplate")
  np.submodelElements.find((e) => e.idShort === "Inputs").value.push(...inputs)
  const picked = { item, environment }
  const f = aasFactsOf(environment)
  const draft = { ...newDraft(f), path: "files", modelFile: new File(["x"], "m.cbm"), datasetFile: new File(["a,b,target\n1,2,3\n"], "train.csv"), model: { title: "시험", task: "Regression", summary: "개요", keywords: ["검사"] }, dataset: { title: "데이터", task: "Regression", summary: "개요", keywords: ["검사"] }, visibility: "공개" }
  const reads = await readFiles({ dataset: draft.datasetFile, input: null, answer: null }, f)
  const check = checkDraft(draft, environment, f, reads)
  const html = renderToStaticMarkup(React.createElement(AssetInputView, { scope: item.instance_key, draft, facts: f, check, showError: () => false, onTouch: () => {}, onChange: () => {}, onNext: () => {} }))
  return { html, f, draft, check }
}

test("② 추론 정보: 정답 열이 입력에 섞인 AAS 는 경고 줄 · 섞이지 않은 AAS 는 초록 한 줄", async () => {
  const mixed = await screen([dim("Dimension1", "u1: 첫째"), dim("Dimension2", "u2: 둘째"), dim("Dimension3", "target: 정답")])
  assert.equal(count(mixed.html, /data-issue="target-in-inputs"/g), 1)
  assert.match(text(mixed.html), /입력 맞대기 \(Input check\)/)
  assert.match(text(mixed.html), /정답 열 〈target〉 이 AAS 의 입력 목록에도 들어 있어요/)
  const clean = await screen([dim("Dimension1", "u1: 첫째"), dim("Dimension2", "u2: 둘째")])
  assert.equal(count(clean.html, /data-issue=/g), 0)
  assert.equal(count(clean.html, /data-input-clean/g), 1)
  const bare = await screen([])
  assert.equal(count(bare.html, /data-input-check/g), 1)
  assert.match(text(bare.html), /AAS 에 입력 정의\(Inputs \/ Dimension…\)가 적혀 있지 않아요/)
  assert.equal(count(bare.html, /data-issue=/g), 0, "입력 정의가 없으면 모델 입력을 전부 「모델에만」 이라 하지 않는다")
})

test("남은 입력 항목: 줄에 풀이 줄이 없다(이름 · 단계 · 이동 →) · 까닭은 이름의 title · 정답 열 섞임은 필수가 아닌 노랑 줄", async () => {
  const mixed = await screen([dim("Dimension1", "u1: 첫째"), dim("Dimension2", "target: 정답")])
  const status = statusOf({ ...mixed.draft, path: "files" }, { ...mixed.check, missing: [...mixed.check.missing, { key: "model.title", message: "제목을 입력해 주세요." }] })
  const rows = S.remainingRows(status)
  assert.equal(rows[0].help, "제목을 입력해 주세요.", "step-sections 의 help 값은 그대로다")
  const warnings = S.warningRows(inputTruth({ ...base, aasInputs: aasIn(["p1", "yy"]), modelInputs: null }))
  assert.deepEqual(warnings.map((w) => [w.label, w.section, w.jump]), [["정답 열이 입력에 섞임", "inference", ["model.inference"]]])
  const html = renderToStaticMarkup(React.createElement(RemainingPanel, { status, attempted: false, onGo: () => {}, onNext: () => {}, warnings }))
  const seen = text(html)
  assert.ok(!seen.includes("제목을 입력해 주세요."), "줄에 풀이 글이 없다")
  assert.ok(!/다른 사람에게 보일지 정해요/.test(seen), "용어 풀이 글도 없다")
  assert.match(html, /<p title="제목을 입력해 주세요\."/, "까닭은 이름에 마우스를 올리면")
  assert.equal(count(html, /data-remaining-row/g), rows.length)
  assert.equal(count(html, /data-warning-row="inference"/g), 1)
  assert.match(seen, /정답 열이 입력에 섞임 ② 추론 정보 이동 →/)
  assert.match(seen, /필수 \d+\/\d+ 완료/, "필수 셈에는 들어가지 않는다")
  const noWarn = renderToStaticMarkup(React.createElement(RemainingPanel, { status, attempted: false, onGo: () => {}, onNext: () => {} }))
  assert.equal(count(noWarn, /data-warning-row/g), 0)
  assert.deepEqual(S.warningRows(inputTruth(base)), [])
  assert.deepEqual(S.warningRows(null), [])
})
