// 0343 12-23 사람 「1번으로 가자 … 유저한테 서비스 적으로 잘 알려줘야해」: AAS 프로그래밍 언어가 파이썬이 아니면 등록은 되고 추론만 안 된다(ONNX 길 안내).
// 언어 읽기(엔진 prep/nameplate.py _language 와 같은 규칙) · 대조 표 줄 · ② 확인할 것 · 오른쪽 확인할 것 · 등록 확인 모델 카드 · 결과 글 · ⓘ.
//   node --test scripts/register-language.test.mjs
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

const { languageKindOf, aasLanguage } = await load("lib/register/aas-values.ts")
const G = await load("lib/register/language-gate.ts")
const M = await load("lib/register/model-match.ts")
const { readModelFacts } = await load("lib/register/model-read.ts")
const { truthOfFacts } = await load("lib/register/input-truth.ts")
const { aasFactsOf, checkDraft, newDraft, readFiles } = await load("lib/register/draft.ts")
const { noticesBefore } = await load("lib/register/before-register.ts")
const { warningRows, LANGUAGE_WARNING_LABEL } = await load("lib/register/step-sections.ts")
const { launchReasonWord } = await load("lib/register/code-words.ts")
const { failureView } = await load("lib/register/prep-failure.ts")
const { GLOSSARY } = await load("lib/register/glossary.ts")
const { FIELD_NAME } = await load("lib/register/field-names.ts")
const { modelPlan, TOOL_LIMITS } = await load("lib/register/bundle/tools.ts")
const { AssetInputView } = await load("components/works/register-form.tsx")
const { StepSection } = await load("components/works/register-input/step-section.tsx")
const { LanguageNotice } = await load("components/works/register-input/model-materials.tsx")
const { ReviewStep } = await load("components/works/register-review/review-step.tsx")
const { sample } = await load("lib/data-source/sample.ts")

const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
const none = () => {}

// ── 언어 읽기 ─────────────────────────────────────────────

test("언어 글 하나 → 파이썬 · 파이썬 아님 · 모름 (엔진 _language 와 같은 규칙)", () => {
  const cases = [
    ["Python 3.12", "python"],
    ["python>=3.8", "python"],
    ["R 4.3", "not-python"],
    ["Java 17", "not-python"],
    ["MATLAB", "not-python"],
    ["3.10", "unknown"],
    ["v3", "unknown"],
    ["", "unknown"],
    ["   ", "unknown"],
    [null, "unknown"],
    [undefined, "unknown"],
  ]
  for (const [raw, kind] of cases) assert.equal(languageKindOf(raw), kind, String(raw))
})

const prop = (idShort, value) => ({ modelType: "Property", idShort, valueType: "xs:string", value })
const mlp = (idShort, value) => ({ modelType: "MultiLanguageProperty", idShort, value })
const group = (idShort, value) => ({ modelType: "SubmodelElementCollection", idShort, value })
// 엔진이 받는 것은 명판 맨 위 Details 묶음이다(registry-engine app/nameplate.py COLUMNS.details) — 언어는 그 안에서만 찾는다.
const envOf = (elements, outside = []) => ({ submodels: [{ idShort: "AIModelNameplate", submodelElements: [group("Details", elements), ...outside] }] })

test("AAS 에서 언어 칸 찾기: 명판 Details 안에서 ProgramLanguage · ProgrammingLanguage 가 먼저, 없을 때만 Details 맨 위 Language — 여러 칸을 잇지 않는다", () => {
  assert.deepEqual(aasLanguage(envOf([prop("ProgramLanguage", "Python 3.12")])), { kind: "python", raw: "Python 3.12" })
  assert.deepEqual(aasLanguage(envOf([prop("ProgrammingLanguage", "R 4.3")])), { kind: "not-python", raw: "R 4.3" })
  // 버전만 적힌 언어 칸 + 사람 말 Language — 엔진은 언어 칸만 본다(모름). 이어 붙여 「3.10 English」 를 파이썬 아님으로 읽으면 안 된다.
  assert.deepEqual(aasLanguage(envOf([prop("ProgrammingLanguage", "3.10"), prop("Language", "English")])), { kind: "unknown", raw: "3.10" })
  // 언어 칸이 없을 때만 Details 맨 위 Language
  assert.deepEqual(aasLanguage(envOf([prop("Language", "Java 17")])), { kind: "not-python", raw: "Java 17" })
  assert.equal(aasLanguage(envOf([group("Runtime", [prop("Language", "Java 17")])])).kind, "unknown", "Details 안쪽 묶음의 Language 는 보지 않는다(엔진 _top)")
  // Details 안쪽 깊이의 언어 칸
  assert.deepEqual(aasLanguage(envOf([prop("Other", "x"), group("Runtime", [prop("ProgramLanguage", "MATLAB R2023b")])])), { kind: "not-python", raw: "MATLAB R2023b" })
  // Details 밖(명판 맨 위)의 언어 칸은 엔진이 받지 않는다 — 화면도 보지 않는다
  assert.deepEqual(aasLanguage(envOf([], [prop("ProgramLanguage", "R 4.3")])), { kind: "unknown", raw: null })
  assert.deepEqual(aasLanguage({ submodels: [{ idShort: "AIModelNameplate", submodelElements: [prop("ProgramLanguage", "R 4.3")] }] }), { kind: "unknown", raw: null })
  // 묶음({Name, Version})은 안의 글을 잇는다
  assert.deepEqual(aasLanguage(envOf([group("ProgramLanguage", [prop("Name", "R"), prop("Version", "4.3")])])), { kind: "not-python", raw: "R 4.3" })
  // 다국어 값은 en 먼저
  assert.deepEqual(aasLanguage(envOf([mlp("ProgramLanguage", [{ language: "ko", text: "파이썬 3.11" }, { language: "en", text: "Python 3.11" }])])), { kind: "python", raw: "Python 3.11" })
  // 없음 · 빈 글 · 자리 글
  assert.deepEqual(aasLanguage(envOf([])), { kind: "unknown", raw: null })
  assert.deepEqual(aasLanguage(envOf([prop("ProgramLanguage", "")])), { kind: "unknown", raw: null })
  assert.deepEqual(aasLanguage(envOf([prop("ProgramLanguage", "-")])), { kind: "unknown", raw: null })
  assert.deepEqual(aasLanguage({ submodels: [] }), { kind: "unknown", raw: null })
})

test("지금 쓰는 AAS 는 파이썬 아님으로 읽히지 않는다 — 견본 셋(Details 밖이라 모름) · PCB 식각 AAS 둘(Details 안 Python 3.12)", async () => {
  const items = (await sample.hubItems({ q: "", includeDeleted: false, limit: 50, offset: 0 })).data.items
  assert.ok(items.length > 0)
  for (const item of items) {
    const env = (await sample.hubEnvironment(item.instance_key)).data.environment
    const lang = aasLanguage(env)
    assert.notEqual(lang.kind, "not-python", `${item.name}: ${lang.raw}`)
  }
  for (const rel of ["test/data/pcb_etching_AAS_with_concepts.json", "test/data/pcb_etching/model/pcb_etching_IDTA 02058-1-0_Template_2차년도_소현 수정_261022.json"]) {
    const env = JSON.parse(readFileSync(join(root, "..", rel), "utf8"))
    assert.deepEqual(aasLanguage(env), { kind: "python", raw: "Python 3.12" }, rel)
  }
})

// ── 안내 글 한 곳 ─────────────────────────────────────────

const R43 = { kind: "not-python", raw: "R 4.3" }
const PY = { kind: "python", raw: "Python 3.12" }

test("안내 글: 파이썬이 아닐 때만 — 무엇이(파이썬만 돌림) · 어떻게 되나(등록은 되고 추론은 안 됨) · 다음 할 일(ONNX, 숫자 표 입력만)", () => {
  const issue = G.languageIssue(R43)
  assert.equal(issue, "AI 엔진은 파이썬으로 만든 모델만 돌려요. 이 AAS 의 프로그래밍 언어는 「R 4.3」 라 등록은 되지만 추론은 안 돼요.")
  assert.equal(G.languageNotice(R43), `${issue} ${G.ONNX_PATH}`)
  assert.match(G.ONNX_PATH, /ONNX 로 내보내/)
  // 0343 ONNX 길이 열렸다: 「준비 중」 이 아니라 되는 범위(숫자 표 입력)를 말한다
  assert.match(G.ONNX_PATH, /숫자 표 입력\(Tabular\) 모델만 돼요/)
  assert.doesNotMatch(G.ONNX_PATH, /준비/)
  for (const lang of [PY, { kind: "unknown", raw: "3.10" }, { kind: "unknown", raw: null }, null, undefined]) {
    assert.equal(G.languageIssue(lang), null)
    assert.equal(G.languageNotice(lang), null)
  }
  for (const line of [issue, G.ONNX_PATH]) assert.doesNotMatch(line, /판|견본|적재|반영|걷기/)
})

// ── 대조 표 줄 ───────────────────────────────────────────

const baseFacts = (language) => ({ prefill: { problem: { value: "" }, outputTarget: { value: "yy" }, outputNames: { value: [] } }, inputs: { items: [], ordered: true }, tool: "CatBoost", language })
async function matchWith(language, name = "m.cbm") {
  const file = new File(["x"], name)
  const got = await readModelFacts(file)
  const facts = baseFacts(language)
  return M.buildMatch({ fileName: name, got, facts, chosenProblem: "", truth: truthOfFacts(facts, null, null), modelInputs: null, datasetColumns: null })
}

test("「AAS 와 대조」 표 맨 위에 프로그래밍 언어 줄: AAS 값 ↔ AI 엔진이 돌리는 언어(파이썬)", async () => {
  const py = await matchWith(PY)
  assert.equal(py.rows[0].item, G.LANGUAGE_ITEM)
  assert.equal(G.LANGUAGE_ITEM, "프로그래밍 언어 (Programming language)")
  assert.deepEqual([py.rows[0].fileValue, py.rows[0].aasValue, py.rows[0].result, py.rows[0].why], [G.SERVICE_LANGUAGE, "Python 3.12", "same", null])

  const unknown = await matchWith({ kind: "unknown", raw: "3.10" })
  assert.deepEqual([unknown.rows[0].aasValue, unknown.rows[0].result], ["3.10", "unable"])
  assert.match(unknown.rows[0].why, /어느 언어인지 알 수 없어요/)
  assert.doesNotMatch(unknown.rows[0].why, /AI 엔진은 파이썬으로 보고/, "엔진이 어떻게 할지 약속하지 않는다(자리 글은 엔진이 멈출 수 있다)")
  const empty = await matchWith({ kind: "unknown", raw: null })
  assert.deepEqual([empty.rows[0].aasValue, empty.rows[0].result], [M.NO_AAS, "unable"])
  assert.match(empty.rows[0].why, /적혀 있지 않아 맞대지 못했어요/)

  const r = await matchWith(R43)
  assert.deepEqual([r.rows[0].aasValue, r.rows[0].result, r.rows[0].why], ["R 4.3", "diff", G.languageIssue(R43)])
  assert.equal(r.verdict.state, "warn")
  assert.ok(r.verdict.issues.includes(`${G.LANGUAGE_ITEM}: ${G.languageIssue(R43)}`), "확인할 것 줄은 「파일은 …」 꼴이 아니라 까닭 그대로")
  assert.equal(r.verdict.note, `확인할 것 ${r.verdict.issues.length}개`)
})

test("언어 줄은 파일과 맞댄 항목이 아니다 — 같음이어도 「n개 항목을 맞대 봤고」 · 파일 꼴 판단에 세지 않는다", async () => {
  const py = await matchWith(PY)
  const without = await matchWith(undefined)
  assert.equal(without.rows.some((row) => row.item === G.LANGUAGE_ITEM), false, "언어를 넘기지 않으면 줄도 없다")
  assert.deepEqual(py.verdict, without.verdict, "파이썬 AAS 의 .cbm 은 언어 줄이 있어도 판정이 그대로")
  assert.equal(py.verdict.state, "info")
})

// ── ② 모델 파일 · 오른쪽 확인할 것 (막지 않음) ───────────────────

const query = (q) => ({ q, includeDeleted: false, limit: 50, offset: 0 })
async function pickedOf(q) {
  const [item] = (await sample.hubItems(query(q))).data.items
  return { item, environment: (await sample.hubEnvironment(item.instance_key)).data.environment }
}
const picked = await pickedOf("sample-tabular-molding")
// 실제 Hub 명판처럼 Details 안에 둔다(견본은 명판 맨 위에 적혀 있어 엔진 · 화면 모두 언어를 모른다).
const withLanguage = (from, value) => {
  const environment = structuredClone(from.environment)
  const nameplate = environment.submodels.find((sm) => sm.idShort === "AIModelNameplate")
  nameplate.submodelElements = nameplate.submodelElements.filter((el) => el.idShort !== "ProgramLanguage" && el.idShort !== "Details")
  nameplate.submodelElements.push(group("Details", [prop("ProgramLanguage", value)]))
  return { ...from, environment }
}
const words = { title: "시험", task: "Regression", summary: "시험 개요", keywords: ["검사"] }
const full = { path: "files", modelFile: new File(["x"], "m.cbm"), datasetFile: new File(["a,b,target\n1,2,3\n"], "train.csv"), model: words, dataset: words, visibility: "공개" }
async function stateOf(from, change = full) {
  const f = aasFactsOf(from.environment)
  const draft = { ...newDraft(f), ...change }
  const reads = await readFiles({ dataset: draft.datasetFile, input: draft.inputFile, answer: draft.answerFile }, f)
  const check = checkDraft(draft, from.environment, f, reads)
  const html = renderToStaticMarkup(React.createElement(AssetInputView, { scope: from.item.instance_key, draft, facts: f, check, showError: () => true, onTouch: none, onChange: none, onNext: none }))
  return { f, draft, reads, check, html }
}
const modelSection = (html) => html.match(/<div[^>]*data-step-section="model"[^>]*>/)?.[0] ?? ""
const nextOff = (html) => /<button[^>]*aria-disabled="true"[^>]*>다음: 등록 내용 확인하기/.test(html)

test("파이썬이 아닌 AAS: ② 모델 파일이 「확인할 것」 을 보이지만 「다음」 · 등록은 막지 않는다(등록은 받고 서빙만 막기)", async () => {
  const java = withLanguage(picked, "Java 17")
  const { f, check, html } = await stateOf(java)
  assert.deepEqual(f.language, { kind: "not-python", raw: "Java 17" })
  assert.equal(check.missing.length, 0, "필수 칸은 다 찼다 — 언어는 모자란 칸이 아니다")
  assert.match(html, /다음: 등록 내용 확인하기/, "「다음」 단추가 있다")
  assert.equal(nextOff(html), false, "「다음」 이 열려 있다")
  const section = modelSection(html)
  assert.match(section, /data-step-warning="true"/)
  assert.doesNotMatch(section, /data-step-problem/, "문제 있음(빨강)이 아니다")
  assert.match(html, /data-step-caution[^>]*>.*?확인할 것/)
  const issue = G.languageIssue(f.language)
  // 접힌 ② 의 한 줄이 그 까닭이다
  const summary = html.slice(html.indexOf('data-step-section="model"')).match(/<p data-step-summary[^>]*>(.*?)<\/p>/)?.[1]
  assert.equal(summary, issue)
  // ② 안의 머리 알림: 까닭 + ONNX 길 + ⓘ
  const notice = html.slice(html.indexOf("data-language-notice"))
  assert.ok(text(notice).includes(issue))
  assert.ok(text(notice).includes(G.ONNX_PATH))
  assert.match(notice, new RegExp(`aria-label="${GLOSSARY.onnxExport.term.replace(/[()]/g, "\\$&")} 설명"`))
  // 오른쪽 「확인할 것」(넓은 화면 · 좁은 화면 둘 다)
  assert.equal((html.match(new RegExp(`${LANGUAGE_WARNING_LABEL}`, "g")) ?? []).length >= 2, true)
  assert.deepEqual(warningRows(null, f.language), [{ id: "model:language", section: "model", label: LANGUAGE_WARNING_LABEL, help: "", message: issue, jump: ["model.file"] }])
})

test("모델 파일을 올리기 전에도 ② 알림이 보인다 — 엔진은 파일을 보기 전에 언어로 멈춘다", async () => {
  const { html } = await stateOf(withLanguage(picked, "R 4.3"), { ...full, modelFile: null, path: null })
  assert.match(html, /data-language-notice/)
  assert.match(modelSection(html), /data-step-warning="true"/)
})

test("파이썬 · 알 수 없는 AAS 에는 언어 알림이 어디에도 없다", async () => {
  for (const value of ["Python 3.11", "3.10", "-"]) {
    const { html, f } = await stateOf(withLanguage(picked, value))
    assert.notEqual(f.language.kind, "not-python", value)
    assert.doesNotMatch(html, /data-language-notice|data-step-warning|data-step-caution/, value)
    assert.ok(!html.includes(LANGUAGE_WARNING_LABEL), value)
    assert.deepEqual(warningRows(null, f.language), [], value)
  }
  assert.deepEqual(warningRows(null), [], "언어를 넘기지 않는 부름은 그대로")
})

test("StepSection: 경고는 문제(빨강)보다 아래 — 문제가 있으면 경고 대신 문제를 말하고 「다음」 을 막는다, 경고만이면 막지 않는다", () => {
  const draw = (props) => renderToStaticMarkup(React.createElement(StepSection, { scope: 1, sectionKey: "model", index: 1, title: "모델 파일 (Model file)", done: true, open: false, summary: "m.cbm", onOpen: none, onNext: none, ...props }, React.createElement("p", null, "몸")))
  const warn = draw({ warning: "경고 글" })
  assert.match(warn, /data-step-warning="true"/)
  assert.match(warn, /<p data-step-summary[^>]*>경고 글<\/p>/)
  assert.doesNotMatch(warn, /<button[^>]*data-step-next[^>]*\sdisabled=""/)
  assert.match(warn, /✓ 완료/, "완료 표시는 그대로")
  const both = draw({ warning: "경고 글", problem: "문제 글" })
  assert.doesNotMatch(both, /data-step-warning/)
  assert.match(both, /<p data-step-summary[^>]*>문제 글<\/p>/)
  assert.match(both, /<button[^>]*data-step-next[^>]*\sdisabled=""/)
  assert.doesNotMatch(draw({}), /data-step-warning|data-step-caution/)
})

test("LanguageNotice 는 파이썬이 아닐 때만 그린다", () => {
  assert.equal(renderToStaticMarkup(React.createElement(LanguageNotice, { language: PY })), "")
  assert.equal(renderToStaticMarkup(React.createElement(LanguageNotice, { language: { kind: "unknown", raw: null } })), "")
  assert.match(renderToStaticMarkup(React.createElement(LanguageNotice, { language: R43 })), /이 모델은 등록은 되지만 추론은 안 돼요/)
})

// ── 「이대로 등록할까요?」 ──────────────────────────────────

test("등록 확인: 파이썬이 아니면 AI 페어의 모델 카드 안에 알림이 있고(고칠 칸이 없어 「고치러 가기」 목록에는 없다), 「등록하기」 는 열려 있다", async () => {
  const st = await stateOf(withLanguage(picked, "MATLAB"))
  const notices = noticesBefore(st.draft, st.f, st.check, st.reads)
  const lang = notices.find((n) => n.id === "language")
  assert.deepEqual(lang, { id: "language", field: "model.file", text: G.languageNotice(st.f.language) })
  const groups = { model: [{ label: FIELD_NAME.title, value: "시험" }], dataset: [{ label: FIELD_NAME.datasetName, value: "시험" }], visibility: "공개" }
  const html = renderToStaticMarkup(React.createElement(ReviewStep, { groups, notices, error: null, sending: false, onEdit: none, onRegister: none, onFix: none, onPickOther: none }))
  const card = html.slice(html.indexOf('data-review-card="model"'), html.indexOf('data-review-card="dataset"'))
  assert.match(card, /data-review-caution/)
  assert.ok(text(card).includes("추론은 안 돼요 — 등록만 돼요"))
  assert.ok(text(card).includes(G.languageNotice(st.f.language)))
  assert.doesNotMatch(html, /data-notice="language"/)
  assert.match(html, /<button type="button"[^>]*>등록하기<\/button>/)
  assert.doesNotMatch(html.match(/<button[^>]*>등록하기<\/button>/)[0], /\sdisabled=""/)

  const py = await stateOf(picked)
  assert.equal(noticesBefore(py.draft, py.f, py.check, py.reads).some((n) => n.id === "language"), false)
})

// ── 결과 화면 · ⓘ · 한계 글 ────────────────────────────────

test("결과 화면의 not_python 까닭: 무슨 일이 있었고 등록은 남아 있으며 다음은 ONNX 로 내보내기", () => {
  const word = launchReasonWord("not_python")
  assert.match(word, /프로그래밍 언어가 파이썬이 아니라/)
  assert.match(word, /등록은 그대로 남아 있어요/)
  assert.match(word, /ONNX 로 내보내 다시 올려 주세요/)
  assert.match(word, /숫자 표 입력\(Tabular\) 모델만 돼요/)
  assert.ok(failureView("prep.cannot_launch", { reasons: ["not_python"] }).reasons.includes(word))
})

test("ⓘ 「ONNX 로 내보내기 (Export to ONNX)」: 한 줄 정의 + 도구별 내보내기, 비파이썬 도구는 한계까지 — 「어떤 언어든」 을 약속하지 않는다", () => {
  const g = GLOSSARY.onnxExport
  assert.equal(g.term, "ONNX 로 내보내기 (Export to ONNX)")
  assert.equal(g.term, FIELD_NAME.onnxExport)
  assert.match(g.body, /^ONNX 는 프레임워크에 묶이지 않는 공통 모델 파일 형식이에요\./)
  for (const way of ["torch.onnx.export", "tf2onnx", "skl2onnx", "onnxmltools", 'save_model(format="onnx")', "exportONNXNetwork", "Tribuo", "DLPy"]) assert.ok(g.body.includes(way), way)
  assert.match(g.body, /R: 공식 목록에 없어 지원이 제한적이에요/)
  assert.match(g.body, /이미지 · 소리 입력은 아직 안 돼요/)
  assert.doesNotMatch(g.body, /준비가 끝나면/)
  assert.doesNotMatch(g.body, /어떤 언어든|모든 언어/)
})

test("ONNX 는 만든 실행 코드로 받는다(0343) — 한계 글에 파이썬 관문과 ONNX 길(숫자 표 입력만)이 있다", () => {
  const plan = modelPlan("m.onnx", "", false)
  assert.equal(plan.kind, "generated")
  assert.equal(plan.tool.algorithm, "onnx")
  assert.ok(TOOL_LIMITS.some((l) => /파이썬으로 만든 모델만 돌립니다/.test(l)))
  assert.ok(TOOL_LIMITS.some((l) => /ONNX 로 내보낸 표 모델/.test(l)))
  assert.ok(!TOOL_LIMITS.some((l) => /준비 중/.test(l)))
  assert.ok(!TOOL_LIMITS.some((l) => /^ONNX · /.test(l)), "옛 「ONNX · 이미지 · 소리 모델은 아직 안 됩니다」 줄은 둘로 갈렸다")
})
