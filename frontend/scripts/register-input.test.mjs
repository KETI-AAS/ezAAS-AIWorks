// 등록 2단계 「자산 정보 입력」 그리기. 의존 없음:  node --test scripts/register-input.test.mjs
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

// 12-17 사람: 오른쪽 「작성 현황」 은 「남은 입력 항목」 으로 바뀌었다 — 안 된 줄만 남긴다. (옛 제목 · 「필수 항목 n/m개 완료」 · 「추론 정보 완료」 줄 단언은 아래로 옮김)
test("2단계 오른쪽 「남은 입력 항목」 — 빈 초안은 AAS 가 채운 줄만 완료 · 다 채우면 남은 줄 없이 「다음」 이 열린다", async () => {
  const empty = await render()
  assert.match(empty, /<aside aria-label="남은 입력 항목"/)
  const [, d0, t0] = text(empty).match(/필수 (\d+)\/(\d+) 완료/)
  assert.ok(Number(d0) < Number(t0), "빈 초안은 다 차지 않는다")
  assert.match(empty, /data-step-section="inference"[^>]*data-step-done="true"/, "AAS 에서 온 추론 정보 단계는 처음부터 완료")
  const filled = text(await render(full))
  const [, done, total] = filled.match(/필수 (\d+)\/(\d+) 완료/)
  assert.equal(done, total)
  assert.doesNotMatch(filled, /개 남음/)
  assert.match(filled, /모든 필수 항목을 채웠어요/)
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
  for (const line of ["AAS에는 정형 데이터로 적혀 있어요.", "AAS에는 target로 적혀 있어요.", "AAS에는 predicted로 적혀 있어요.", "AAS에는 회귀로 적혀 있어요.", "AAS에는 3.11로 적혀 있어요.", "AAS에는 Regression로 적혀 있어요.", "데이터셋 파일에서 읽었어요.", "직접 입력했어요."]) assert.ok(seen.includes(line), line)
  assert.match(text(await render({ ...full, model: { ...words, task: "OCR" } })), /직접 고쳤어요\. AAS에는 Regression로 적혀 있어요\./)
})

test("칸 이름은 한국어 + 영어 병기고, 파일 칸에는 「왜 주나」 한 줄이 있다", async () => {
  const seen = text(await render(full))
  for (const name of ["모델 파일 (Model)", "기준 입력 (Reference input)", "기준 답 (Expected output)", "모달리티 (Modality)", "타깃 열 (Target)", "출력 이름 (Output)", "문제 유형 (Problem type)", "제목 (Title)", "태스크 (Task)", "개요 (Summary)", "키워드 (Keywords)", "파이썬 버전 (Python)", "바탕 모델 (Base model)", "데이터셋 파일 (Dataset)", "데이터셋 이름 (Dataset name)", "데이터 카테고리 (Category)", "세부 유형 (Subtype)", "AI 페어 공개 범위 (Visibility)"]) assert.ok(seen.includes(name), name)
  for (const why of [/AI 엔진이 이 파일로 답해요/, /한 번 띄워 이 입력을 넣어 봐요/, /맞대 봐요/, /첫 줄에서 만들어요/]) assert.match(seen, why)
  assert.match(seen, /없음 — 처음부터/)
})

test("파일 칸 세 상태: 빔 · 확인됨 · 오류. 모델 파일 칸은 처음부터 하나뿐이고 올리는 방법을 고르는 칸은 없다", async () => {
  const states = (html) => [...html.matchAll(/data-file-state="(\w+)"/g)].map((m) => m[1])
  assert.deepEqual(states(await render()), ["empty", "empty"])
  assert.deepEqual(states(await render({ path: "zip", modelFile: new File(["x"], "a.zip") })), ["empty", "ok"], "데이터셋 칸이 먼저")
  assert.deepEqual(states(await render(full)), ["ok", "ok", "ok", "empty"], "데이터셋 · 모델 · (접힌 직접 올리기 안) 기준 입력 · 기준 답")
  const wrong = await render({ ...full, modelFile: new File(["x"], "weights.safetensors"), datasetFile: new File(["a,b\n1,2\n"], "no-target.csv") })
  assert.equal(states(wrong)[1], "error", "모델 파일 칸")
  assert.equal(states(wrong)[0], "error", "데이터셋 칸")
  const blank = await render()
  assert.doesNotMatch(blank, /model-path/)
  assert.doesNotMatch(text(blank), /올리는 방법|묶음\(zip\) 하나로|파일 하나씩/)
})

test("「이 항목으로 계속」 이 켜지는 견본 항목은 견본 줄을 거치지 않고 고른 그대로 2단계가 그려진다", async () => {
  const { blockReason } = await load("lib/works/register-hub-pick.ts")
  let continuable = 0
  for (const item of (await sample.hubItems(query(""))).data.items) {
    if (blockReason(item)) continue
    const from = { item, environment: (await sample.hubEnvironment(item.instance_key)).data.environment }
    // 12-23 사람: 세로 단계 ① 데이터셋 ② 모델 파일 ③ 추론 정보 ④ 모델 정보 ⑤ 공개 범위 (옛 「모델 정보 → … → 데이터셋 정보」 글 차례 단언을 단계 차례로 옮김)
    const html = await render({}, from)
    assert.deepEqual([...html.matchAll(/data-step-section="(\w+)"/g)].map((m) => m[1]), ["dataset", "model", "inference", "info", "visibility"], item.name)
    assert.match(text(html), /AI 페어 공개 범위/, item.name)
    continuable += 1
  }
  assert.equal(continuable, 2)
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
  // 12-17 사람 결정: Model Hub 로 돌려보내지 않는다(가져온 AAS 는 AI Works 의 것).
  const why = "아직 다음으로 갈 수 없어요. 이 항목의 AAS에는 추론에 필요한 정보(모달리티 · 타깃 열 · 출력 이름)가 적혀 있지 않아요. AI Works에서 쓸 값으로 등록하는 기능이 아직 준비 중이라, 지금은 이 항목을 등록할 수 없어요."
  assert.equal(await quiet({}, weld), why)
  assert.equal(await quiet({ ...full, path: "zip", modelFile: new File(["x"], "a.zip"), category: "이미지 데이터" }, weld), why)
  assert.equal(await quiet({}), "아직 다음으로 갈 수 없어요. 데이터셋 파일을 올려 주세요.", "데이터셋을 먼저 올리는 차례")
  assert.equal(await quiet({ ...full, modelFile: null, path: null }), "아직 다음으로 갈 수 없어요. 모델 파일이나 묶음(zip)을 올려 주세요.")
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
  assert.match(text(html), /직접 고쳤어요\. AAS에는 회귀로 적혀 있어요\./)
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

// 12-17 사람: 용어는 정확히 — 낯선 말은 정식 용어로 검색할 수 있게 하거나 ⓘ 풀이를 단다. 「계약서」 는 다른 뜻과 겹쳐 뺀다.
const { GLOSSARY, glossaryKeyOfLabel } = await load("lib/register/glossary.ts")
const { FIELD_NAME } = await load("lib/register/field-names.ts")
const tipsOf = (html) => [...html.matchAll(/<button[^>]*aria-label="([^"]+) 설명"[^>]*aria-describedby="([^"]+)"/g)].map((m) => ({ term: m[1], describedBy: m[2] }))

test("용어 풀이의 열쇠는 모두 칸 이름(FIELD_NAME) 아니면 추론 정보이고, 정식 용어와 풀이가 비어 있지 않다", () => {
  for (const [key, entry] of Object.entries(GLOSSARY)) {
    assert.ok(key === "inference" || key in FIELD_NAME, `${key} 는 FIELD_NAME 에 없다`)
    assert.ok(entry.term.includes("(") && entry.body.length > 10, key)
    if (key !== "inference") assert.equal(glossaryKeyOfLabel(FIELD_NAME[key]), key, `${key} 의 칸 이름으로 되찾아야 한다`)
  }
  assert.equal(glossaryKeyOfLabel("제목 (Title)"), null)
})

test("2단계 칸마다 풀이가 있는 이름 뒤에 ⓘ 가 붙고, 정식 용어가 버튼 이름이며 풀이가 설명으로 이어진다", async () => {
  const html = await render(full)
  const tips = tipsOf(html)
  const expected = ["inference", "modality", "target", "outputNames", "problem", "modelFile", "refInput", "refAnswer", "task", "category", "detailType", "visibility", "python", "baseModel", "datasetRead", "servingPackage"]
  for (const key of expected) assert.ok(tips.some((t) => t.term === GLOSSARY[key].term), `${key} 에 ⓘ 가 없다`)
  assert.equal(tips.filter((t) => t.term === GLOSSARY.task.term).length, 2, "모델 · 데이터셋 태스크 두 칸 모두")
  assert.equal(tips.length, expected.length + 3, "태스크 두 칸 + 접힌 「직접 올리기」 안의 기준 입력 · 기준 답 칸이 한 줄의 ⓘ 와 따로 하나씩")
  for (const { term, describedBy } of tips) {
    const body = Object.values(GLOSSARY).find((g) => g.term === term).body
    assert.match(html, new RegExp(`<span id="${describedBy}" hidden="">${body.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</span>`), term)
  }
  const label = html.indexOf(">모달리티 (Modality)<")
  assert.ok(label > 0 && html.indexOf(`aria-label="${GLOSSARY.modality.term} 설명"`, label) - label < 400, "이름 바로 뒤에 붙는다")
  assert.equal(glossaryKeyOfLabel(FIELD_NAME.zipFile), "zipFile")
  assert.ok(!tips.some((t) => t.term === GLOSSARY.zipFile.term), "2단계에 없는 칸의 풀이는 그리지 않는다")
})

test("분류 모델이면 라벨 칸에도 ⓘ 가 붙고, 공개 범위의 ⓘ 는 화면 읽기에서 가려진 영역 밖에 있다", async () => {
  const html = await render({ ...full, datasetFile: new File(["a,b,target\n1,2,0\n3,4,1\n"], "train.csv"), problem: "classification" })
  assert.ok(text(html).includes(FIELD_NAME.classValues), "분류 모델이면 라벨 칸이 있다")
  assert.ok(tipsOf(html).some((t) => t.term === GLOSSARY.classValues.term))
  const visibility = html.slice(html.indexOf("data-visibility-field"))
  assert.ok(visibility.includes(`aria-label="${GLOSSARY.visibility.term} 설명"`))
  assert.doesNotMatch(visibility.slice(0, visibility.indexOf(`aria-label="${GLOSSARY.visibility.term} 설명"`)), /<div aria-hidden/)
})

test("2단계 글에 「계약서」 가 없다 — 비어 있을 때도 다 찼을 때도", async () => {
  for (const html of [await render(), await render(full)]) {
    assert.doesNotMatch(text(html), /계약서/)
    assert.match(text(html), /AI 엔진이 추론 요청을 받고 답하는 형식이에요\. 아래 값은 AAS 에서 읽어 채웠어요\./)
  }
})

// 12-17 사람: AAS 에 「Null」 · 「-」 가 적혀 있으면 값이 아니라 「안 적힘」 이고, 사람이 그 자리에서 적을 수 있어야 한다. 모든 입력 칸에 같은 규칙.
const withModelElements = (from, elements) => {
  const environment = structuredClone(from.environment)
  const nameplate = environment.submodels.find((sm) => sm.idShort === "AIModelNameplate")
  nameplate.submodelElements = nameplate.submodelElements.filter((el) => el.idShort !== "ProgramLanguage")
  nameplate.submodelElements.push(...elements)
  return { ...from, environment }
}
const prop = (idShort, value) => ({ modelType: "Property", idShort, valueType: "xs:string", value })
const group = (idShort, value) => ({ modelType: "SubmodelElementCollection", idShort, value })
const baseModelOf = (name) => group("AITypeSpecificInformation", [group("TransferLearning", [prop("Name", name)])])
const tagOf = (html, id) => html.match(new RegExp(`<(?:input|select)[^>]*\\sid="${id}"[^>]*>`))?.[0] ?? ""
const inputOf = (html, id) => {
  const tag = tagOf(html, id)
  return { value: tag.match(/\svalue="([^"]*)"/)?.[1], disabled: /\sdisabled=""/.test(tag) }
}
const selectedOf = (html, id) => {
  const start = html.indexOf(tagOf(html, id))
  return html.slice(start, html.indexOf("</select>", start)).match(/<option value="([^"]*)"[^>]*selected=""/)?.[1]
}
const sourceOf = (html, id) => html.match(new RegExp(`<p[^>]*data-source-line[^>]*id="${id}-source"[^>]*>(.*?)</p>`))?.[1]

test("AAS 의 바탕 모델이 「Null」 · 파이썬이 「-」 이면 빈 칸 둘이 되고, 「안 적혀 있고 직접 적을 수 있다」 고 말하며, 「Null」 이라는 글은 어디에도 없다", async () => {
  const blank = withModelElements(picked, [baseModelOf("Null"), prop("ProgramLanguage", "-")])
  const f = aasFactsOf(blank.environment)
  assert.equal(f.baseModel, null)
  assert.equal(f.python, null)
  const html = await render(full, blank)
  const seen = text(html)
  assert.doesNotMatch(seen, /\bNull\b/)
  assert.doesNotMatch(html, /\bNull\b/, "속성 값에도 없다")
  const scope = blank.item.instance_key
  const missing = "AAS에 적혀 있지 않아요 \u2014 직접 적을 수 있어요."
  assert.equal(sourceOf(html, `register-${scope}-model-base`), missing)
  assert.equal(sourceOf(html, `register-${scope}-model-python`), missing)
  assert.deepEqual(inputOf(html, `register-${scope}-model-base`), { value: "", disabled: false }, "바탕 모델은 빈 입력 칸")
  assert.equal(selectedOf(html, `register-${scope}-model-python`), "", "파이썬은 「고르지 않음」")
  assert.equal(count(html, /data-value-field/g), count(html, /data-source-line/g))
})

test("AAS 에 진짜 값이 있으면 칸에 미리 채워지고, 읽기 전용이 아니라 고칠 수 있다 — 고치면 출처 줄이 「직접 고쳤어요」", async () => {
  const real = withModelElements(picked, [baseModelOf("base-a"), prop("ProgramLanguage", "Python 3.11")])
  const scope = real.item.instance_key
  const f = aasFactsOf(real.environment)
  assert.equal(newDraft(f).baseModel, "base-a")
  assert.equal(newDraft(f).pythonVersion, "3.11")
  const html = await render({}, real)
  assert.deepEqual(inputOf(html, `register-${scope}-model-base`), { value: "base-a", disabled: false })
  assert.equal(selectedOf(html, `register-${scope}-model-python`), "3.11")
  assert.equal(sourceOf(html, `register-${scope}-model-base`), "AAS에는 base-a로 적혀 있어요.")
  assert.equal(sourceOf(html, `register-${scope}-model-python`), "AAS에는 3.11로 적혀 있어요.")
  const edited = await render({ baseModel: "my-base", pythonVersion: "3.9" }, real)
  assert.equal(sourceOf(edited, `register-${scope}-model-base`), "직접 고쳤어요. AAS에는 base-a로 적혀 있어요.")
  assert.equal(sourceOf(edited, `register-${scope}-model-python`), "직접 고쳤어요. AAS에는 3.11로 적혀 있어요.")
  assert.equal(selectedOf(edited, `register-${scope}-model-python`), "3.9")
  assert.deepEqual(inputOf(edited, `register-${scope}-model-base`), { value: "my-base", disabled: false })
  const none = await render({ baseModel: "__none__" }, real)
  assert.equal(sourceOf(none, `register-${scope}-model-base`), "직접 고쳤어요. AAS에는 base-a로 적혀 있어요.")
  assert.match(none, /type="checkbox" checked=""/)
})

// 12-17 사람 결정으로 뒤집힘: 모달리티 · 타깃 열 · 출력 이름은 이제 적을 수 있는 칸이다(문제 유형은 고르는 칸이라 「직접 적을 수」 가 붙지 않는다).
test("추론 정보 단계: AAS 에 없으면 적을 수 있는 칸 셋은 「직접 적을 수 있어요」, 고르는 칸(문제 유형)은 「AAS에 적혀 있지 않아요.」 만 말한다", async () => {
  const weld = await pickedOf("weld-qc-bundle")
  const html = await render({}, weld)
  const section = html.slice(html.indexOf('data-step-section="inference"'), html.indexOf('data-step-section="info"'))
  assert.equal(count(section, /AAS에 적혀 있지 않아요 \u2014 직접 적을 수 있어요\./g), 3)
  assert.equal(count(section, /AAS에 적혀 있지 않아요\.</g), 1, "문제 유형 칸")
  assert.match(text(html.slice(html.indexOf("모델 설명"))), /직접 적을 수 있어요/, "적는 칸에는 있다")
})
