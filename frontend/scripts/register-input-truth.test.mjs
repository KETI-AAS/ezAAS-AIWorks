// 입력 맞대기: 기준은 AAS. 모델 파일 · 데이터셋 파일을 AAS 에 맞대고 어긋남을 종류별로 이름 붙인다(AAS 는 고치지 않는다). 지어낸 이름만 쓴다.  node --test scripts/register-input-truth.test.mjs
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
const { CLOSING_LINE, LEVEL_TIP, inputTruth, modelInputsOf, warningsOf } = await load("lib/register/input-truth.ts")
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
const model = (names) => ({ names, order: true, level: "모델", source: "reference/input.json" })
const base = { aasInputs: aasIn(["p1", "p2", "p3"]), aasTarget: "yy", aasOutputs: ["pred"], modelInputs: model(["p1", "p2", "p3"]), datasetColumns: ["p1", "p2", "p3", "yy"] }
const kinds = (t) => t.issues.map((i) => i.kind)

test("출력이 입력에 섞임: AAS 입력 6 · 6번째가 출력 · 모델 입력 5 → 이 경고 하나만, 「AAS 입력인데 모델이 안 받음」 으로 또 말하지 않는다", () => {
  const five = ["f1", "f2", "f3", "f4", "f5"]
  const t = inputTruth({ ...base, aasInputs: aasIn([...five, "yy"]), modelInputs: model(five), datasetColumns: [...five, "yy"] })
  assert.deepEqual(kinds(t), ["target-in-inputs"])
  const [issue] = t.issues
  assert.equal(issue.severity, "경고")
  assert.deepEqual(issue.names, ["yy"])
  assert.match(issue.text, /^AAS 의 출력 〈yy〉 이 입력 목록에도 적혀 있어요\. 등록과 추론은 되지만, 학습 데이터를 만들 때 입력 개수가 맞지 않아 실패해요\.$/)
  assert.deepEqual(t.items.map((i) => i.name), five, "작업 목록은 AAS 입력에서 출력을 뺀 5개")
  assert.equal(t.rows.find((r) => r.role === "target").flag, "target-in-inputs")
  assert.equal(warningsOf(t).length, 1)
})

test("AAS 입력인데 모델이 안 받음 · 모델만 받는 입력: 각자 이름을 대고, 모델에만 있는 것은 작업 목록이 아니라 표 끝에 붙는다", () => {
  const onlyAas = inputTruth({ ...base, aasInputs: aasIn(["p1", "p2", "p3", "extra1"]), datasetColumns: ["p1", "p2", "p3", "extra1", "yy"] })
  assert.deepEqual(kinds(onlyAas), ["aas-only"])
  assert.deepEqual(onlyAas.issues[0].names, ["extra1"])
  assert.equal(onlyAas.issues[0].severity, "알림")
  assert.equal(onlyAas.issues[0].text, "AAS 입력인데 모델 파일이 받지 않아요: extra1")
  const onlyModel = inputTruth({ ...base, modelInputs: model(["p1", "p2", "p3", "hidden1"]), datasetColumns: ["p1", "p2", "p3", "hidden1", "yy"] })
  assert.deepEqual(kinds(onlyModel), ["model-only"])
  assert.deepEqual(onlyModel.issues[0].names, ["hidden1"])
  assert.equal(onlyModel.issues[0].text, "모델 파일이 받지만 AAS 에 없는 입력: hidden1")
  assert.deepEqual(onlyModel.items.map((i) => i.name), ["p1", "p2", "p3"], "작업 목록은 AAS 입력만")
  const hidden = onlyModel.rows.find((r) => r.name === "hidden1")
  assert.deepEqual([hidden.aas, hidden.model, hidden.level, hidden.meaning], [false, true, "모델", ""])
})

test("이름 다름(비슷함): 대소문자 · 공백 · 밑줄만 다르면 짝으로 보여 주고, 「AAS 에만」 · 「모델에만」 에는 넣지 않는다", () => {
  const t = inputTruth({ ...base, aasInputs: aasIn(["P1", "p_2", "p3"]), datasetColumns: ["P1", "p_2", "p3", "yy"] })
  assert.deepEqual(kinds(t), ["similar-name", "similar-name"])
  assert.deepEqual(t.issues.map((i) => i.names), [["p1", "P1"], ["p2", "p_2"]])
  assert.equal(t.issues[0].text, "이름이 조금 달라요 — AAS 〈P1〉 · 모델 파일 〈p1〉")
  assert.deepEqual(t.items.map((i) => i.name), ["P1", "p_2", "p3"], "작업 목록은 AAS 이름 그대로")
  assert.equal(t.rows.find((r) => r.name === "P1").modelName, "p1")
  assert.equal(t.items.find((i) => i.name === "P1").meaning, "P1 의 뜻")
})

test("순서 다름: 이름이 모두 짝지어졌고 두 쪽 모두 순서를 줄 때만 말한다", () => {
  const swapped = inputTruth({ ...base, aasInputs: aasIn(["p2", "p1", "p3"]) })
  assert.deepEqual(kinds(swapped), ["order"])
  assert.equal(swapped.issues[0].severity, "경고")
  assert.deepEqual(swapped.issues[0].names, ["p1", "p2", "p3"])
  assert.equal(swapped.issues[0].text, "모델 파일의 입력 순서가 AAS 와 달라요 — AAS p2 · p1 · p3 / 모델 파일 p1 · p2 · p3")
  assert.deepEqual(kinds(inputTruth({ ...base, aasInputs: aasIn(["p2", "p1", "p3"], false) })), [], "AAS 쪽 번호가 없으면 순서를 말하지 않는다")
  assert.deepEqual(kinds(inputTruth({ ...base, modelInputs: { ...model(["p1", "p2", "p3"]), order: false }, aasInputs: aasIn(["p2", "p1", "p3"]) })), [], "모델 쪽이 순서를 안 주면 말하지 않는다")
  assert.deepEqual(kinds(inputTruth({ ...base, aasInputs: aasIn(["p2", "p1", "zz"]), datasetColumns: ["p2", "p1", "zz", "yy"] })), ["aas-only", "model-only"], "이름이 안 맞으면 순서 말고 그것부터")
})

test("데이터셋에 없음: AAS 의 입력과 출력 모두 보고, 열을 못 읽었으면 말하지 않는다", () => {
  const t = inputTruth({ ...base, datasetColumns: ["p1", "other"] })
  assert.deepEqual(kinds(t), ["dataset-missing"])
  assert.deepEqual(t.issues[0].names, ["p2", "p3", "yy"])
  assert.equal(t.issues[0].text, "데이터셋 파일에 없는 AAS 항목: p2 · p3 · yy (출력 포함)")
  assert.equal(t.issues[0].severity, "경고")
  assert.deepEqual(kinds(inputTruth({ ...base, datasetColumns: null })), [])
  assert.equal(inputTruth({ ...base, datasetColumns: null }).rows[0].dataset, null)
})

test("모델 파일을 못 읽어도 작업 목록은 AAS 입력이고 모델 칸은 읽지 못함(null)이다 · 모델 파일을 읽었다고 말하지 않는다", () => {
  const t = inputTruth({ ...base, modelInputs: null })
  assert.equal(t.basis, "aas")
  assert.deepEqual(t.items.map((i) => [i.name, i.level]), [["p1", "기준"], ["p2", "기준"], ["p3", "기준"]])
  assert.deepEqual(t.notes, [])
  assert.deepEqual(t.rows.filter((r) => r.role === "input").map((r) => r.model), [null, null, null])
  assert.deepEqual(t.compared, { model: false, aas: true, dataset: true })
})

test("작업 목록은 AAS 순서를 따른다 — 모델 파일 순서가 달라도 AAS 순서로 나오고, 어긋남은 순서 경고로만 말한다", () => {
  const t = inputTruth({ ...base, aasInputs: aasIn(["p3", "p1", "p2"]), modelInputs: model(["p1", "p2", "p3"]) })
  assert.deepEqual(t.items.map((i) => i.name), ["p3", "p1", "p2"], "작업 목록 = AAS 순서")
  assert.deepEqual(t.rows.filter((r) => r.role === "input").map((r) => r.name), ["p3", "p1", "p2"], "표도 AAS 순서")
  assert.deepEqual(kinds(t), ["order"])
  assert.deepEqual(t.rows.filter((r) => r.role === "input").map((r) => r.flag), ["order", "order", "order"])
  const html = text(renderToStaticMarkup(React.createElement(InputCheck, { truth: t })))
  assert.ok(html.indexOf("p3 기준") < html.indexOf("p1 기준") && html.indexOf("p1 기준") < html.indexOf("p2 기준"))
})

test("AAS 에 입력 정의가 없을 때만 모델 파일의 이름이 작업 목록이 되고 안내 한 줄이 붙는다 · 모델 파일도 없으면 빈 목록", () => {
  const none = { items: [], ordered: false }
  const t = inputTruth({ ...base, aasInputs: none })
  assert.equal(t.basis, "model")
  assert.deepEqual(t.items.map((i) => [i.name, i.level]), [["p1", "모델"], ["p2", "모델"], ["p3", "모델"]])
  assert.deepEqual(t.notes, ["AAS 에 입력 정의가 없어 모델 파일에서 읽은 이름을 보여 줘요."])
  assert.deepEqual(t.issues, [], "모델 입력 전부를 「AAS 에 없는 입력」 이라 하지 않는다")
  const html = renderToStaticMarkup(React.createElement(InputCheck, { truth: t }))
  assert.equal(count(html, /data-input-note/g), 1)
  assert.match(text(html), /AAS 에 입력 정의가 없어 모델 파일에서 읽은 이름을 보여 줘요\./)
  assert.equal(count(html, /data-input-clean/g), 0, "AAS 가 기준이 못 되므로 초록 줄을 내지 않는다")
  const bare = inputTruth({ ...base, aasInputs: none, modelInputs: null })
  assert.deepEqual(bare.items, [])
  assert.match(bare.notes.join(" "), /AAS 에 입력 정의/)
})

test("어긋남이 없으면 기준 배지가 붙고 어긋남 줄은 없다 · 의미 · 단위 · 범위는 AAS 에서 온다", () => {
  const t = inputTruth(base)
  assert.deepEqual(t.issues, [])
  assert.deepEqual(t.items.map((i) => i.level), ["기준", "기준", "기준"])
  assert.deepEqual([t.items[0].unit, t.items[1].range, t.items[0].meaning], ["mm", "0~9", "p1 의 뜻"])
  assert.deepEqual(t.compared, { model: true, aas: true, dataset: true })
  assert.equal(t.rows.at(-1).role, "target")
  assert.equal(t.rows.at(-1).model, false, "모델 파일의 입력에 출력은 없다")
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
  assert.equal(t.basis, "aas", "작업 목록은 AAS 입력")
  assert.deepEqual(t.items.map((i) => i.name), ["p1", "p2", "p3"])
  assert.deepEqual(kinds(t), ["aas-only", "model-only"], "AAS p1~p3 ↔ 모델 q1~q3 는 이름이 다 달라 서로 짝이 없다")
  const { buildMatch } = await load("lib/register/model-match.ts")
  const facts = { prefill: { problem: { value: "" } }, inputs: base.aasInputs, tool: "" }
  const match = buildMatch({ fileName: "pack.zip", got: json.facts, facts, chosenProblem: "", truth: t, modelInputs: modelInputsOf(json.facts, json.refInput), datasetColumns: null })
  const steps = applyMatch(json.steps, match, false)
  assert.equal(steps.at(-1).state, "warn")
  assert.equal(steps.at(-1).note, "확인할 것 1개", "이름이 안 맞는 것은 표의 한 줄(입력 이름)로 센다")
})

test("LightGBM · XGBoost 는 feature_names 에서, 이름을 못 지은 모델(Column_N)은 읽지 못한 것으로 둔다", async () => {
  const lgbm = (names) => new File([["tree", "version=v4", "num_class=1", "max_feature_idx=1", "objective=regression", `feature_names=${names}`, "", "Tree=0", ""].join("\n")], "m.txt")
  const got = modelInputsOf(await readModelFacts(lgbm("ga gb")), null)
  assert.deepEqual([got.names, got.level, got.source], [["ga", "gb"], "모델", "LightGBM feature_names"])
  assert.equal(modelInputsOf(await readModelFacts(lgbm("Column_0 Column_1")), null), null)
  const xgb = new File([JSON.stringify({ learner: { objective: { name: "reg:squarederror" }, learner_model_param: { num_feature: "2" }, feature_names: ["xa", "xb"] } })], "m.json")
  assert.deepEqual(modelInputsOf(await readModelFacts(xgb), null).names, ["xa", "xb"])
  assert.equal(modelInputsOf(await readModelFacts(new File(["x"], "m.cbm")), null), null, "CatBoost .cbm 은 안을 읽지 않는다")
  assert.equal(modelInputsOf(null, null), null)
})

// ---- 화면 ----------------------------------------------------------------
test("표: 이름 · AAS(기준) · 모델 파일 · 데이터셋 머리글마다 ⓘ · 칸마다 ✓ / — · 이름 옆 배지", () => {
  const t = inputTruth({ ...base, aasInputs: aasIn(["p1", "p2"]), datasetColumns: ["p1", "p3", "yy"] })
  const html = renderToStaticMarkup(React.createElement(InputCheck, { truth: t }))
  const seen = text(html)
  for (const head of ["이름", "AAS", "모델 파일", "데이터셋"]) assert.ok(seen.includes(head), head)
  assert.ok(html.indexOf(">AAS<") < html.indexOf(">모델 파일<") && html.indexOf(">모델 파일<") < html.indexOf(">데이터셋<"), "열 순서: AAS · 모델 파일 · 데이터셋")
  for (const label of ["기준 (Reference) 설명", "모델 파일 (비교) 설명", "데이터셋 (비교) 설명"]) assert.ok(html.includes(`aria-label="${label}"`), label)
  assert.equal(count(html, /<th scope="col"/g), 4)
  assert.equal(count(html, /data-row="input"/g), 3)
  assert.equal(count(html, /data-row="target"/g), 1)
  assert.ok(count(html, /data-cell="yes"/g) > 0 && count(html, /data-cell="no"/g) > 0)
  assert.equal(count(html, /data-level="기준"/g), 3, "머리글 1 + AAS 입력 2")
  assert.match(html, /data-row="input" data-flag="model-only"/)
  assert.match(seen, /p3 모델 의미 · 단위 모름/)
  assert.match(seen, /yy 출력 모델이 내는 값 — 입력이 아니에요/)
  const unread = renderToStaticMarkup(React.createElement(InputCheck, { truth: inputTruth({ ...base, datasetColumns: null }) }))
  assert.ok(count(unread, /data-cell="unknown"/g) >= 4, "데이터셋 열을 못 읽은 칸은 ✓ 도 — 도 아니다")
  const noModel = renderToStaticMarkup(React.createElement(InputCheck, { truth: inputTruth({ ...base, modelInputs: null }) }))
  assert.equal(count(noModel, /data-level="기준"/g), 4, "머리글 1 + AAS 입력 3")
})

test("어긋남 줄: 경고는 노랑 · 알림은 흐리게 · 어긋남이 없으면 초록 한 줄", () => {
  const five = ["f1", "f2", "f3", "f4", "f5"]
  const bad = renderToStaticMarkup(React.createElement(InputCheck, { truth: inputTruth({ ...base, aasInputs: aasIn([...five, "yy", "x9"]), modelInputs: model(five), datasetColumns: [...five, "yy"] }) }))
  assert.match(bad, /data-issue="target-in-inputs" data-severity="경고" class="[^"]*bg-warning\/10/)
  assert.match(bad, /data-issue="aas-only" data-severity="알림" class="[^"]*text-muted-foreground/)
  assert.match(text(bad), /경고 AAS 의 출력 〈yy〉 이 입력 목록에도 적혀 있어요\. 등록과 추론은 되지만, 학습 데이터를 만들 때 입력 개수가 맞지 않아 실패해요\./)
  assert.doesNotMatch(bad, /data-input-clean/)
  const clean = renderToStaticMarkup(React.createElement(InputCheck, { truth: inputTruth(base) }))
  assert.equal(count(clean, /data-input-clean/g), 1)
  assert.match(text(clean), /AAS 기준으로 맞대 본 곳\(모델 파일 · 데이터셋 파일\)에서 어긋난 것이 없어요/)
  assert.equal(count(clean, /data-issue=/g), 0)
})

test("맺음 말: 경고나 알림이 하나라도 있으면 어긋남 줄 아래 한 번만, 없으면 아예 없다", () => {
  const two = renderToStaticMarkup(React.createElement(InputCheck, { truth: inputTruth({ ...base, aasInputs: aasIn(["p1", "p2", "p3", "e1", "e2"]), datasetColumns: ["p1", "p2", "p3", "e1", "e2", "yy"] }) }))
  assert.equal(count(two, /data-issue=/g), 1, "알림 하나")
  assert.equal(text(two).split(CLOSING_LINE).length - 1, 1)
  const many = renderToStaticMarkup(React.createElement(InputCheck, { truth: inputTruth({ ...base, aasInputs: aasIn(["p2", "p1", "e1"]), datasetColumns: ["p1"] }) }))
  assert.ok(count(many, /data-issue=/g) >= 3)
  assert.equal(text(many).split(CLOSING_LINE).length - 1, 1, "줄이 여럿이어도 한 번")
  assert.ok(many.indexOf("data-input-closing") > many.lastIndexOf("data-issue="), "어긋남 줄 아래")
  assert.match(many, /data-input-closing="true" class="[^"]*text-muted-foreground/)
  const clean = renderToStaticMarkup(React.createElement(InputCheck, { truth: inputTruth(base) }))
  assert.equal(count(clean, /data-input-closing/g), 0)
  assert.ok(!text(clean).includes(CLOSING_LINE))
  assert.equal(CLOSING_LINE, "AI Works 는 AAS 를 고치지 않아요. AI Works 에서 쓸 입력 · 출력 정의를 여기서 고치는 기능은 준비 중이에요.")
})

test("화면 글: 모델 파일을 진실이라 하지 않고 AAS 를 「선언」 이라 하지 않으며, AAS 를 고치라거나 Hub 로 가라는 말이 없다", () => {
  const five = ["f1", "f2", "f3", "f4", "f5"]
  const shots = [
    inputTruth({ ...base, aasInputs: aasIn([...five, "yy", "x9"]), modelInputs: model(five), datasetColumns: [...five, "yy"] }),
    inputTruth({ ...base, aasInputs: aasIn(["P1", "p3", "p2", "extra"]), modelInputs: model(["p1", "p2", "p3", "hidden"]), datasetColumns: ["p1"] }),
    inputTruth(base),
    inputTruth({ ...base, modelInputs: null }),
    inputTruth({ ...base, aasInputs: { items: [], ordered: false } }),
    inputTruth({ ...base, aasInputs: { items: [], ordered: false }, modelInputs: null }),
  ]
  const shown = [
    ...shots.map((t) => text(renderToStaticMarkup(React.createElement(InputCheck, { truth: t })))),
    ...Object.values(LEVEL_TIP).flatMap((tip) => [tip.term, tip.body]),
    ...shots.flatMap((t) => [...t.issues.map((i) => i.text), ...t.notes]),
    ...shots.flatMap((t) => S.warningRows(t).flatMap((w) => [w.label, w.help, w.message])),
  ].join("\n")
  for (const banned of [/사실/, /선언/, /정답 열/, /관측/, /보장하지/, /AAS 를 고(?!치지)/, /AAS 를 수정/, /Hub 에서 (?:고|수정)/, /Hub 로 (?:가|이동)/]) assert.doesNotMatch(shown, banned)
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

test("② 추론 정보: 출력이 입력에 섞인 AAS 는 경고 줄과 맺음 말 · 섞이지 않은 AAS 는 어긋남 줄 없음", async () => {
  const mixed = await screen([dim("Dimension1", "u1: 첫째"), dim("Dimension2", "u2: 둘째"), dim("Dimension3", "target: 정답")])
  assert.equal(count(mixed.html, /data-issue="target-in-inputs"/g), 1)
  assert.match(text(mixed.html), /입력 맞대기 \(Input check\)/)
  assert.match(text(mixed.html), /AAS 의 출력 〈target〉 이 입력 목록에도 적혀 있어요/)
  assert.equal(count(mixed.html, /data-input-closing/g), 1)
  const clean = await screen([dim("Dimension1", "u1: 첫째"), dim("Dimension2", "u2: 둘째")])
  assert.equal(count(clean.html, /data-issue=/g), 0)
  assert.equal(count(clean.html, /data-input-closing/g), 0)
  assert.equal(count(clean.html, /data-input-clean/g) + count(clean.html, /data-input-empty/g), 1, "어긋남 줄 대신 초록 줄이나 아직 못 읽었다는 줄 하나(모델 파일 · 데이터셋 열은 화면에서 읽은 뒤에 들어온다)")
  const bare = await screen([])
  assert.equal(count(bare.html, /data-input-check/g), 1)
  assert.match(text(bare.html), /AAS 에 입력 정의\(Inputs \/ Dimension…\)가 적혀 있지 않아요/)
  assert.equal(count(bare.html, /data-issue=/g), 0, "입력 정의가 없으면 모델 입력을 전부 「AAS 에 없는 입력」 이라 하지 않는다")
})

test("남은 입력 항목: 줄에 풀이 줄이 없다(이름 · 단계 · 이동 →) · 까닭은 이름의 title · 출력 섞임은 필수가 아닌 노랑 줄", async () => {
  const mixed = await screen([dim("Dimension1", "u1: 첫째"), dim("Dimension2", "target: 정답")])
  const status = statusOf({ ...mixed.draft, path: "files" }, { ...mixed.check, missing: [...mixed.check.missing, { key: "model.title", message: "제목을 입력해 주세요." }] })
  const rows = S.remainingRows(status)
  // 12-23: 견본 데이터셋이 AAS 입력과 어긋나 ① 데이터셋 줄이 앞에 선다 — 넣은 제목 줄을 찾아 본다.
  assert.equal(rows.find((r) => r.jump?.[0] === "model.title")?.help, "제목을 입력해 주세요.", "step-sections 의 help 값은 그대로다")
  const warnings = S.warningRows(inputTruth({ ...base, aasInputs: aasIn(["p1", "yy"]), modelInputs: null }))
  assert.deepEqual(warnings.map((w) => [w.label, w.section, w.jump]), [["출력이 입력에 섞임", "inference", ["model.inference"]]])
  assert.match(warnings[0].message, /^AAS 의 출력 〈yy〉 이 입력 목록에도 적혀 있어요/)
  assert.equal(warnings[0].help, "", "풀이 글 없음")
  const html = renderToStaticMarkup(React.createElement(RemainingPanel, { status, attempted: false, onGo: () => {}, onNext: () => {}, warnings }))
  const seen = text(html)
  assert.ok(!seen.includes("제목을 입력해 주세요."), "줄에 풀이 글이 없다")
  assert.ok(!/다른 사람에게 보일지 정해요/.test(seen), "용어 풀이 글도 없다")
  assert.match(html, /<p title="제목을 입력해 주세요\."/, "까닭은 이름에 마우스를 올리면")
  assert.equal(count(html, /data-remaining-row/g), rows.length)
  assert.equal(count(html, /data-warning-row="inference"/g), 1)
  assert.match(html, /<p title="AAS 의 출력 〈yy〉/, "까닭은 마우스를 올리면")
  assert.match(seen, /출력이 입력에 섞임 ③ 추론 정보 이동 →/)
  assert.match(seen, /필수 \d+\/\d+ 완료/, "필수 셈에는 들어가지 않는다")
  const noWarn = renderToStaticMarkup(React.createElement(RemainingPanel, { status, attempted: false, onGo: () => {}, onNext: () => {} }))
  assert.equal(count(noWarn, /data-warning-row/g), 0)
  assert.deepEqual(S.warningRows(inputTruth(base)), [])
  assert.deepEqual(S.warningRows(null), [])
})
