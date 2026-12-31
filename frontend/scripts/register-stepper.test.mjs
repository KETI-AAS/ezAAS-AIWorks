// 등록 2단계 세로 단계(열림 · 접힘 · 다음) · 검수 단계 · 패키지 구성 · 추론 정보 카드 · 남은 입력 항목. 합성 입력만 쓴다.  node --test scripts/register-stepper.test.mjs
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
const { ReviewSteps } = await load("components/works/register-input/review-steps.tsx")
const { PackagePanel } = await load("components/works/register-input/package-panel.tsx")
const { RemainingPanel } = await load("components/works/register-input/status-panel.tsx")
const { sample } = await load("lib/data-source/sample.ts")
const { statusOf } = await load("lib/register/status-items.ts")
const S = await load("lib/register/step-sections.ts")
const R = await load("lib/register/model-review.ts")
const P = await load("lib/register/package-view.ts")
const C = await load("lib/register/inference-card.ts")
const { readZip } = await load("lib/register/bundle/zip-top.ts")
const M = await load("lib/register/model-match.ts")
const { truthOfFacts } = await load("lib/register/input-truth.ts")
// 지어낸 AAS 값으로 맞댄 표를 만든다(입력 정의 · 문제 유형 없음, 프레임워크 칸만 tool)
const matchOf = (review, fileName, tool) => {
  const f = { prefill: { problem: { value: "" }, outputTarget: { value: "" }, outputNames: { value: [] } }, inputs: { items: [], ordered: false }, tool }
  return M.buildMatch({ fileName, got: review.facts, facts: f, chosenProblem: "", truth: truthOfFacts(f, null, null), modelInputs: null, datasetColumns: null })
}
const { storeZip } = await load("lib/register/bundle/store-zip.ts")

const query = (q) => ({ q, includeDeleted: false, limit: 50, offset: 0 })
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
const count = (html, pattern) => (html.match(pattern) ?? []).length

async function pickedOf(q) {
  const [item] = (await sample.hubItems(query(q))).data.items
  return { item, environment: (await sample.hubEnvironment(item.instance_key)).data.environment }
}
const picked = await pickedOf("sample-tabular-molding")
const facts = aasFactsOf(picked.environment)

async function state(change = {}, from = picked) {
  const f = aasFactsOf(from.environment)
  const draft = { ...newDraft(f), ...change }
  const reads = await readFiles({ dataset: draft.datasetFile, input: draft.inputFile, answer: draft.answerFile }, f)
  const check = checkDraft(draft, from.environment, f, reads)
  return { draft, f, check, scope: from.item.instance_key }
}
async function render(change = {}, from = picked, extra = {}) {
  const { draft, f, check, scope } = await state(change, from)
  return renderToStaticMarkup(React.createElement(AssetInputView, { scope, draft, facts: f, check, showError: () => false, onTouch: () => {}, onChange: () => {}, onNext: () => {}, ...extra }))
}
const openOf = (html) => Object.fromEntries([...html.matchAll(/data-step-section="(\w+)" data-step-open="(\w+)" data-step-done="(\w+)"/g)].map((m) => [m[1], { open: m[2] === "true", done: m[3] === "true" }]))

const words = { title: "시험", task: "Regression", summary: "시험 개요", keywords: ["검사", "공정", "센서"] }
const full = { path: "files", modelFile: new File(["x"], "m.cbm"), datasetFile: new File(["a,b,target\n1,2,3\n"], "train.csv"), model: words, dataset: words, visibility: "공개" }

test("처음 열림 · 접힘: 이미 된 단계는 접히고 처음으로 덜 된 단계 하나만 열린다 — 접혀도 칸은 그대로 있다", async () => {
  const empty = openOf(await render())
  assert.deepEqual(Object.entries(empty).filter(([, v]) => v.open).map(([k]) => k), ["dataset"], "데이터셋부터")
  assert.equal(empty.inference.done, true, "AAS 가 채운 추론 정보는 처음부터 완료")
  assert.equal(empty.inference.open, false)

  const noTitle = openOf(await render({ ...full, model: { ...words, title: "" } }))
  assert.deepEqual(Object.entries(noTitle).filter(([, v]) => v.open).map(([k]) => k), ["info"])
  assert.deepEqual(Object.entries(noTitle).filter(([, v]) => v.done).map(([k]) => k), ["dataset", "model", "inference", "visibility"])

  const all = openOf(await render(full))
  assert.ok(Object.values(all).every((v) => v.done && !v.open), "다 됐으면 모두 접힌다")

  const html = await render(full)
  for (const key of ["register-7-model-title", "register-7-dataset-file", "register-7-pair-visibility"]) assert.ok(html.includes(`id="${key.replace("7", String(picked.item.instance_key))}"`), `${key} 는 접혀도 DOM 에 있다`)
  assert.match(html, /<div id="[^"]*-step-info-body" hidden="">/)
  assert.doesNotMatch(html, /<section[^>]*data-step-section/, "맨 끝 칸이 마지막 section 뒤에 오는 짜임을 지킨다")

  const back = openOf(await render(full, picked, { focus: "dataset.title" }))
  assert.deepEqual(Object.entries(back).filter(([, v]) => v.open).map(([k]) => k), ["dataset"], "고치러 가기로 온 칸의 단계가 열린다")
})

test("「다음」: 지금 단계 뒤에서 덜 된 단계로, 없으면 앞에서, 다 됐으면 접기만", async () => {
  const states = async (change) => {
    const { draft, check } = await state(change)
    return S.sectionStates(statusOf(draft, check))
  }
  const base = { ...full, model: { ...words, title: "" } }
  assert.equal(S.nextIncomplete(await states(base), "model"), "info")
  assert.equal(S.nextIncomplete(await states({ ...base, visibility: "" }), "info"), "visibility")
  assert.equal(S.nextIncomplete(await states({ ...base, visibility: "" }), "visibility"), "info", "뒤가 없으면 앞에서")
  assert.equal(S.nextIncomplete(await states(full), "info"), null)
  assert.equal(S.initialOpen(await states(full)), null)
  // 단계마다 「다음」 이 있고 맨 끝 단계만 자기 끝 단추(등록 내용 확인)를 쓴다
  const html = await render()
  assert.equal(count(html, /data-step-next/g), 4)
  assert.equal(count(html, /다음: 등록 내용 확인하기/g), 1, "안 끝났으면 단추는 맨 끝 단계의 것 하나(오른쪽 판 · 위 줄의 단추는 다 됐을 때만)")
})

test("접힌 단계의 한 줄 요약은 초안의 값으로 만든다", async () => {
  const summary = async (key, change) => {
    const { draft, f, check } = await state(change)
    return S.summaryOf(key, draft, check, f)
  }
  assert.equal(await summary("model", full), "m.cbm · CatBoost")
  assert.equal(await summary("model", { path: "zip", modelFile: new File(["x"], "pack.zip") }), "pack.zip · 묶음(zip)")
  assert.equal(await summary("model", {}), "아직 올린 파일이 없어요")
  assert.equal(await summary("inference", full), "정형 데이터 · 회귀 · 타깃 target")
  assert.equal(await summary("info", full), "시험 · 키워드 3개")
  assert.equal(await summary("info", {}), "아직 입력하지 않았어요")
  assert.equal(await summary("dataset", full), "train.csv · 표형 데이터")
  assert.equal(await summary("visibility", full), "공개")
  assert.equal(await summary("visibility", {}), "아직 고르지 않았어요")
  const seen = text(await render(full))
  for (const line of ["m.cbm · CatBoost", "시험 · 키워드 3개", "train.csv · 표형 데이터"]) assert.ok(seen.includes(line), line)
  assert.equal(count(await render(full), /data-step-summary/g), 5, "접힌 다섯 단계에 모두 요약")
  assert.equal(count(await render(), /data-step-summary/g), 4, "열린 단계에는 요약이 없다")
})

const zipFile = async (entries, name = "pack.zip") => new File([await storeZip(entries.map(([n, c]) => ({ name: n, data: new Blob([c]) })))], name)
const madeUp = () => zipFile([
  ["entry.py", "print('x')\n"],
  ["requirements.txt", "numpy\n"],
  ["meta.json", JSON.stringify({ name: "demo", list: [1, 2] })],
  ["model/model.cbm", "m"],
  ["reference/input.json", "[]"],
  ["reference/output.json", "[]"],
  ["__MACOSX/x", "junk"],
])

test("검수 중 단계: 열기 → 목록 → 읽기가 실제로 차례로 진행되어 ✓ 에 닿는다(zip)", async () => {
  const seen = []
  const done = await R.reviewModelFile(await madeUp(), (steps) => seen.push(steps.map((s) => `${s.key}:${s.state}`).join(" ")))
  assert.equal(seen[0], "open:run list:wait read:wait match:wait")
  assert.ok(seen.includes("open:ok list:run read:wait match:wait"), "목록을 읽는 동안 진행 중")
  assert.ok(seen.includes("open:ok list:ok read:run match:wait"))
  assert.equal(done.steps.find((s) => s.key === "list").note, "파일 6개", "묶는 도구 항목은 센 것에서 뺀다")
  assert.equal(done.steps.find((s) => s.key === "read").note, "CatBoost · meta.json 읽음", "meta.json 을 실제로 풀어 JSON 으로 읽는다")
  const brokenMeta = await R.reviewModelFile(await zipFile([["entry.py", "x"], ["meta.json", "{not json"], ["model/m.cbm", "m"]]), () => {})
  assert.equal(brokenMeta.steps.find((s) => s.key === "read").state, "warn")
  assert.equal(R.applyMatch(brokenMeta.steps, matchOf(brokenMeta, "x.zip", "CatBoost"), false).at(-1).state, "info", "meta 가 깨져도 대조는 계속한다 — 맞댄 것이 파일 꼴뿐이라 완료가 아니라 참고")
  assert.equal(done.facts.kind, "zip")
  assert.equal(done.items.length, 7)
  const final = R.applyMatch(done.steps, matchOf(done, "pack.zip", "CatBoost"), false)
  assert.deepEqual(final.map((s) => s.state), ["ok", "ok", "ok", "info"], "안을 읽고 맞댄 것이 없으면 마지막 걸음은 완료가 아니라 참고")
  assert.deepEqual(R.applyMatch(done.steps, matchOf(done, "pack.zip", "CatBoost"), true).at(-1).state, "run")
  assert.equal(R.applyMatch(done.steps, matchOf(done, "pack.zip", "LightGBM"), false).at(-1).state, "warn", "값이 다른 것은 ✕ 가 아니라 알림")
})

test("검수 중 단계: 읽지 못하는 파일은 그 걸음이 ✕ 가 되고 뒤는 건너뛴다", async () => {
  const bad = await R.reviewModelFile(new File(["zip 이 아님"], "x.zip"), () => {})
  assert.deepEqual(bad.steps.map((s) => s.state), ["ok", "fail", "skip", "skip"])
  assert.match(bad.steps[1].note, /zip 으로 읽히지 않아요/)
  assert.deepEqual(R.applyMatch(bad.steps, null, false).map((s) => s.state), ["ok", "fail", "skip", "skip"], "막힌 뒤에는 대조하지 않는다")
  const notModel = await R.reviewModelFile(new File(["그냥 메모\n"], "notes.txt"), () => {})
  assert.deepEqual(notModel.steps.map((s) => `${s.key}:${s.state}`), ["open:ok", "read:fail", "match:skip"], "zip 이 아니면 목록 걸음이 없다")
  const empty = await R.reviewModelFile(new File([], "m.cbm"), () => {})
  assert.deepEqual(empty.steps.map((s) => s.state), ["fail", "skip", "skip"])
  // 그려진 모양: ✓ · ✕ · 건너뜀이 줄마다 달린다
  const html = renderToStaticMarkup(React.createElement(ReviewSteps, { steps: bad.steps, reading: false }))
  assert.deepEqual([...html.matchAll(/data-step-state="(\w+)"/g)].map((m) => m[1]), ["ok", "fail", "skip", "skip"])
  assert.match(text(html), /검수 결과.*파일 열기.*파일 목록 읽기.*zip 으로 읽히지 않아요/)
  assert.match(text(renderToStaticMarkup(React.createElement(ReviewSteps, { steps: R.initialSteps("a.zip"), reading: true }))), /검수 중/)
})

test("패키지 구성: 합성 zip 의 트리에 역할 칩이 붙고 묶는 도구 항목은 없다", async () => {
  const file = await madeUp()
  const items = await readZip(file)
  const tree = P.buildTree(items)
  assert.deepEqual(tree.map((n) => n.name), ["model", "reference", "entry.py", "meta.json", "requirements.txt"], "폴더가 먼저, 이름 순 · __MACOSX 없음")
  const roleOf = (path) => P.flatFiles(tree).find((n) => n.path === path)?.role ?? tree.find((n) => n.path === path)?.role ?? null
  assert.deepEqual(["entry.py", "requirements.txt", "meta.json", "model", "reference", "reference/input.json", "reference/output.json", "model/model.cbm"].map(roleOf), ["실행 진입점", "의존성", "메타데이터", "모델 파일", "기준 입력 · 답", "기준 입력", "기준 답", null])
  const html = renderToStaticMarkup(React.createElement(PackagePanel, { scope: 1, file, items }))
  assert.equal(count(html, /data-role-chip/g), 7)
  for (const w of ["패키지 구성 (Package contents)", "접기", "실행 진입점", "의존성", "메타데이터", "모델 파일", "기준 입력 · 답"]) assert.ok(text(html).includes(w), w)
  assert.doesNotMatch(html, /__MACOSX/)
  assert.equal(P.defaultPick(tree), "meta.json")
})

test("미리보기: JSON 은 들여써 보이고, 64 KB 를 넘거나 글이 아니면 「미리보기 없음 (크기 · 형식)」", async () => {
  const edge = "a".repeat(P.PREVIEW_MAX)
  const file = await zipFile([
    ["meta.json", '{"a":1,"b":[1,2]}'],
    ["entry.py", "print('x')\n"],
    ["edge.txt", edge],
    ["big.txt", edge + "b"],
    ["model/model.bin", "abc"],
    ["bin.json", "{\u0000}"],
    ["broken.json", "{not json"],
  ])
  const items = await readZip(file)
  const preview = (name) => P.previewEntry(file, items.find((i) => i.name === name))
  assert.deepEqual(await preview("meta.json"), { kind: "text", text: '{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}', json: true })
  assert.deepEqual(await preview("entry.py"), { kind: "text", text: "print('x')\n", json: false })
  assert.equal((await preview("edge.txt")).kind, "text", "64 KB 딱 맞으면 보인다")
  assert.deepEqual(await preview("big.txt"), { kind: "none", reason: "미리보기 없음 (66 KB · .txt)" })
  assert.deepEqual(await preview("model/model.bin"), { kind: "none", reason: "미리보기 없음 (1 KB · .bin)" })
  assert.equal((await preview("bin.json")).kind, "none", "글이 아닌 바이트")
  assert.deepEqual(await preview("broken.json"), { kind: "text", text: "{not json", json: false }, "깨진 JSON 은 그대로")
})

test("추론 정보 단계: AAS 에 있으면 초록 카드에 네 칸 · 없으면 빨간 카드 + 없는 항목 칩 · 화면에서 풀 막힘은 중립 카드, Model Hub 로 보내는 말 · 링크는 없다", async () => {
  const ok = await render(full)
  const section = ok.slice(ok.indexOf('data-step-section="inference"'), ok.indexOf('data-step-section="info"'))
  assert.match(section, /data-inference-card="ok"/)
  assert.match(text(section), /AAS 추론 정보를 불러왔어요/)
  for (const label of ["모달리티 (Modality)", "문제 유형 (Problem type)", "타깃 열 (Target)", "출력 이름 (Output)"]) assert.ok(text(section).includes(label), label)
  assert.doesNotMatch(text(ok), /\bNull\b|\bnull\b/)

  const weld = await pickedOf("weld-qc-bundle")
  const bad = await render({}, weld)
  const block = bad.slice(bad.indexOf('data-step-section="inference"'), bad.indexOf('data-step-section="info"'))
  assert.match(block, /data-inference-card="missing"/)
  assert.match(text(block), /등록 불가 · AAS 추론 정보 누락/)
  assert.deepEqual([...block.matchAll(/data-missing-chip[^>]*>([^<]+)</g)].map((m) => m[1]), ["모달리티", "타깃 열", "출력 이름"])
  assert.match(text(block), /이 항목의 AAS에는 추론에 필요한 정보\(모달리티 · 타깃 열 · 출력 이름\)가 적혀 있지 않아요\. AI Works에서 쓸 값으로 등록하는 기능이 아직 준비 중이라, 지금은 이 항목을 등록할 수 없어요\./)

  const pending = await render({ ...full, datasetFile: null, problem: "classification" })
  assert.match(pending, /data-inference-card="pending"/)
  assert.match(text(pending), /추론 정보를 더 정해 주세요 .*분류 모델이에요\. 분류 값을 읽을 데이터셋 파일\(CSV\)을 올려 주세요\./)
  assert.doesNotMatch(pending, /data-missing-chip/)

  // 12-17 사람: 가져온 AAS 는 AI Works 의 것 — Model Hub 에서 고치라는 말도, 거기로 가는 링크 · 단추도 없다.
  for (const html of [await render(), ok, bad, pending]) {
    assert.doesNotMatch(text(html), /Model Hub에서|Model Hub 에서|모델 허브에서/)
    assert.doesNotMatch(html, /<a[\s>]|href=/)
    assert.doesNotMatch(html, /<button[^>]*>[^<]*(Model Hub|모델 허브)/)
  }
})

test("추론 정보 세 칸은 AAS 값으로 채운 입력 칸이고 「아직 등록에 반영되지 않아요」 가 붙는다 — 고치면 AAS 원래 값이 아래에 보이고 막힘 판정은 그대로", async () => {
  const scope = picked.item.instance_key
  const id = (key) => `register-${scope}-model-inference-${key}`
  const input = (html, key) => html.match(new RegExp(`<input[^>]*\\sid="${id(key)}"[^>]*>`))?.[0] ?? ""
  const html = await render(full)
  assert.deepEqual(["modality", "target", "outputNames"].map((k) => input(html, k).match(/\svalue="([^"]*)"/)?.[1]), ["정형 데이터", "target", "predicted"])
  for (const k of ["modality", "target", "outputNames"]) assert.doesNotMatch(input(html, k), /disabled|readOnly/)
  assert.equal(count(html, /data-not-applied/g), 3)
  assert.equal(count(text(html), /아직 등록에 반영되지 않아요/g), 3)
  assert.equal(count(html, /aria-label="반영 안내"/g), 3)
  assert.equal(count(html, /입력한 값은 AI Works 에서 쓸 값으로 저장될 거예요\. AAS 는 바꾸지 않아요\. 저장하는 기능을 준비 중이라 지금은 가져온 AAS 값으로 등록돼요\./g), 3, "풍선 안내는 눌러 볼 때만 뜨고, 화면 읽기용 숨은 글이 칸마다 하나")
  assert.equal(count(html, /data-aas-original/g), 0, "안 고쳤으면 원래 값 줄이 없다")

  const edited = await render({ ...full, inferenceEdit: { modality: null, target: "y2", outputNames: "" } })
  assert.equal(input(edited, "target").match(/\svalue="([^"]*)"/)?.[1], "y2")
  assert.equal(input(edited, "outputNames").match(/\svalue="([^"]*)"/)?.[1], "", "지운 값은 지운 채로")
  assert.deepEqual([...edited.matchAll(/data-aas-original[^>]*>([^<]*(?:<!-- -->[^<]*)*)</g)].map((m) => m[1].replace(/<!-- -->/g, "")), ["AAS: target", "AAS: predicted"])
  assert.match(text(edited), /직접 고쳤어요\. AAS에는 target로 적혀 있어요\./)

  const a = await state(full)
  const b = await state({ ...full, inferenceEdit: { modality: "x", target: "y2", outputNames: "z" } })
  assert.deepEqual(b.check.missing, a.check.missing)
  assert.deepEqual(b.check.inference, a.check.inference, "아직 등록 판정은 AAS 값으로 한다")
})

test("남은 입력 항목: 안 된 줄만 · 줄마다 이름 · 도움말 · 「이동 →」 · 이동은 그 칸이 있는 단계로", async () => {
  const { draft, check } = await state({ ...full, visibility: "", model: { ...words, title: "" } })
  const rows = S.remainingRows(statusOf(draft, check))
  assert.deepEqual(rows.map((r) => [r.section, r.label]), [["info", "제목"], ["visibility", "공개 범위"]])
  assert.deepEqual(rows.map((r) => S.sectionOfKey(r.jump[0])), ["info", "visibility"])
  assert.equal(rows[0].help, "제목을 입력해 주세요.", "풀이가 없는 줄은 까닭을 말한다")
  assert.match(rows[1].help, /다른 사람에게 보일지 정해요\./, "풀이가 있는 줄은 그 첫 문장")
  const html = renderToStaticMarkup(React.createElement(RemainingPanel, { status: statusOf(draft, check), attempted: false, onGo: () => {}, onNext: () => {} }))
  assert.equal(count(html, /data-remaining-row/g), 2)
  assert.equal(count(text(html), /이동 →/g), 2)
  assert.match(text(html), /필수 12\/14 완료/)
  assert.doesNotMatch(html, /다음: 등록 내용 확인하기/, "남았으면 다음 단추는 단계 끝에만")
  // 칸이 속한 단계: 모든 칸 열쇠가 한 단계를 가진다
  const keys = ["model.path", "model.file", "model.input", "model.answer", "model.inference", "model.title", "model.task", "model.summary", "model.keywords", "dataset.file", "dataset.title", "dataset.category", "dataset.task", "dataset.summary", "dataset.keywords", "pair.visibility"]
  assert.deepEqual(keys.map(S.sectionOfKey), ["model", "model", "model", "model", "inference", "info", "info", "info", "info", "dataset", "dataset", "dataset", "dataset", "dataset", "dataset", "visibility"])

  const done = await state(full)
  const doneHtml = renderToStaticMarkup(React.createElement(RemainingPanel, { status: statusOf(done.draft, done.check), attempted: false, onGo: () => {}, onNext: () => {} }))
  assert.match(text(doneHtml), /모든 필수 항목을 채웠어요/)
  assert.equal(count(doneHtml, /data-remaining-row/g), 0)
  assert.match(doneHtml, /<button[^>]*>다음: 등록 내용 확인하기/)
  assert.doesNotMatch(doneHtml, /aria-disabled="true"/)
})
