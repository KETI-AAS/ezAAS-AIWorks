// 등록 3단계: 보낼 값 · 등록 전 알림. 의존 없음:  node --test scripts/register-review.test.mjs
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

const React = require("react")
const { renderToStaticMarkup } = require("react-dom/server")

const load = (path) => import(pathToFileURL(join(root, path)).href)
const { aasFactsOf, checkDraft, newDraft, readFiles } = await load("lib/register/draft.ts")
const { registerHeaders, registerMaterials, registerValues } = await load("lib/register/request.ts")
const { noticesBefore } = await load("lib/register/before-register.ts")
const { reviewGroups } = await load("lib/register/review-rows.ts")
const { sample } = await load("lib/data-source/sample.ts")
const { ReviewStep } = await load("components/works/register-review/review-step.tsx")

const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
const none = () => {}
async function screen(change, props = {}) {
  const { draft, reads, check } = await at(change)
  const groups = reviewGroups(registerValues(picked, draft, facts, check).values, draft.datasetFile?.name ?? null)
  return renderToStaticMarkup(React.createElement(ReviewStep, { groups, notices: noticesBefore(draft, facts, check, reads), error: null, sending: false, onEdit: none, onRegister: none, onFix: none, onPickOther: none, ...props }))
}

const [item] = (await sample.hubItems({ q: "sample-tabular-molding", includeDeleted: false, limit: 50, offset: 0 })).data.items
const picked = { item, environment: (await sample.hubEnvironment(item.instance_key)).data.environment }
const facts = aasFactsOf(picked.environment)

const file = (name, text = "x") => new File([text], name)
const words = { title: "시험", task: "Regression", summary: "시험 개요", keywords: ["검사"] }
const csv = file("train.csv", "a,b,target\n1,2,3\n")
const input = file("input.csv", "a,b\n1,2\n")
const answer = file("answer.csv", "target\n3\n")
const files = { path: "files", modelFile: file("m.cbm"), datasetFile: csv, model: words, dataset: words, visibility: "공개" }
// 12-17 사람: 데이터셋 파일은 필수(AAS · 모델 · 데이터셋 한 짝) — zip 길도 데이터셋 파일을 든다.
const zip = { ...files, path: "zip", modelFile: file("내 묶음.zip"), category: "표형 데이터" }

async function at(change) {
  const draft = { ...newDraft(facts), ...change }
  const reads = await readFiles({ dataset: draft.datasetFile, input: draft.inputFile, answer: draft.answerFile }, facts)
  return { draft, reads, check: checkDraft(draft, picked.environment, facts, reads) }
}
async function notices(change) {
  const { draft, reads, check } = await at(change)
  assert.deepEqual(check.missing, [], "알림은 2단계를 지난 초안에서 본다")
  return noticesBefore(draft, facts, check, reads)
}

test("파일 하나씩: 검토가 읽는 값으로 만든 머리글이 요청 재료의 머리글과 같고, 미리 말한 묶음 이름이 지은 묶음 이름이다", async () => {
  const { draft, reads, check } = await at(files)
  const planned = registerValues(picked, draft, facts, check)
  assert.equal(planned.ok, true)
  const built = await registerMaterials({ picked, draft, facts, reads, entry: "# stub entry" })
  assert.equal(built.ok, true)
  assert.deepEqual(built.materials.headers, registerHeaders(planned.values.header))
  assert.equal(planned.values.header.fileName, "m.zip")
  assert.equal(built.materials.bundle.name, planned.values.header.fileName)
  assert.deepEqual(built.materials.datasetCard, planned.values.datasetCard)
})

test("zip: 같은 것이 고른 zip 그대로에서도 맞는다", async () => {
  const { draft, reads, check } = await at(zip)
  const planned = registerValues(picked, draft, facts, check)
  assert.equal(planned.ok, true)
  const built = await registerMaterials({ picked, draft, facts, reads, entry: "" })
  assert.equal(built.ok, true)
  assert.deepEqual(built.materials.headers, registerHeaders(planned.values.header))
  assert.equal(built.materials.bundle, draft.modelFile)
  assert.equal(planned.values.header.fileName, "내 묶음.zip")
})

test("2단계를 못 지난 초안에는 보낼 값이 없고, 첫 모자란 칸을 말한다", async () => {
  const { draft, check } = await at({ ...files, visibility: "" })
  assert.deepEqual(registerValues(picked, draft, facts, check), { ok: false, missing: { key: "pair.visibility", message: "공개할지 비공개로 둘지 골라 주세요." } })
})

test("표의 줄: 인코딩 전의 값이 사람 말로 서고, 값이 없는 줄은 없다", async () => {
  const { draft, check } = await at(files)
  const groups = reviewGroups(registerValues(picked, draft, facts, check).values, draft.datasetFile.name)
  assert.deepEqual(groups.model.map((r) => [r.label, r.value]), [
    ["묶음 파일 (Bundle)", "m.zip"],
    ["제목 (Title)", "시험"],
    ["태스크 (Task)", "Regression"],
    ["개요 (Summary)", "시험 개요"],
    ["키워드 (Keywords)", "검사"],
    ["모달리티 (Modality)", "정형 데이터"],
    ["타깃 열 (Target)", "target"],
    ["출력 이름 (Output)", "predicted"],
    ["문제 유형 (Problem type)", "회귀"],
    ["파이썬 버전 (Python)", "3.11"],
  ])
  assert.deepEqual(groups.dataset.map((r) => [r.label, r.value]), [
    ["데이터셋 파일 (Dataset)", "train.csv"],
    ["데이터셋 이름 (Dataset name)", "시험"],
    ["개요 (Summary)", "시험 개요"],
    ["키워드 (Keywords)", "검사"],
  ])
  assert.equal(groups.visibility, "공개")
})

test("표의 값은 머리글의 값이다 — 머리글을 풀면 같은 글이 나온다", async () => {
  const { draft, check } = await at({ ...files, detailType: "공정 데이터", model: { ...words, title: "치수 예측 100%" } })
  const { values } = registerValues(picked, draft, facts, check)
  const headers = registerHeaders(values.header)
  const groups = reviewGroups(values, null)
  const shown = (rows, label) => rows.find((r) => r.label === label)?.value
  assert.equal(shown(groups.model, "제목 (Title)"), decodeURIComponent(headers["X-Model-Name"]))
  assert.equal(shown(groups.model, "태스크 (Task)"), decodeURIComponent(headers["X-Task-Type"]))
  assert.equal(shown(groups.model, "개요 (Summary)"), decodeURIComponent(headers["X-Model-Summary"]))
  assert.equal(shown(groups.dataset, "세부 유형 (Subtype)"), decodeURIComponent(headers["X-Dataset-Detail-Type"]))
  assert.equal(shown(groups.dataset, "데이터셋 이름 (Dataset name)"), decodeURIComponent(headers["X-Dataset-Title"]))
  assert.equal(headers["X-Visibility"], "public")
  assert.equal(shown(groups.dataset, "데이터셋 파일 (Dataset)"), undefined)
})

test("알림 ① 기준 답의 열이 출력 이름과 다르다", async () => {
  const found = await notices({ ...files, inputFile: input, answerFile: file("answer.csv", "target,extra\n3,4\n") })
  assert.deepEqual(found.map((n) => [n.id, n.field]), [["answer-outputs", "model.answer"]])
  assert.match(found[0].text, /기준 답의 열은 target · extra, 적은 출력 이름은 predicted 입니다/)
})

test("알림 ② 데이터셋 파일에 타깃 열이 없다 — 읽을 일이 없는 길에서는 막지 않고 알린다", async () => {
  const found = await notices({ ...zip, datasetFile: file("other.csv", "a,b,c\n1,2,3\n") })
  assert.deepEqual(found.map((n) => [n.id, n.field]), [["dataset-target", "dataset.file"]])
  assert.match(found[0].text, /데이터셋 파일에 타깃 열 〈target〉이 없습니다\(파일의 열: a · b · c\)/)
  assert.deepEqual(await notices({ ...zip, datasetFile: csv }), [])
})

test("알림 ③ 확장자가 말하는 도구와 AAS 프레임워크가 다르다", async () => {
  const found = await notices({ ...files, modelFile: file("m.ubj") })
  assert.deepEqual(found.map((n) => [n.id, n.field]), [["framework", "model.file"]])
  assert.match(found[0].text, /XGBoost/)
  assert.match(found[0].text, /CatBoost/)
})

test("알림 ④ 데이터셋 파일의 꼴이 입력 모달리티와 다르다", async () => {
  const found = await notices({ ...zip, datasetFile: file("photo.png") })
  assert.deepEqual(found.map((n) => [n.id, n.field]), [["modality", "dataset.file"]])
  assert.match(found[0].text, /입력 모달리티는 정형 데이터 인데 데이터셋 파일은 이미지 데이터 입니다/)
})

test("태스크와 문제 유형이 다르면 2단계와 같은 줄이 오고, 어긋남이 없으면 알림도 없다", async () => {
  const found = await notices({ ...files, model: { ...words, task: "Classification" } })
  assert.deepEqual(found, [{ id: "task", field: "model.task", text: "고른 태스크는 Classification, 문제 유형은 회귀예요. 서로 달라요 — 이대로도 등록할 수 있어요." }])
  assert.deepEqual(await notices(files), [])
})

test("타깃 열이 없는 기준 답은 알림이 아니라 2단계가 막는다", async () => {
  assert.deepEqual((await at({ ...files, inputFile: input, answerFile: answer })).check.missing, [])
  const blocked = await at({ ...files, inputFile: input, answerFile: file("answer.csv", "predicted\n3\n") })
  assert.deepEqual(blocked.check.missing.map((m) => m.key), ["model.answer"])
})

test("읽은 파일이 초안의 파일과 다르면 그 파일로는 알리지 않는다", async () => {
  const stale = await at({ ...zip, datasetFile: file("other.csv", "a,b,c\n1,2,3\n") })
  const draft = { ...stale.draft, datasetFile: csv }
  assert.deepEqual(noticesBefore(draft, facts, checkDraft(draft, picked.environment, facts, stale.reads), stale.reads), [])
})

test("화면: 알릴 것이 없으면 알림 상자 자체가 없고, 보낼 값과 공개 범위가 선다", async () => {
  const html = await screen(files)
  assert.doesNotMatch(html, /data-register-notices|data-register-error/)
  const seen = text(html)
  for (const line of ["이대로 등록할까요?", "묶음 파일 (Bundle) m.zip", "타깃 열 (Target) target", "데이터셋 파일 (Dataset) train.csv", "AI 페어 공개 범위 (Visibility) 공개"]) assert.ok(seen.includes(line), line)
})

test("화면: 알림 넷이 줄마다 「고치러 가기」 와 함께 그려지고, 「등록하기」 는 켜져 있다", async () => {
  const cases = [
    ["answer-outputs", { ...files, inputFile: input, answerFile: file("answer.csv", "target,extra\n3,4\n") }],
    ["dataset-target", { ...zip, datasetFile: file("other.csv", "a,b,c\n1,2,3\n") }],
    ["framework", { ...files, modelFile: file("m.ubj") }],
    ["modality", { ...zip, datasetFile: file("photo.png") }],
  ]
  for (const [id, change] of cases) {
    const html = await screen(change)
    assert.deepEqual([...html.matchAll(/data-notice="([^"]+)"/g)].map((m) => m[1]), [id])
    assert.match(text(html), /등록 전에 확인해 주세요.*이대로도 등록할 수 있어요\..*고치러 가기/)
    assert.match(html, /<button type="button" class="[^"]*">등록하기<\/button>/, id)
  }
})

test("화면: 오류는 사람 말과 갈 곳으로 선다 — code 와 message 는 없다", async () => {
  const shown = async (code) => screen(files, { error: { status: 400, code, message: "psycopg.OperationalError: boom" } })
  const big = await shown("registration.too_large")
  assert.match(text(big), /올린 파일이 너무 커요\. 더 작은 파일로 바꿔 주세요\. 고치러 가기/)
  const taken = await shown("registration.aas_already_registered")
  assert.match(text(taken), /이 Model Hub 항목은 이미 등록되어 있어요\. 다른 Instance 고르기/)
  const unknown = await shown("registration.brand_new")
  assert.match(text(unknown), /등록하지 못했어요\. 잠시 뒤 다시 시도해 주세요\./)
  // 코드는 보이는 글이 아니라 data-error-code 에만 있다
  for (const html of [big, taken, unknown]) assert.doesNotMatch(text(html), /registration\.|too_large|already_registered|brand_new|psycopg|boom|409|400/)
  assert.match(big, /data-error-code="registration\.too_large"/)
  assert.match(taken, /data-error-code="registration\.aas_already_registered"/)
  assert.match(unknown, /data-error-code="registration\.brand_new"/)
  assert.doesNotMatch(unknown + big + taken, /psycopg|boom/, "엔진 글(message)은 화면 어디에도 없다")
})

test("화면: 요청이 나가 있는 동안 「등록하기」 와 「수정하기」 는 꺼지고, 퍼센트 · 막대는 없다", async () => {
  const html = await screen(files, { sending: true })
  assert.equal((html.match(/<button type="button" disabled=""/g) ?? []).length, 2)
  assert.match(text(html), /등록하고 있어요/)
  assert.doesNotMatch(text(html), /등록하기|\d+\s*%|\d+\s*\/\s*\d+/)
  assert.doesNotMatch(html, /role="progressbar"/)
})

test("3 · 4단계에 타이머가 없고, handoff 와 동료의 옛 3 · 4단계 부품을 부르는 곳이 없다", () => {
  const read = (path) => readFileSync(join(root, path), "utf8")
  assert.equal(existsSync(join(root, "lib/works/register-handoff.ts")), false)
  for (const path of ["components/works/register.tsx", "components/works/register-review/review-step.tsx", "components/works/register-review/result-panel.tsx", "app/register/page.tsx", "lib/data-source/sample-registrations.ts"]) {
    assert.doesNotMatch(read(path), /setTimeout|setInterval|requestAnimationFrame/, path)
    assert.doesNotMatch(read(path), /register-handoff|register-ver2-steps/, path)
  }
})
