// 등록 2단계 「자산 정보 입력」 그리기와 3 · 4단계로 넘기는 값. 의존 없음:  node --test scripts/register-input.test.mjs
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
const { aasFactsOf, checkDraft, newDraft, NO_READS, readFiles } = await load("lib/register/draft.ts")
const { AssetInputView } = await load("components/works/register-form.tsx")
const { sample } = await load("lib/data-source/sample.ts")

const query = (q) => ({ q, includeDeleted: false, limit: 50, offset: 0 })
const none = () => {}
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
const count = (html, pattern) => (html.match(pattern) ?? []).length

async function pickedOf(q) {
  const [item] = (await sample.hubItems(query(q))).data.items
  return { item, environment: (await sample.hubEnvironment(item.instance_key)).data.environment }
}
const picked = await pickedOf("sample-tabular-molding")
const facts = aasFactsOf(picked.environment)

async function render(change = {}, from = picked) {
  const f = aasFactsOf(from.environment)
  const draft = { ...newDraft(f), ...change }
  const reads = await readFiles({ dataset: draft.datasetFile, input: draft.inputFile, answer: draft.answerFile }, f)
  const check = checkDraft(draft, from.environment, f, reads)
  return renderToStaticMarkup(React.createElement(AssetInputView, { scope: from.item.instance_key, draft, facts: f, check, showError: () => true, onTouch: none, onChange: none, onNext: none }))
}

const words = { title: "시험", task: "Regression", summary: "시험 개요", keywords: ["검사"] }
const csv = new File(["a,b,target\n1,2,3\n"], "train.csv")
const full = { path: "files", modelFile: new File(["x"], "m.cbm"), datasetFile: csv, model: words, dataset: words, visibility: "공개" }
const nextOff = (html) => /<button[^>]*aria-disabled="true"[^>]*>다음: 등록 내용 확인하기/.test(html)

test("2단계에는 숫자 띠 · 진행 막대 · 작성 현황 패널이 없다", async () => {
  for (const html of [await render(), await render(full)]) {
    assert.doesNotMatch(html, /role="progressbar"|<aside/)
    assert.doesNotMatch(text(html), /작성 현황|개 완료|개 남음|모두 채웠어요|\d+\s*\/\s*\d+/)
  }
})

test("공개 범위는 맨 끝 한 번이고, 처음은 「고르지 않음」 이며, 고르기 전에는 「다음」 이 막힌다", async () => {
  const html = await render({ ...full, visibility: "" })
  assert.equal(count(html, /data-visibility-field/g), 1)
  assert.equal(count(html, /value="공개"/g), 1)
  assert.equal(count(html, /value="비공개"/g), 1)
  assert.ok(html.indexOf("data-visibility-field") > html.lastIndexOf("</section>"))
  assert.equal(newDraft(facts).visibility, "")
  assert.match(text(html), /공개할지 비공개로 둘지 골라 주세요\./)
  assert.equal(nextOff(html), true)
  assert.equal(nextOff(await render(full)), false)
})

test("값 칸마다 출처 줄이 하나씩 있고, AAS 값 · 데이터셋 파일 · 직접 입력이 갈린다", async () => {
  const html = await render(full)
  assert.equal(count(html, /data-value-field/g), count(html, /data-source-line/g))
  assert.equal(count(html, /data-source-line/g), 16)
  const seen = text(html)
  for (const line of ["Model Hub에는 정형 데이터로 적혀 있어요.", "Model Hub에는 target로 적혀 있어요.", "Model Hub에는 predicted로 적혀 있어요.", "Model Hub에는 회귀로 적혀 있어요.", "Model Hub에는 3.11로 적혀 있어요.", "Model Hub에는 Regression로 적혀 있어요.", "데이터셋 파일에서 읽었어요.", "직접 입력했어요."]) assert.ok(seen.includes(line), line)
  assert.match(text(await render({ ...full, model: { ...words, task: "OCR" } })), /직접 고쳤어요\. Model Hub에는 Regression로 적혀 있어요\./)
})

test("칸 이름은 한국어 + 영어 병기고, 파일 칸에는 「왜 주나」 한 줄이 있다", async () => {
  const seen = text(await render(full))
  for (const name of ["모델 파일 (Model)", "기준 입력 (Input)", "기준 답 (Expected output)", "모달리티 (Modality)", "타깃 열 (Target)", "출력 이름 (Output)", "문제 유형 (Problem type)", "제목 (Title)", "태스크 (Task)", "개요 (Summary)", "키워드 (Keywords)", "파이썬 버전 (Python)", "바탕 모델 (Base model)", "데이터셋 파일 (Dataset)", "데이터셋 이름 (Dataset name)", "데이터 카테고리 (Category)", "세부 유형 (Subtype)", "AI 페어 공개 범위 (Visibility)"]) assert.ok(seen.includes(name), name)
  for (const why of [/AI 엔진이 이 파일로 답해요/, /한 번 띄워 이 입력을 넣어 봐요/, /맞대 봐요/, /첫 줄에서 만들어요/]) assert.match(seen, why)
  assert.match(seen, /없음 — 처음부터/)
})

test("파일 칸 세 상태: 빔 · 확인됨 · 오류. 올리는 방법을 고르기 전에는 모델 파일 칸이 없다", async () => {
  const states = (html) => [...html.matchAll(/data-file-state="(\w+)"/g)].map((m) => m[1])
  assert.deepEqual(states(await render()), ["empty"])
  assert.deepEqual(states(await render({ path: "zip" })), ["empty", "empty"])
  assert.deepEqual(states(await render(full)), ["ok", "ok", "empty", "ok"])
  const wrong = await render({ ...full, modelFile: new File(["x"], "weights.safetensors"), datasetFile: new File(["a,b\n1,2\n"], "no-target.csv") })
  assert.equal(states(wrong)[0], "error")
  assert.equal(states(wrong).at(-1), "error")
  assert.match(text(await render({ path: "zip", droppedFile: "m.cbm" })), /올리는 방법을 바꿔서 고른 파일\( ?m\.cbm ?\)을 비웠어요\./)
})

test("「이 항목으로 계속」 이 켜지는 견본 항목은 견본 줄을 거치지 않고 고른 그대로 2단계가 그려진다", async () => {
  const { blockReason } = await load("lib/works/hub-pick.ts")
  let continuable = 0
  for (const item of (await sample.hubItems(query(""))).data.items) {
    if (blockReason(item)) continue
    const from = { item, environment: (await sample.hubEnvironment(item.instance_key)).data.environment }
    const seen = text(await render({}, from))
    assert.match(seen, /모델 정보.*올리는 방법.*추론 정보.*데이터셋 정보.*AI 페어 공개 범위/, item.name)
    continuable += 1
  }
  assert.equal(continuable, 2)
})

test("3 · 4단계로 넘길 때 공개 범위 한 값이 모델 · 데이터셋 두 자리에 들어가고, 가짜 검증이 끝까지 간다", async () => {
  const { handoffOf, nextBeat } = await load("lib/works/register-handoff.ts")
  const data = (await sample.hub()).data
  const draft = { ...newDraft(facts), ...full, visibility: "비공개" }
  const run = handoffOf(picked, draft, "표형 데이터", data)
  assert.equal(run.state.phase, "review")
  assert.equal(run.state.model.visibility, "비공개")
  assert.equal(run.state.dataset.visibility, "비공개")
  assert.equal(run.state.dataCategory, "표형 데이터")
  assert.deepEqual(run.state.files, { model: { name: "m.cbm", size: 1 }, dataset: { name: "train.csv", size: csv.size } })

  const until = (from) => {
    let state = from.state
    for (let i = 0; i < 20 && (state.phase === "registering" || state.phase === "validating"); i++) state = nextBeat({ ...from, state })
    return state.phase
  }
  assert.equal(until({ ...run, state: { ...run.state, phase: "registering" } }), "passed")

  // 실패 시연은 같은 이름의 견본 줄이 있는 항목에서만 얹힌다
  const weld = handoffOf(await pickedOf("weld-qc-bundle"), draft, "이미지 데이터", data)
  assert.ok(weld.instance.failure.mismatches.length > 0)
  assert.equal(until({ ...weld, state: { ...weld.state, phase: "registering", outcome: "fail" } }), "failed")
  assert.equal(run.instance.failure.mismatches, undefined)
})

test("「다음」 이 안 되는 까닭은 누르기 전에도 한 줄로 보인다 — 추론 정보가 없는 항목이면 그 까닭부터", async () => {
  const blocker = (html) => html.match(/<p[^>]*data-next-blocker[^>]*>(.*?)<\/p>/)?.[1].replace(/<!-- -->/g, "")
  const quiet = async (change, from = picked) => {
    const f = aasFactsOf(from.environment)
    const draft = { ...newDraft(f), ...change }
    const reads = await readFiles({ dataset: draft.datasetFile, input: draft.inputFile, answer: draft.answerFile }, f)
    const check = checkDraft(draft, from.environment, f, reads)
    return blocker(renderToStaticMarkup(React.createElement(AssetInputView, { scope: 1, draft, facts: f, check, showError: () => false, onTouch: none, onChange: none, onNext: none })))
  }
  const weld = await pickedOf("weld-qc-bundle")
  const why = "아직 다음으로 갈 수 없어요. 이 Model Hub 항목에는 추론에 필요한 정보(모달리티 · 타깃 열 · 출력 이름)가 적혀 있지 않아 등록할 수 없어요. Model Hub에 적은 뒤 다시 골라 주세요."
  assert.equal(await quiet({}, weld), why)
  assert.equal(await quiet({ ...full, path: "zip", modelFile: new File(["x"], "a.zip"), category: "이미지 데이터" }, weld), why)
  assert.equal(await quiet({}), "아직 다음으로 갈 수 없어요. 올리는 방법을 골라 주세요.")
  assert.equal(await quiet({ ...full, visibility: "" }), "아직 다음으로 갈 수 없어요. 공개할지 비공개로 둘지 골라 주세요.")
  assert.equal(await quiet({ ...full, datasetFile: null, problem: "classification" }), "아직 다음으로 갈 수 없어요. 분류 모델이에요. 분류 값을 읽을 데이터셋 파일(CSV)을 올려 주세요.")
  assert.equal(await quiet(full), undefined)
  const many = new File(["a,b,target\n" + Array.from({ length: 300 }, (_, i) => `1,2,${i}`).join("\n") + "\n"], "many.csv")
  assert.equal(await quiet({ ...full, datasetFile: many, problem: "classification" }), "아직 다음으로 갈 수 없어요. 타깃 열의 값이 너무 많아 분류 값으로 읽지 못했어요. 문제 유형이 회귀인지 확인해 주세요.")
})

test("문제 유형은 AAS 로 미리 채워지고 사람이 고친다. 태스크와 다르면 두 칸 아래 같은 알림, 막지 않는다", async () => {
  const notices = (html) => [...html.matchAll(/<p[^>]*data-task-mismatch[^>]*>(.*?)<\/p>/g)].map((m) => m[1])
  const same = await render(full)
  assert.match(same, /<option value="regression"[^>]*selected=""/)
  assert.deepEqual(notices(same), [])

  const labelled = new File(["a,b,target\n1,2,0\n3,4,1\n"], "train.csv")
  const changed = { ...full, datasetFile: labelled, problem: "classification" }
  const html = await render(changed)
  assert.match(html, /<option value="classification"[^>]*selected=""/)
  assert.match(text(html), /직접 고쳤어요\. Model Hub에는 회귀로 적혀 있어요\./)
  const line = "고른 태스크는 Regression, 문제 유형은 분류예요. 서로 달라요 — 이대로도 등록할 수 있어요."
  assert.deepEqual(notices(html), [line, line])
  assert.equal(nextOff(html), false)

  const draft = { ...newDraft(facts), ...changed }
  const reads = await readFiles({ dataset: labelled, input: null, answer: null }, facts)
  const check = checkDraft(draft, picked.environment, facts, reads)
  assert.deepEqual(check.missing, [])
  assert.deepEqual(check.inference.body.problem, { value: "classification", source: "screen" })
  assert.deepEqual(check.inference.body.class_values, { value: ["0", "1"], source: "screen" })

  assert.deepEqual(notices(await render({ ...full, model: { ...words, task: "OCR" } })), [])
  assert.equal(notices(await render({ ...full, model: { ...words, task: "Classification" } })).length, 2)
})
