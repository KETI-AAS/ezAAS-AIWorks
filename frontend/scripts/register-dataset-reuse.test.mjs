// 등록 ① 데이터셋: 이 AAS 의 데이터셋 주소로 이미 등록된 데이터셋이 있을 때의 알림 · 이름 잠금 · 필수 셈. 의존 없음:  node --test scripts/register-dataset-reuse.test.mjs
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
const { aasFactsOf, checkDraft, newDraft, NO_READS } = await load("lib/register/draft.ts")
const { AssetInputView } = await load("components/works/register-form.tsx")
const { sample } = await load("lib/data-source/sample.ts")
const { aasDatasetUri, registeredDatasetsOf, reusableDataset, reuseNotice, withReusedName, loadRegisteredDatasets } = await load("lib/register/dataset-reuse.ts")
const { statusOf } = await load("lib/register/status-items.ts")

const query = (q) => ({ q, includeDeleted: false, limit: 50, offset: 0 })
const none = () => {}
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
const [item] = (await sample.hubItems(query("sample-tabular-molding"))).data.items
const env = (await sample.hubEnvironment(item.instance_key)).data.environment
const facts = aasFactsOf(env)

const URI = "urn:aas:dataset:pcb-etching-rate:v1.0"
const withUri = (uri) => ({
  ...env,
  submodels: env.submodels.map((sm) => {
    const isDataset = JSON.stringify(sm.idShort ?? "").toLowerCase().includes("dataset")
    if (!isDataset) return sm
    const rest = (sm.submodelElements ?? []).filter((e) => e.idShort !== "URIOfTheProduct")
    return { ...sm, submodelElements: [{ idShort: "Details", modelType: "SubmodelElementCollection", value: [{ idShort: "URIOfTheProduct", modelType: "Property", valueType: "xs:string", value: uri }] }, ...rest] }
  }),
})
const registered = [{ uri: URI, name: "ㄴㅁㅇ", versionCount: 4 }, { uri: "urn:aas:dataset:other", name: "다른 것", versionCount: 1 }]

function render(draft, reuse) {
  const shown = withReusedName(draft, reuse)
  const check = checkDraft(shown, env, facts, NO_READS)
  const html = renderToStaticMarkup(React.createElement(AssetInputView, { scope: 1, draft: shown, facts, check, reuse, showError: () => true, onTouch: none, onChange: none, onNext: none }))
  return { html, check, shown }
}

test("데이터셋 주소: 데이터셋 서브모델 안 URIOfTheProduct 를 얕은 것부터 읽고 앞뒤 공백을 뗀다", () => {
  assert.equal(aasDatasetUri(withUri(`  ${URI} `)), URI)
  assert.equal(aasDatasetUri({ submodels: [] }), null)
  assert.equal(aasDatasetUri(withUri("   ")), null, "값이 비면 없는 것")
})

test("읽기 답 → 줄: 주소 · 이름 · 판 수만 남기고, 꼴이 틀리면 null(지어내지 않음)", () => {
  const body = { items: [{ product_aas_identifier: URI, name: "ㄴㅁㅇ", version_count: 4, pair_count: 2 }, { product_aas_identifier: null, name: "주소 없음", version_count: 1 }] }
  assert.deepEqual(registeredDatasetsOf(body), [{ uri: URI, name: "ㄴㅁㅇ", versionCount: 4 }])
  assert.equal(registeredDatasetsOf({}), null)
  assert.equal(registeredDatasetsOf({ items: [{ name: 3 }] }), null)
  assert.equal(registeredDatasetsOf(null), null)
})

test("같은 주소가 있으면 그 데이터셋, 없거나 못 읽었으면 null", () => {
  assert.deepEqual(reusableDataset(registered, URI), registered[0])
  assert.equal(reusableDataset(registered, "urn:aas:dataset:없음"), null)
  assert.equal(reusableDataset(null, URI), null)
  assert.equal(reusableDataset(registered, null), null)
  assert.equal(reusableDataset([{ uri: URI, name: "  ", versionCount: 2 }], URI), null, "이름이 빈 줄은 잠글 이름이 없다")
})

test("알림 글: 이름 · 판 수 · 파일과 AAS 정보가 모두 같으면 기존 판 · 아니면 새 판", () => {
  assert.equal(
    reuseNotice(registered[0]),
    "이 AAS 의 데이터셋은 이미 등록돼 있어요 — 이름 〈ㄴㅁㅇ〉 · 판 4개. 파일과 AAS 의 데이터셋 정보가 모두 같으면 기존 판을 그대로 쓰고, 하나라도 다르면 새 판으로 들어가요.",
  )
})

test("① 데이터셋: 이미 등록돼 있으면 알림이 보이고 이름 칸이 기존 이름으로 잠긴다(읽기 전용 + 까닭 한 줄)", () => {
  const { html } = render({ ...newDraft(facts), dataset: { title: "내가 적은 이름", task: "Regression", summary: "", keywords: [] } }, registered[0])
  assert.match(html, /data-dataset-reuse/)
  assert.match(text(html), /이름 〈ㄴㅁㅇ〉 · 판 4개/)
  const input = html.match(/<input[^>]*id="register-1-dataset-title"[^>]*>/)[0]
  assert.match(input, /readOnly=""/)
  assert.match(input, /value="ㄴㅁㅇ"/)
  assert.doesNotMatch(html, /내가 적은 이름/, "잠긴 칸에는 직접 적은 이름이 보이지 않는다")
  assert.ok(text(html).includes("이미 등록된 데이터셋의 이름이라 바꿀 수 없어요."))
})

test("① 데이터셋: 등록된 것이 없으면 알림도 잠금도 없다(지금처럼 직접 적는다)", () => {
  const { html } = render(newDraft(facts), null)
  assert.doesNotMatch(html, /data-dataset-reuse/)
  const input = html.match(/<input[^>]*id="register-1-dataset-title"[^>]*>/)[0]
  assert.doesNotMatch(input, /readOnly/)
  assert.ok(!text(html).includes("바꿀 수 없어요"))
})

test("필수 셈: 잠긴 이름은 채운 것으로 친다 — 빈 이름이어도 「데이터셋 이름」 줄이 완료, 안 잠기면 미완료", () => {
  const empty = newDraft(facts)
  const free = checkDraft(withReusedName(empty, null), env, facts, NO_READS)
  assert.ok(free.missing.some((m) => m.key === "dataset.title"))
  const locked = checkDraft(withReusedName(empty, registered[0]), env, facts, NO_READS)
  assert.ok(!locked.missing.some((m) => m.key === "dataset.title"))
  const row = (c) => statusOf(empty, c).groups.find((g) => g.group === "dataset").items.find((i) => i.label === "데이터셋 이름")
  assert.equal(row(free).done, false)
  assert.equal(row(locked).done, true)
  assert.equal(statusOf(empty, locked).done, statusOf(empty, free).done + 1, "완료 수가 하나 늘어난다")
  const html = render(empty, registered[0]).html
  assert.ok(!text(html).includes("데이터셋 이름을 입력해 주세요"))
})

test("잠긴 이름이 길이 한도(100자)를 넘으면 보내는 이름만 잘라 점검이 막히지 않게 한다 — 칸에는 원래 이름", () => {
  const long = { uri: URI, name: "가".repeat(130), versionCount: 1 }
  const { check, html } = render(newDraft(facts), long)
  assert.ok(!check.missing.some((m) => m.key === "dataset.title"))
  assert.ok(html.includes(`value="${"가".repeat(130)}"`))
})

test("읽기: /api/registered-datasets?limit=200 중계 하나만 부르고, 실패 · 틀린 꼴은 null", async () => {
  const calls = []
  const ok = async (url) => (calls.push(url), { ok: true, json: async () => ({ items: [{ product_aas_identifier: URI, name: "ㄴㅁㅇ", version_count: 4 }] }) })
  assert.deepEqual(await loadRegisteredDatasets(ok), [{ uri: URI, name: "ㄴㅁㅇ", versionCount: 4 }])
  assert.deepEqual(calls, ["/api/registered-datasets?limit=200"])
  assert.equal(await loadRegisteredDatasets(async () => ({ ok: false })), null)
  assert.equal(await loadRegisteredDatasets(async () => { throw new Error("끊김") }), null)
  assert.equal(await loadRegisteredDatasets(async () => ({ ok: true, json: async () => ({}) })), null)
})
