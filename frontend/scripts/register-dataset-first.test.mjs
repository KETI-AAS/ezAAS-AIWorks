// 등록 2단계 ① 데이터셋 먼저(12-23): 단계 차례 · 읽은 결과 · 기준 입력 한 줄과 접힌 직접 올리기. 합성 입력만 쓴다(열 이름은 가짜).  node --test scripts/register-dataset-first.test.mjs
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
const { sample } = await load("lib/data-source/sample.ts")
const S = await load("lib/register/step-sections.ts")
const { datasetReadView } = await load("lib/register/dataset-read.ts")

const query = (q) => ({ q, includeDeleted: false, limit: 50, offset: 0 })
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
const [item] = (await sample.hubItems(query("sample-tabular-molding"))).data.items
const environment = (await sample.hubEnvironment(item.instance_key)).data.environment
const facts = aasFactsOf(environment)
const scope = item.instance_key
const csv = (rows) => new File([rows.join("\n") + "\n"], "train.csv")

async function render(change = {}) {
  const draft = { ...newDraft(facts), ...change }
  const reads = await readFiles({ dataset: draft.datasetFile, input: draft.inputFile, answer: draft.answerFile }, facts)
  const check = checkDraft(draft, environment, facts, reads)
  const html = renderToStaticMarkup(React.createElement(AssetInputView, { scope, draft, facts, check, reads, showError: () => false, onTouch: () => {}, onChange: () => {}, onNext: () => {} }))
  return { html, draft, reads, check }
}

test("단계 차례는 데이터셋 → 모델 파일 → 추론 정보 → 모델 정보 → 공개 범위이고, 모자란 칸도 그 차례로 나온다", async () => {
  assert.deepEqual(S.SECTIONS.map((s) => s.key), ["dataset", "model", "inference", "info", "visibility"])
  assert.deepEqual(S.SECTIONS.map((s) => s.title.split(" (")[0]), ["데이터셋", "모델 파일", "추론 정보", "모델 정보", "공개 범위"])
  assert.deepEqual(S.SECTION_SHORT, { dataset: "① 데이터셋", model: "② 모델 파일", inference: "③ 추론 정보", info: "④ 모델 정보", visibility: "⑤ 공개 범위" })
  const { check } = await render()
  const order = check.missing.map((m) => m.key)
  assert.equal(order[0], "dataset.file", "처음 모자란 칸은 데이터셋 파일")
  const at = (key) => order.indexOf(key)
  assert.ok(at("dataset.keywords") < at("model.file") && at("model.file") < at("model.title") && at("model.keywords") < at("pair.visibility"), order.join(" "))
  const states = S.sectionStates((await import(pathToFileURL(join(root, "lib/register/status-items.ts")).href)).statusOf({ path: null }, check))
  assert.equal(S.initialOpen(states), "dataset", "처음 열리는 단계는 데이터셋")
  const { html } = await render()
  assert.deepEqual([...html.matchAll(/data-step-section="(\w+)" data-step-open="(\w+)"/g)].filter((m) => m[2] === "true").map((m) => m[1]), ["dataset"])
})

test("기준 입력 · 기준 답 파일 칸은 접힌 「직접 올리기 (고급)」 안에 남고, 보이는 것은 한 줄이다 — 데이터셋이 없으면 안내, 있으면 앞 줄 수 · 입력 열 수", async () => {
  const model = new File(["x"], "m.cbm")
  const none = await render({ path: "files", modelFile: model })
  const line = (html, which) => text(html.match(new RegExp(`<p[^>]*data-reference-line="${which}"[^>]*>(.*?)</p>`))?.[1] ?? "")
  assert.match(line(none.html, "input"), /기준 입력 \(Reference input\).*: ① 데이터셋을 올리면 자동으로 채워져요/)
  assert.match(line(none.html, "answer"), /기준 답 \(Expected output\).*: 선택이에요 — 없어도 등록 · 추론은 되지만, 모델이 낸 값이 맞는지는 확인하지 않아요/)
  const details = (html) => html.match(/<details[^>]*data-direct-upload[^>]*>/)?.[0] ?? ""
  assert.ok(details(none.html), "직접 올리기 칸이 있다")
  assert.doesNotMatch(details(none.html), /\bopen=/, "접혀 있다")
  assert.match(text(none.html), /직접 올리기 \(고급\)/)
  assert.match(none.html, new RegExp(`<p id="register-${scope}-model-input" tabindex="-1"[^>]*data-reference-line="input"`), "접힌 동안 한 줄이 칸 id 를 갖는다 — 「이동 →」 가 닿는 자리")

  const withData = await render({ path: "files", modelFile: model, datasetFile: csv(["a,b,target", "1,2,3", "4,5,6"]) })
  assert.equal(withData.check.autoInput.rows, 1)
  assert.equal(withData.check.autoInput.columns, 2)
  assert.match(line(withData.html, "input"), /데이터셋 앞 1줄 · 입력 열 2개로 채웠어요/)

  const own = await render({ path: "files", modelFile: model, datasetFile: csv(["a,b,target", "1,2,3"]), inputFile: new File(["a,b\n1,2\n"], "mine.csv") })
  assert.equal(own.check.autoInput, null)
  assert.match(line(own.html, "input"), /직접 올린 파일\(mine\.csv\)을 써요/)
  assert.match(details(own.html), /\bopen=""/, "직접 올렸으면 펼쳐 둔다")

  const notCsv = await render({ path: "files", modelFile: model, datasetFile: new File(["x"], "train.parquet") })
  assert.match(line(notCsv.html, "input"), /데이터셋에서 채우지 못했어요/)
  assert.match(details(notCsv.html), /\bopen=""/, "자동으로 못 채우면 직접 올리는 길을 펼친다")

  const zipped = await render({ path: "zip", modelFile: new File(["x"], "a.zip") })
  assert.doesNotMatch(zipped.html, /data-reference-files/, "묶음(zip)을 올린 길에는 기준 입력 줄이 없다")
})

test("읽은 결과: 데이터셋을 올리면 행 수 · 열 수 · AAS 입력 열 · 맞히는 열이 한 덩이로 나오고, 어긋나면 무엇이 틀렸는지와 할 일이 나온다", async () => {
  assert.equal(datasetReadView(null, (await render()).reads, facts), null, "파일이 없으면 덩이가 없다")
  assert.deepEqual(datasetReadView(csv(["a"]), (await render()).reads, facts), { state: "reading" }, "아직 안 읽었으면 읽는 중")

  // 합성 AAS: 입력 a · b, 맞히는 열 y
  const input = (name) => ({ name, meaning: "", unit: "", range: "", index: null })
  const fake = (inputs, target = "y") => ({ ...facts, prefill: { ...facts.prefill, outputTarget: { ...facts.prefill.outputTarget, value: target }, outputNames: { ...facts.prefill.outputNames, value: [] } }, inputs: { items: inputs.map(input), ordered: false } })
  const view = async (file, f) => datasetReadView(file, await readFiles({ dataset: file, input: null, answer: null }, f), f)

  const good = await view(csv(["a,b,y", "1,2,3", "4,5,6"]), fake(["a", "b"]))
  assert.equal(good.state, "read")
  assert.equal(good.rows, "2행")
  assert.equal(good.columns, "3개")
  assert.equal(good.inputs, "AAS 입력 2개 중 2개 있어요")
  assert.equal(good.target, "〈y〉 열이 있어요")
  assert.deepEqual(good.lines.map((l) => l.tone), ["ok"])

  const lacking = await view(csv(["a,y", "1,3"]), fake(["a", "b", "c"]))
  assert.equal(lacking.inputs, "AAS 입력 3개 중 1개 있어요, 2개 없어요")
  const warn = lacking.lines.find((l) => l.tone === "warn")
  assert.match(warn.text, /데이터셋에 없는 AAS 입력 열: b · c\. 할 일:/)

  const noTarget = await view(csv(["a,b", "1,2"]), fake(["a", "b"]))
  assert.equal(noTarget.target, "〈y〉 열이 없어요")
  assert.match(noTarget.lines.find((l) => l.tone === "warn").text, /맞히는 열 〈y〉이 데이터셋에 없어요.*할 일: AAS 와 같은 데이터셋 파일을 올려 주세요/)

  // 12-23 사람: 글 대신 표 — 열마다 AAS 에서 맡은 일 · 데이터셋에 있나, 위에 한 줄 판정
  assert.deepEqual(good.verdict, { tone: "ok", title: "AAS 와 열이 맞아요", todo: null })
  assert.deepEqual(good.table, [{ name: "a", role: "input", found: true }, { name: "b", role: "input", found: true }, { name: "y", role: "target", found: true }])
  assert.equal(noTarget.verdict.tone, "fail")
  assert.equal(noTarget.verdict.title, "AAS 와 맞지 않는 열이 1개 있어요")
  assert.deepEqual(noTarget.table.filter((r) => !r.found), [{ name: "y", role: "target", found: false }])
  assert.deepEqual(lacking.table.filter((r) => !r.found).map((r) => r.name), ["b", "c"])
  assert.equal(lacking.verdict.title, "AAS 와 맞지 않는 열이 2개 있어요")
  const extraTable = (await view(csv(["a,b,z,y", "1,2,3,4"]), fake(["a", "b"]))).table
  assert.deepEqual(extraTable.find((r) => r.name === "z"), { name: "z", role: "extra", found: true }, "AAS 에 없는 열은 막지 않고 표에 「적혀 있지 않음」")

  const extra = await view(csv(["a,b,z,y", "1,2,3,4"]), fake(["a", "b"]))
  assert.match(extra.lines.find((l) => l.tone === "warn").text, /AAS 입력에 없는 열 1개\(z\)도 기준 입력에 함께 들어가요/)

  const noInputs = await view(csv(["a,b,y", "1,2,3"]), fake([]))
  assert.equal(noInputs.inputs, "AAS 에 입력 정의가 없어 맞댈 수 없어요")
  assert.ok(noInputs.lines.some((l) => l.tone === "info" && /맞댈 수 없어요/.test(l.text)))
  assert.ok(!noInputs.lines.some((l) => l.tone === "ok"), "맞대지 못했으면 괜찮다고 하지 않는다")

  const noAasTarget = await view(csv(["a,b", "1,2"]), fake(["a", "b"], ""))
  assert.equal(noAasTarget.target, "AAS 에 적혀 있지 않아요")

  const notCsv = await view(new File(["x"], "train.parquet"), fake(["a"]))
  assert.equal(notCsv.state, "unreadable")
  assert.match(notCsv.reason, /CSV/)

  const many = csv(["a,y", ...Array.from({ length: 150 }, (_, i) => `${i},1`)])
  assert.match((await view(many, fake(["a"]))).rows, /^150행$/, "맞히는 열이 있으면 읽은 범위 전체의 행 수")
})

test("읽은 결과는 ① 데이터셋 단계 안에 그려지고, 읽지 못한 파일은 빨간 한 줄로 까닭을 말한다", async () => {
  const ok = await render({ datasetFile: csv(["a,b,target", "1,2,3"]) })
  const dataset = ok.html.slice(ok.html.indexOf('data-step-section="dataset"'), ok.html.indexOf('data-step-section="model"'))
  assert.match(dataset, /data-dataset-read="read"/)
  assert.match(text(dataset), /읽은 결과 \(Read result\)/)
  assert.match(text(dataset), /행 수 \(Rows\) 1행/)
  assert.match(text(dataset), /맞히는 열 \(Target\)/)
  // 모델 파일 하나로 올리는 길에서는 CSV 가 필요하니 빨간 안내(칸도 오류)
  const bad = await render({ path: "files", modelFile: new File(["x"], "m.cbm"), datasetFile: new File(["x"], "train.parquet") })
  assert.match(bad.html, /data-dataset-read="unreadable"/)
  assert.match(bad.html, /<p data-dataset-unreadable="true" role="alert"[^>]*>.*CSV/)
  const slot = (html) => html.match(/data-file-state="(\w+)"/)?.[1]
  assert.equal(slot(bad.html), "error", "칸도 오류")
  // 모델 파일이 아직 없거나 묶음 길이면 CSV 가 꼭 필요한지 모르니 칸은 확인됨이고 안내는 빨갛지 않다 — 칸의 ✓ 와 빨간 안내가 함께 나오지 않는다
  const early = await render({ datasetFile: new File(["x"], "train.parquet") })
  assert.equal(slot(early.html), "ok")
  assert.match(early.html, /<p data-dataset-unreadable="info"[^>]*>/)
  assert.doesNotMatch(early.html, /data-dataset-unreadable="true"/)
  assert.match(text(early.html), /묶음\(zip\)으로 올릴 때는 필요 없어요/)
  const zipped = await render({ path: "zip", modelFile: new File(["x"], "a.zip"), datasetFile: new File(["x"], "train.parquet") })
  assert.doesNotMatch(zipped.html, /data-dataset-unreadable="true"/)
  assert.doesNotMatch((await render()).html, /data-dataset-read/, "파일이 없으면 덩이가 없다")
})

test("단계마다 머리 아래 세 줄: 올리는 것 · 올리면 · 다음 — 한 줄에 하나씩 짧게(12-23 사람)", async () => {
  const { html } = await render()
  const guides = [...html.matchAll(/data-step-section="(\w+)".*?<dl data-step-guide="true"[^>]*>(.*?)<\/dl>/g)].map((m) => [m[1], m[2]])
  assert.deepEqual(guides.map(([k]) => k), ["dataset", "model", "inference", "info", "visibility"])
  assert.deepEqual(S.STEP_GUIDE.dataset, [["올리는 것", "학습 · 시험에 쓴 데이터(CSV)"], ["올리면", "열을 읽어 AAS 입력 · 출력과 맞대 봐요"], ["다음", "② 모델 파일"]])
  for (const [key, body] of guides) {
    const pairs = [...body.matchAll(/<dt[^>]*>(.*?)<\/dt><dd[^>]*>(.*?)<\/dd>/g)].map((m) => [m[1], m[2]])
    assert.deepEqual(pairs, S.STEP_GUIDE[key].map(([l, t]) => [l, t]), key)
    assert.equal(pairs.length, 3, `${key} 세 줄`)
    for (const [, t] of pairs) assert.ok(t.length <= 30, `${key} 한 줄이 짧다: ${t}`)
  }
  assert.deepEqual(S.STEP_GUIDE.model.at(-1), ["다음", "③ 추론 정보"])
  assert.deepEqual(S.STEP_GUIDE.visibility.at(-1), ["다음", "등록 내용 확인"])
  assert.doesNotMatch(JSON.stringify(S.STEP_GUIDE.model), /\.txt|\.json/, "확장자 나열 없음")
})
