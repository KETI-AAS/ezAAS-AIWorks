// 「AAS 와 대조」 정직화(12-23): 맞댄 항목 표 · 맞댄 것이 없으면 완료가 아니라 참고 · .cbm 표식 확인. 합성 입력만 쓴다(열 이름은 가짜).  node --test scripts/register-model-match.test.mjs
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
const R = await load("lib/register/model-review.ts")
const M = await load("lib/register/model-match.ts")
const { readModelFacts } = await load("lib/register/model-read.ts")
const { truthOfFacts, modelInputsOf } = await load("lib/register/input-truth.ts")
const { modelPlan, PYTORCH_NEEDS_BUNDLE, PYTORCH_NEEDS_REQUIREMENTS, PYTORCH_BUNDLE_NOTE, TOOL_LIMITS } = await load("lib/register/bundle/tools.ts")
const { MatchTable } = await load("components/works/register-input/match-table.tsx")
const { ReviewSteps } = await load("components/works/register-input/review-steps.tsx")

const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
const aasIn = (names, ordered = true) => ({ items: names.map((name, i) => ({ name, meaning: "", unit: "", range: "", index: ordered ? i + 1 : null })), ordered })
const aasFacts = ({ tool = "", problem = "", inputs = [], ordered = true } = {}) => ({ prefill: { problem: { value: problem }, outputTarget: { value: "yy" }, outputNames: { value: [] } }, inputs: aasIn(inputs, ordered), tool })

async function matchOf(file, { tool, problem, inputs, ordered, chosen = "", columns = null, refInput = null } = {}) {
  const got = await readModelFacts(file)
  const facts = aasFacts({ tool, problem, inputs, ordered })
  const modelInputs = modelInputsOf(got, refInput)
  const truth = truthOfFacts(facts, modelInputs, columns)
  return M.buildMatch({ fileName: file.name, got, facts, chosenProblem: chosen, truth, modelInputs, datasetColumns: columns && columns.filter((c) => c !== "yy") })
}
const lgbm = (names, objective = "regression", extra = []) => new File([["tree", "version=v4", ...extra, `max_feature_idx=${names.length - 1}`, `objective=${objective}`, `feature_names=${names.join(" ")}`, "", "Tree=0", ""].join("\n")], "m.txt")
const rowOf = (t, item) => t.rows.find((r) => r.item === item)
const results = (t) => Object.fromEntries(t.rows.map((r) => [r.item, r.result]))

test(".cbm 표식: 첫 4바이트 CBM1 이 아니면 열기 단계가 막고, 맞으면 지나간다", async () => {
  const head = (magic, core) => {
    const b = new Uint8Array(8)
    b.set([...magic].map((c) => c.charCodeAt(0)))
    new DataView(b.buffer).setUint32(4, core, true)
    return b
  }
  assert.equal(R.cbmProblem(head("CBM1", 4), 12), null)
  assert.equal(R.cbmProblem(head("PK\u0003\u0004", 4), 12), R.NOT_CBM)
  assert.equal(R.cbmProblem(head("CBM1", 100), 12), R.CBM_CUT, "표식은 맞는데 본문 길이가 파일보다 길면 잘린 파일")
  assert.equal(R.NOT_CBM, "CatBoost 모델 파일(.cbm)이 아니에요 — 잘못 올린 파일일 수 있어요")
  const real = (magic, size = 12) => new File([head(magic, size - 8), new Uint8Array(size - 8)], "m.cbm")
  const bad = await R.reviewModelFile(new File(["그냥 글"], "m.cbm"), () => {})
  assert.deepEqual(bad.steps.map((s) => s.state), ["fail", "skip", "skip"])
  assert.equal(bad.steps[0].note, R.NOT_CBM)
  const good = await R.reviewModelFile(real("CBM1"), () => {})
  assert.deepEqual(good.steps.map((s) => s.state), ["ok", "ok", "wait"], "맞는 표식이면 열기 · 읽기를 지나 대조를 기다린다")
  // 빨간 줄에 쓰는 글이 걸음 목록에 그려진다
  assert.match(text(renderToStaticMarkup(React.createElement(ReviewSteps, { steps: bad.steps, reading: false }))), /잘못 올린 파일일 수 있어요/)
})

test("안을 못 읽는 파일(.cbm · .pkl · .pth · zip)은 맞댄 것이 없으면 「어긋나는 것이 없어요」 가 아니라 참고다", async () => {
  const cbm = await matchOf(new File(["x"], "m.cbm"))
  assert.equal(cbm.verdict.state, "info")
  assert.equal(cbm.verdict.note, "이 파일(.cbm)은 안을 읽지 못해 AAS 와 맞대지 못했어요 — 등록 뒤 서빙 시험에서 AI 엔진이 확인해요")
  assert.ok(!cbm.verdict.note.includes("어긋나는 것이 없어요"))
  assert.deepEqual(results(cbm), { 프레임워크: "unable", "문제 유형": "unable", "입력 개수": "unable", "입력 이름": "unable", "입력 순서": "unable" })
  for (const name of ["m.pkl", "m.joblib", "m.ubj", "m.onnx", "m.pt", "m.pth"]) assert.equal((await matchOf(new File(["x"], name))).verdict.state, "info", name)

  // AAS 프레임워크가 같아도 파일 꼴만 본 것이라 완료(ok)로 치지 않는다
  const same = await matchOf(new File(["x"], "m.cbm"), { tool: "CatBoost 1.2.5" })
  assert.equal(rowOf(same, "프레임워크").result, "same")
  assert.equal(rowOf(same, "프레임워크").shape, true)
  assert.equal(same.verdict.state, "info")
  assert.match(same.verdict.note, /파일 꼴\(\.cbm\)로 본 프레임워크만 맞댔어요/)

  // 파일 꼴이 AAS 와 다르면 다름 — 알림은 tools.ts 가 말하던 그대로
  const diff = await matchOf(new File(["x"], "m.cbm"), { tool: "scikit-learn" })
  assert.equal(rowOf(diff, "프레임워크").result, "diff")
  assert.equal(rowOf(diff, "프레임워크").why, modelPlan("m.cbm", "scikit-learn", false).note)
  assert.deepEqual([diff.verdict.state, diff.verdict.note], ["warn", "확인할 것 1개"])
  const torch = await matchOf(new File(["x"], "m.pth"), { tool: "PyTorch" })
  assert.equal(rowOf(torch, "프레임워크").result, "same")
  assert.equal(rowOf(torch, "프레임워크").fileValue, "PyTorch (.pth 파일 꼴)")
  assert.equal(torch.verdict.state, "info")

  // AAS 프레임워크 칸이 비었거나 이름이 둘 이상이면 맞댈 수 없다
  const blank = await matchOf(new File(["x"], "m.pkl"))
  assert.deepEqual([rowOf(blank, "프레임워크").result, rowOf(blank, "프레임워크").aasValue, rowOf(blank, "프레임워크").why], ["unable", "AAS 에 없음", "AAS 에 프레임워크가 적혀 있지 않아요"])
  assert.equal(rowOf(await matchOf(new File(["x"], "m.cbm"), { tool: "CatBoost, XGBoost" }), "프레임워크").result, "unable")
})

test("LightGBM · XGBoost 는 안을 읽고 맞댄다: 같으면 완료(몇 개 맞댔는지), 다르면 항목별로 다름", async () => {
  const ok = await matchOf(lgbm(["pa", "pb", "pc"]), { tool: "LightGBM", problem: "regression", inputs: ["pa", "pb", "pc"] })
  assert.deepEqual(results(ok), { 프레임워크: "same", "문제 유형": "same", "입력 개수": "same", "입력 이름": "same", "입력 순서": "same" })
  assert.deepEqual(ok.verdict, { state: "ok", note: "5개 항목을 맞대 봤고 어긋난 것이 없어요", issues: [] })
  assert.equal(rowOf(ok, "프레임워크").fileValue, "LightGBM (파일 안을 읽음)")

  const names = await matchOf(lgbm(["pa", "pb", "pc"]), { tool: "LightGBM", problem: "regression", inputs: ["pa", "pb", "zz"] })
  assert.equal(rowOf(names, "입력 개수").result, "same")
  assert.equal(rowOf(names, "입력 이름").result, "diff")
  assert.match(rowOf(names, "입력 이름").why, /AAS 입력인데 모델 파일이 받지 않아요: zz/)
  assert.equal(rowOf(names, "입력 순서").result, "unable", "이름이 안 맞으면 순서는 맞대지 못함")
  assert.equal(names.verdict.state, "warn")

  const order = await matchOf(lgbm(["pa", "pb", "pc"]), { tool: "LightGBM", problem: "regression", inputs: ["pb", "pa", "pc"] })
  assert.equal(rowOf(order, "입력 순서").result, "diff")
  const unordered = await matchOf(lgbm(["pa", "pb", "pc"]), { tool: "LightGBM", problem: "regression", inputs: ["pb", "pa", "pc"], ordered: false })
  assert.equal(rowOf(unordered, "입력 순서").result, "unable")
  assert.match(rowOf(unordered, "입력 순서").why, /번호/)

  const problem = await matchOf(lgbm(["pa"], "binary"), { tool: "LightGBM", problem: "regression", inputs: ["pa"] })
  assert.equal(rowOf(problem, "문제 유형").result, "diff")
  assert.match(rowOf(problem, "문제 유형").why, /AAS 는 회귀, 파일은 분류로 읽혀요/)
  const classes = rowOf(await matchOf(lgbm(["pa", "pb"], "multiclass", ["num_class=3"]), { tool: "LightGBM", problem: "classification", inputs: ["pa", "pb"] }), "클래스 수")
  assert.deepEqual([classes.fileValue, classes.result], ["3개", "unable"], "AAS 에는 분류 값 목록이 없어 클래스 수는 맞대지 못한다")
  assert.equal(rowOf(await matchOf(lgbm(["pa"], "regression"), { problem: "regression", inputs: ["pa"] }), "클래스 수"), undefined, "회귀면 클래스 수 줄이 없다")
})

test("AAS 문제 유형이 비어 파일 값으로 채운 것은 같음으로 세지 않고, AAS 에 입력 정의가 없으면 알림이다(완료 아님)", async () => {
  const filled = await matchOf(lgbm(["pa"], "binary"), { tool: "LightGBM", problem: "", chosen: "classification", inputs: ["pa"] })
  const row = rowOf(filled, "문제 유형")
  assert.equal(row.result, "unable")
  assert.equal(row.aasValue, "AAS 에 없음")
  assert.match(row.why, /채워 넣었어요 — 맞댄 것이 아니에요/)
  const picked = rowOf(await matchOf(lgbm(["pa"], "binary"), { tool: "LightGBM", problem: "", chosen: "regression", inputs: ["pa"] }), "문제 유형")
  assert.equal(picked.result, "diff", "사람이 파일과 다르게 골랐으면 알린다")

  const noInputs = await matchOf(lgbm(["pa", "pb"]), { tool: "LightGBM", problem: "regression", inputs: [] })
  for (const item of ["입력 개수", "입력 이름", "입력 순서"]) {
    assert.equal(rowOf(noInputs, item).result, "unable", item)
    assert.equal(rowOf(noInputs, item).why, "AAS 에 입력 정의가 없어 맞댈 수 없어요", item)
  }
  assert.equal(noInputs.verdict.state, "ok", "맞댄 두 항목(프레임워크 · 문제 유형)이 같으면 그것만 센다")
  assert.equal(noInputs.verdict.note, "2개 항목을 맞대 봤고 어긋난 것이 없어요")
  const none = await matchOf(lgbm(["pa", "pb"]), { tool: "", problem: "", inputs: [] })
  assert.equal(none.verdict.state, "info", "맞댄 것이 하나도 없으면 참고")
})

test("이름 없는 모델은 입력 개수를 AAS 입력 수와 맞대고, 데이터셋 열 수와도 맞댄다", async () => {
  const unnamed = lgbm(["Column_0", "Column_1", "Column_2"])
  const same = await matchOf(unnamed, { tool: "LightGBM", problem: "regression", inputs: ["pa", "pb", "pc"], columns: ["pa", "pb", "pc", "yy"] })
  assert.equal(rowOf(same, "입력 개수").result, "same")
  assert.equal(rowOf(same, "입력 이름").result, "unable")
  assert.match(rowOf(same, "입력 이름").why, /이름이 없는 모델이에요/)
  const diff = await matchOf(unnamed, { tool: "LightGBM", problem: "regression", inputs: ["pa", "pb"], columns: ["pa", "pb", "pc", "yy"] })
  assert.equal(rowOf(diff, "입력 개수").result, "diff")
  assert.match(rowOf(diff, "입력 개수").why, /AAS 입력은 2개인데 파일은 3개/)
  assert.deepEqual(diff.extras, [], "데이터셋 열이 3개면 모델 입력 3개와 개수는 맞다")
  const other = await matchOf(unnamed, { tool: "LightGBM", problem: "regression", inputs: ["pa", "pb", "pc"], columns: ["pa", "pb", "yy"] })
  assert.deepEqual(other.extras, ["모델 파일의 입력 칸은 3개, 데이터셋 파일의 열은 2개예요 — 확인해 주세요"], "데이터셋에 없는 AAS 항목은 ① 이 막는다(12-23) — 모델 대조에 섞지 않는다")
  assert.ok(other.verdict.issues.includes(other.extras[0]), "표 밖 어긋남도 이름으로 보인다")
  for (const r of other.rows.filter((x) => x.result === "diff")) assert.ok(other.verdict.issues.some((t) => t.startsWith(`${r.item}: 파일은 ${r.fileValue}, AAS 는 ${r.aasValue}`)), r.item)
  assert.equal(other.verdict.note, `확인할 것 ${other.verdict.issues.length}개`, "센 수와 이름 붙은 줄 수가 같다")
  assert.equal(other.verdict.state, "warn")
  // numpy 로 학습한 모델의 이름 0, 1, 2 도 이름 없음으로 본다(XGBoost 도 같다)
  const xgb = (names) => new File([JSON.stringify({ learner: { objective: { name: "reg:squarederror" }, learner_model_param: { num_feature: String(names.length) }, feature_names: names } })], "m.json")
  const numeric = await readModelFacts(xgb(["0", "1", "2"]))
  assert.deepEqual([numeric.features, numeric.featureCount], [null, 3])
  assert.deepEqual((await readModelFacts(xgb(["xa", "xb"]))).features, ["xa", "xb"])
})

test("묶음(zip)은 reference/input 머리글을 AAS 입력과 맞대고, 없으면 파일 꼴 하나만 본다", async () => {
  const zip = async (entries) => (await R.reviewModelFile(new File([await (await load("lib/register/bundle/store-zip.ts")).storeZip(entries.map(([n, c]) => ({ name: n, data: new Blob([c]) })))], "pack.zip"), () => {}))
  const withRef = await zip([["entry.py", "x"], ["model/m.cbm", "m"], ["reference/input.json", JSON.stringify([{ pa: 1, pb: 2 }])]])
  const facts = aasFacts({ tool: "CatBoost", inputs: ["pa", "pb"] })
  const modelInputs = modelInputsOf(withRef.facts, withRef.refInput)
  const t = M.buildMatch({ fileName: "pack.zip", got: withRef.facts, facts, chosenProblem: "", truth: truthOfFacts(facts, modelInputs, null), modelInputs, datasetColumns: null })
  assert.deepEqual(results(t), { 프레임워크: "same", "문제 유형": "unable", "입력 개수": "same", "입력 이름": "same", "입력 순서": "same" })
  assert.equal(rowOf(t, "프레임워크").fileValue, "CatBoost (묶음 안 model/ 파일 꼴)")
  assert.equal(rowOf(t, "입력 이름").fileValue, "pa · pb (reference/input.json)", "모델이 아니라 묶음에 든 기준 입력의 머리글을 읽은 것이라고 출처를 적는다")
  assert.equal(rowOf(t, "입력 순서").fileValue, "pa · pb (reference/input.json)")
  assert.equal(t.verdict.state, "ok")
  const bare = await zip([["entry.py", "x"], ["model/m.cbm", "m"]])
  const none = M.buildMatch({ fileName: "pack.zip", got: bare.facts, facts, chosenProblem: "", truth: truthOfFacts(facts, null, null), modelInputs: null, datasetColumns: null })
  assert.equal(none.verdict.state, "info")
  assert.equal(rowOf(none, "입력 이름").result, "unable")
})

test("표 그리기: 항목 · 파일에서 읽은 값 · AAS 값 · 결과(같음 · 다름 · 맞대지 못함) 한 줄씩, 어긋나지 않은 것을 괜찮다고 말하지 않는다", async () => {
  const t = await matchOf(lgbm(["pa", "pb"]), { tool: "LightGBM", problem: "regression", inputs: ["pa", "zz"] })
  const html = renderToStaticMarkup(React.createElement(MatchTable, { table: t }))
  assert.match(html, /data-match-table="warn"/)
  assert.deepEqual([...html.matchAll(/data-match-row="([^"]+)"/g)].map((m) => m[1]), ["프레임워크", "문제 유형", "입력 개수", "입력 이름", "입력 순서"])
  assert.deepEqual([...html.matchAll(/data-match-result="(\w+)"/g)].map((m) => m[1]), ["same", "same", "same", "diff", "unable"])
  const seen = text(html)
  for (const w of ["AAS 와 대조 (Cross-check with AAS)", "파일에서 읽은 값", "AAS 값", "같음", "다름", "맞대지 못함", "확인할 것 1개"]) assert.ok(seen.includes(w), w)
  const cbm = text(renderToStaticMarkup(React.createElement(MatchTable, { table: await matchOf(new File(["x"], "m.cbm")) })))
  assert.ok(cbm.includes("안을 읽지 못해 AAS 와 맞대지 못했어요"))
  assert.ok(!cbm.includes("어긋나는 것이 없어요"))
  assert.ok(!cbm.includes("같음"), "맞댄 것이 없으면 같음 표시가 하나도 없다")
  // 단계 목록의 마지막 걸음: 참고 표시
  const steps = R.applyMatch(R.initialSteps("m.cbm").map((s) => ({ ...s, state: s.key === "match" ? "wait" : "ok" })), await matchOf(new File(["x"], "m.cbm")), false)
  assert.equal(steps.at(-1).state, "info")
  assert.match(text(renderToStaticMarkup(React.createElement(ReviewSteps, { steps, reading: false }))), /AAS 와 대조 \(참고\)/)
})

test(".pt · .pth 파일 하나는 막고, 무엇을 하면 되는지(실행 코드 · requirements 를 zip 묶음으로) 말한다", () => {
  const said = "PyTorch 모델은 실행 코드(entry.py)와 requirements.txt(torch 포함)를 모델 파일과 함께 zip 묶음으로 올려 주세요 — AI 엔진이 CPU 로 띄워요"
  for (const name of ["w.pth", "w.pt"]) assert.deepEqual(modelPlan(name, "PyTorch", false), { kind: "blocked", reason: said })
  assert.equal(PYTORCH_NEEDS_BUNDLE, said)
  assert.equal(PYTORCH_NEEDS_BUNDLE, modelPlan("w.pth", "", true).reason, "실행 코드를 따로 골라도 파일 하나로는 막힌다")
  // 확장자가 다른 가중치라도 AAS 가 PyTorch 면 같은 안내
  assert.equal(modelPlan("w.bin", "PyTorch 2.5", false).reason, said)
  assert.equal(modelPlan("w.bin", "TensorFlow 2", false).reason, "이 프레임워크는 AI 엔진에 실행 환경이 없어 등록해도 추론 준비에서 멈춥니다", "그 밖의 프레임워크는 그대로")
  assert.ok(TOOL_LIMITS.some((l) => /PyTorch/.test(l) && /requirements/.test(l) && /CPU/.test(l)), "한계 글에 PyTorch 길이 있다")
})

test("묶음(zip) 안 model/ 의 .pth · .onnx 도 파일 하나 길과 같은 규칙으로 알아보고, PyTorch 는 실행 코드 · requirements 가 있으면 알림, requirements 가 없으면 확인할 것(받기는 그대로)", async () => {
  const zip = async (entries) => (await R.reviewModelFile(new File([await (await load("lib/register/bundle/store-zip.ts")).storeZip(entries.map(([n, c]) => ({ name: n, data: new Blob([c]) })))], "pack.zip"), () => {}))
  const torch = await zip([["entry.py", "x"], ["requirements.txt", "pkg-a==1"], ["model/w.pth", "m"], ["reference/input.json", JSON.stringify([{ pa: 1, pb: 2 }])]])
  assert.equal(torch.facts.tool, "PyTorch")
  assert.equal(torch.facts.modelFile, "model/w.pth")
  assert.equal(torch.steps.find((s) => s.key === "list").state, "ok", "목록 읽기는 막지 않는다")
  const build = (tool) => {
    const facts = aasFacts({ tool, inputs: ["pa", "pb"] })
    const modelInputs = modelInputsOf(torch.facts, torch.refInput)
    return M.buildMatch({ fileName: "pack.zip", got: torch.facts, facts, chosenProblem: "", truth: truthOfFacts(facts, modelInputs, null), modelInputs, datasetColumns: null })
  }
  assert.equal(torch.facts.requirementsUsable, true, "목록에서 본 requirements.txt 는 비지 않았다")
  // 실행 코드와 requirements 가 다 있다: 막지도 확인을 요구하지도 않고 CPU 로 띄운다는 알림만
  for (const tool of ["PyTorch 2.1", ""]) {
    const t = build(tool)
    assert.deepEqual(t.notes, [PYTORCH_BUNDLE_NOTE], tool)
    assert.equal(t.extras.length, 0, tool)
    assert.notEqual(t.verdict.state, "warn", tool)
  }
  // AAS 가 다른 도구: 프레임워크 줄은 여전히 다름이지만 까닭은 「다른 도구」 지 실행 환경 없음이 아니다
  const other = build("scikit-learn 1.7")
  assert.equal(rowOf(other, "프레임워크").result, "diff")
  assert.equal(rowOf(other, "프레임워크").fileValue, "PyTorch (묶음 안 model/ 파일 꼴)")
  assert.match(rowOf(other, "프레임워크").why, /파일은 PyTorch 로 보여요/)
  assert.equal(other.verdict.state, "warn")
  assert.deepEqual(other.notes, [PYTORCH_BUNDLE_NOTE])
  // 그 알림 줄이 화면에 그려진다
  const shown = text(renderToStaticMarkup(React.createElement(MatchTable, { table: build("PyTorch 2.1") })))
  assert.ok(shown.includes(PYTORCH_BUNDLE_NOTE))
  assert.ok(shown.includes("설치에 몇 분 걸릴 수 있어요"))
  assert.ok(!text(renderToStaticMarkup(React.createElement(MatchTable, { table: build("PyTorch 2.1") }))).includes("requirements 를 함께 올려 주세요"))
  // requirements 가 없거나 빈 줄 · 주석만이면: 확인할 것으로 requirements 를 함께 올리라고 말한다(알림은 없다). AAS 가 달라도 같은 글이 한 번만
  const refInput = JSON.stringify([{ pa: 1, pb: 2 }])
  const bundle = async (...extra) => R.reviewModelFile(new File([await (await load("lib/register/bundle/store-zip.ts")).storeZip([["entry.py", "x"], ["model/w.pth", "m"], ["reference/input.json", refInput], ...extra].map(([n, c]) => ({ name: n, data: new Blob([c]) })))], "pack.zip"), () => {})
  const buildOf = (rv, tool) => {
    const facts = aasFacts({ tool, inputs: ["pa", "pb"] })
    const modelInputs = modelInputsOf(rv.facts, rv.refInput)
    return M.buildMatch({ fileName: "pack.zip", got: rv.facts, facts, chosenProblem: "", truth: truthOfFacts(facts, modelInputs, null), modelInputs, datasetColumns: null })
  }
  for (const extra of [[], [["requirements.txt", ""]], [["requirements.txt", "# 주석만\n\n   # 둘째 줄\n"]]]) {
    const rv = await bundle(...extra)
    assert.equal(rv.facts.requirementsUsable, false, JSON.stringify(extra))
    for (const tool of ["PyTorch 2.1", "", "scikit-learn 1.7"]) {
      const t = buildOf(rv, tool)
      assert.deepEqual(t.notes, [], tool)
      assert.equal(t.verdict.state, "warn", tool)
      assert.equal(t.verdict.issues.filter((l) => l.includes(PYTORCH_NEEDS_REQUIREMENTS)).length, 1, `${tool}: 같은 글을 두 번 말하지 않는다`)
    }
  }
  assert.match(PYTORCH_NEEDS_REQUIREMENTS, /requirements 를 함께 올려 주세요$/)
  // 목록만 본 크기 판정(주석만인 글은 풀어 읽어야 알 수 있다)과 풀어 읽은 판정이 다르다
  const commentOnly = await bundle(["requirements.txt", "# only\n"])
  const listedOnly = M && (await load("lib/register/model-read.ts")).zipFactsOf(commentOnly.items)
  assert.equal(listedOnly.requirementsUsable, true, "목록만으로는 크기 0 이 아니면 쓸 수 있다고 본다")
  // 실행 코드가 없으면 알림도 없고(말은 묶음 목록의 entry.py 줄), requirements 가 없으면 그 말은 한다
  const noEntry = async (...extra) => R.reviewModelFile(new File([await (await load("lib/register/bundle/store-zip.ts")).storeZip([["model/w.pth", "m"], ["reference/input.json", refInput], ...extra].map(([n, c]) => ({ name: n, data: new Blob([c]) })))], "pack.zip"), () => {})
  const noEntryReq = buildOf(await noEntry(["requirements.txt", "torch==2.5.1\n"]), "PyTorch")
  assert.deepEqual([noEntryReq.notes, noEntryReq.extras], [[], []])
  assert.ok(noEntryReq.rows.length > 0)
  assert.ok(buildOf(await noEntry(), "PyTorch").extras.includes(PYTORCH_NEEDS_REQUIREMENTS))
  // 표 도구 묶음은 그대로
  const cbm = await zip([["entry.py", "x"], ["model/m.cbm", "m"]])
  assert.deepEqual([cbm.facts.tool, cbm.facts.modelFile], ["CatBoost", "model/m.cbm"])
  const onnx = await zip([["entry.py", "x"], ["model/m.onnx", "m"]])
  assert.equal(onnx.facts.tool, "ONNX")
})

test("묶음 안 model/ 파일 이름을 바꾼 PyTorch 저장본(.bin)도 앞 표식(<뿌리>/data.pkl 로 시작하는 zip)으로 알아보고 같은 막힘 글, 못 알아보면 「프레임워크는 맞대지 못했어요」", async () => {
  const { storeZip } = await load("lib/register/bundle/store-zip.ts")
  const { isTorchArchiveHead } = await load("lib/register/bundle/tools.ts")
  const blob = async (entries) => new Blob([await storeZip(entries.map(([n, c]) => ({ name: n, data: new Blob([c]) })))])
  // torch.save 는 data.pkl 을 첫 항목으로 쓴다(실제 저장본으로 확인). storeZip 은 이름 차례로 쓰므로 data.pkl 이 앞에 오는 이름만 둔다.
  const torchFile = await blob([["w/data.pkl", "p"], ["w/data/0", "x"], ["w/version", "3"]])
  assert.equal(isTorchArchiveHead(new Uint8Array(await torchFile.slice(0, 512).arrayBuffer())), true)
  assert.equal(isTorchArchiveHead(new Uint8Array(await (await blob([["data.pkl", "p"]])).slice(0, 512).arrayBuffer())), false, "뿌리 폴더 없는 zip 은 아니다")
  assert.equal(isTorchArchiveHead(new TextEncoder().encode("plain text that is long enough to pass the length check")), false)
  const review = async (inner) => R.reviewModelFile(new File([await blob([["entry.py", "x"], ["model/w.bin", inner], ["reference/input.json", JSON.stringify([{ pa: 1, pb: 2 }])]])], "pack.zip"), () => {})
  const renamed = await review(torchFile)
  assert.deepEqual([renamed.facts.tool, renamed.facts.modelFile, renamed.facts.byMarker], ["PyTorch", "model/w.bin", true])
  const build = (rv) => {
    const facts = aasFacts({ tool: "scikit-learn 1.7", inputs: ["pa", "pb"] })
    const modelInputs = modelInputsOf(rv.facts, rv.refInput)
    return M.buildMatch({ fileName: "pack.zip", got: rv.facts, facts, chosenProblem: "", truth: truthOfFacts(facts, modelInputs, null), modelInputs, datasetColumns: null })
  }
  const t = build(renamed)
  assert.equal(rowOf(t, "프레임워크").fileValue, "PyTorch (묶음 안 model/ 파일 앞 표식)")
  assert.deepEqual(t.notes, [], "AAS 가 다른 도구면 알림 대신 확인할 것이 앞선다 — requirements 가 없어 그 글이 프레임워크 줄에 붙는다")
  assert.equal(rowOf(t, "프레임워크").why, PYTORCH_NEEDS_REQUIREMENTS, "이 묶음엔 requirements 가 없다")
  assert.equal(t.verdict.state, "warn")
  // 표식도 없는 모르는 파일: 입력은 맞댔어도 프레임워크를 맞대지 못했다고 말한다
  const unknown = build(await review(new Blob(["not a model"])))
  assert.equal(rowOf(unknown, "프레임워크").result, "unable")
  assert.equal(unknown.verdict.state, "ok")
  assert.match(unknown.verdict.note, /어긋난 것이 없어요 — 프레임워크는 맞대지 못했어요$/)
})

test("고르는 칸: 파일 하나 .pth 는 오류로 묶음 길을 안내하고, .pt 는 올릴 재료 판정에서 막히며, zip 은 막지 않는다", async () => {
  const { modelFileState } = await load("lib/register/step2-choice.ts")
  assert.deepEqual(modelFileState({ live: true, fileName: "w.pth" }), { kind: "error", message: PYTORCH_NEEDS_BUNDLE })
  assert.deepEqual(modelFileState({ live: true, fileName: "pack.zip" }), { kind: "ok" })
  assert.equal(modelPlan("w.pt", "PyTorch", false).reason, PYTORCH_NEEDS_BUNDLE)
  assert.match(PYTORCH_NEEDS_BUNDLE, /zip 묶음으로 올려 주세요/)
  assert.doesNotMatch(PYTORCH_NEEDS_BUNDLE, /실행 환경이 없/, "더는 「실행 환경 없음」 이라 하지 않는다")
})
