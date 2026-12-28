// 등록 첫 단계(Hub 목록 → AAS 트리 → 고르기). 의존 없음:  node --test scripts/hub-pick.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")

// node 24 는 .ts 를 그대로 읽는다. 더하는 것은 「@/」 · 확장자 없는 경로, 그리고 이미 있는 typescript 로 .tsx 풀기다.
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
const query = (q) => ({ q, includeDeleted: false, limit: 50, offset: 0 })

test("견본 AAS 는 트리 부품이 읽는 꼴이다 — 줄마다 하위 모델 둘이 셸 아래에 나온다", async () => {
  const { sample } = await load("lib/data-source/sample.ts")
  const { parseAasTree } = await load("lib/aas/parse-aas-tree.ts")
  const { items } = (await sample.hubItems(query(""))).data
  assert.equal(items.length, 7)
  const tabular = (await sample.hubEnvironment(7)).data.environment
  assert.deepEqual(parseAasTree(tabular).children[0].children.map((node) => [node.type, node.label]), [["Submodel", "AIModelNameplate"], ["Submodel", "AIDataset"]])
  for (const item of items.slice(0, 6)) {
    const { environment } = (await sample.hubEnvironment(item.instance_key)).data
    const [shell, ...rest] = parseAasTree(environment).children
    assert.deepEqual(rest, [], item.name)
    assert.deepEqual(shell.children.map((node) => [node.type, node.label]), [["Submodel", "SampleImported"], ["Submodel", "SampleMeta"]], item.name)
    assert.ok(shell.children.every((node) => node.children.length > 0), item.name)
  }
})

test("견본 찾기는 서비스와 같은 넷(이름 · AAS 번호 · idShort · 항목 번호)으로 걸리고, 시연 낱말만 다른 답을 낸다", async () => {
  const { sample } = await load("lib/data-source/sample.ts")
  const keys = async (q) => (await sample.hubItems(query(q))).data.items.map((item) => item.instance_key)
  assert.deepEqual(await keys(""), [1, 2, 3, 4, 5, 6, 7])
  assert.deepEqual(await keys("세그멘테이션"), [2])
  assert.deepEqual(await keys("URN:AAS:surface-seg:v3"), [2])
  assert.deepEqual(await keys("motor-lstm"), [4])
  assert.ok((await keys("5")).includes(5))
  assert.deepEqual(await keys("zzz"), [])

  const failed = await sample.hubItems(query("오류"))
  assert.equal(failed.state, "error")
  assert.ok(failed.error.message)

  const only = async (q) => {
    const { items } = (await sample.hubItems(query(q))).data
    assert.equal(items.length, 1, q)
    return { item: items[0], answer: await sample.hubEnvironment(items[0].instance_key) }
  }
  assert.equal((await only("트리 오류")).answer.state, "error")
  assert.equal((await only("너무 큼")).answer.data.environment_omitted, "too_large")
  assert.deepEqual((await only("빈 트리")).answer.data.environment.submodels, [])
  assert.equal((await only("주소 없음")).item.product_uri_missing, true)
})

const hubItem = (change = {}) => ({
  instance_key: 7,
  name: "시험 항목",
  aas_identifier: "urn:test:7",
  aas_id_short: "test-7",
  asset_id: null,
  platform: "test",
  updated_at: "2026-12-10T10:00:00+09:00",
  contains: ["AID", "AIMN"],
  submodel_count: 2,
  status: "success",
  deleted: false,
  ...change,
})

test("찾기는 300 ms 안에 다시 치면 한 번만 나가고, 늦게 온 앞 답은 버린다", async (t) => {
  const { latestOnly, SEARCH_DELAY_MS } = await load("lib/works/register-hub-pick.ts")
  assert.equal(SEARCH_DELAY_MS, 300)
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const settle = () => new Promise((done) => setImmediate(done))

  const calls = []
  const asker = latestOnly((q) => new Promise((resolve, reject) => calls.push({ q, resolve, reject })))
  const got = []
  const on = { done: (answer) => got.push(answer) }

  asker.run("a", 300, on)
  t.mock.timers.tick(200)
  asker.run("ab", 300, on)
  t.mock.timers.tick(299)
  assert.equal(calls.length, 0)
  t.mock.timers.tick(1)
  assert.deepEqual(calls.map((c) => c.q), ["ab"])

  asker.run("abc", 300, on)
  t.mock.timers.tick(300)
  calls[1].resolve({ state: "ok", data: "abc" })
  await settle()
  calls[0].resolve({ state: "ok", data: "ab" })
  await settle()
  assert.deepEqual(got, [{ state: "ok", data: "abc" }])

  asker.run("끊김", 0, on)
  t.mock.timers.tick(0)
  calls[2].reject(new TypeError("fetch failed"))
  await settle()
  assert.deepEqual(got[1], { state: "error", error: { status: 0, code: "hub.unreachable", message: "" } })

  asker.run("떠남", 0, on)
  t.mock.timers.tick(0)
  asker.cancel()
  calls[3].resolve({ state: "ok", data: "떠남" })
  await settle()
  assert.equal(got.length, 2)
})

test("계속할 수 있는 것은 모델과 데이터셋이 다 있고, 제품 주소가 있고, AAS 를 읽은 항목뿐이다", async () => {
  const { blockReason, pickedOf, treeViewOf } = await load("lib/works/register-hub-pick.ts")
  assert.equal(blockReason(hubItem()), null)
  assert.equal(blockReason(hubItem({ contains: ["AI ModelNameplate", "AI Dataset"] })), null)
  assert.match(blockReason(hubItem({ contains: ["AIMN"] })), /둘 다 있는 항목만/)
  assert.match(blockReason(hubItem({ contains: ["AI Dataset"] })), /둘 다 있는 항목만/)
  assert.match(blockReason(hubItem({ product_uri_missing: true })), /URIOfTheProduct 값이 없어/)
  assert.equal(blockReason(hubItem({ product_uri_missing: false })), null)

  const environment = { submodels: [{ idShort: "A" }] }
  const read = (change) => treeViewOf({ state: "ok", data: { instance_key: 7, deleted: false, ...change } })
  assert.deepEqual(read({ environment }), { kind: "ok", environment })
  assert.deepEqual(read({ environment: { submodels: [] } }), { kind: "empty" })
  assert.deepEqual(read({ environment: null }), { kind: "empty" })
  assert.deepEqual(read({ environment: null, environment_omitted: "too_large" }), { kind: "too_large" })
  assert.deepEqual(treeViewOf({ state: "ok", data: null }), { kind: "error", message: null })
  assert.deepEqual(treeViewOf({ state: "unavailable" }), { kind: "error", message: null })

  const view = { kind: "ok", environment }
  assert.deepEqual(pickedOf(hubItem(), view), { item: hubItem(), environment })
  assert.equal(pickedOf(hubItem({ product_uri_missing: true }), view), null)
  assert.equal(pickedOf(hubItem({ contains: ["AID"] }), view), null)
  for (const kind of ["loading", "empty", "too_large", "error"]) assert.equal(pickedOf(hubItem(), { kind }), null, kind)
})

test("목록 넷 · 트리 넷 상태가 저마다의 글과 단추로 그려진다", async () => {
  const React = require("react")
  const { renderToStaticMarkup } = require("react-dom/server")
  const { listViewOf, treeViewOf } = await load("lib/works/register-hub-pick.ts")
  const { HubList } = await load("components/works/register-hub/hub-list.tsx")
  const { HubTree } = await load("components/works/register-hub/hub-tree.tsx")
  const { sample } = await load("lib/data-source/sample.ts")
  const none = () => {}
  const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")

  const list = (view, q = "") => text(renderToStaticMarkup(React.createElement(HubList, { query: q, view, openKey: null, fetchedKey: null, onQuery: none, onFetch: none, onRetry: none })))
  assert.match(list({ kind: "loading" }), /Hub 목록을 불러오는 중이에요/)
  assert.doesNotMatch(list({ kind: "loading" }), /가져오기/)
  assert.match(list(listViewOf(await sample.hubItems(query("zzz"))), "zzz"), /검색 결과가 없어요\./)
  assert.match(list(listViewOf(await sample.hubItems(query("")))), /용접 비드 품질 검사 패키지 2026-11-23 가져오기 →/)
  const listError = list(listViewOf(await sample.hubItems(query("오류"))), "오류")
  assert.match(listError, /Hub 목록을 불러오지 못했어요 견본에서 일부러 낸 오류예요\. 다시 시도/)

  const tree = (item, view) => renderToStaticMarkup(React.createElement(HubTree, { item, view, onRetry: none, onContinue: none }))
  const continueOff = (html) => /<button[^>]*\sdisabled=""[^>]*>이 항목으로 계속/.test(html)
  const of = async (q) => {
    const [item] = (await sample.hubItems(query(q))).data.items
    const html = tree(item, treeViewOf(await sample.hubEnvironment(item.instance_key)))
    return { html, seen: text(html) }
  }

  const ready = await of("")
  assert.match(ready.seen, /AAS 구조 용접 비드 품질 검사 패키지/)
  assert.match(ready.seen, /SampleImported.*SampleMeta/)
  assert.equal(continueOff(ready.html), false)

  const loading = tree(hubItem(), { kind: "loading" })
  assert.match(text(loading), /AAS를 불러오는 중이에요/)
  assert.equal(continueOff(loading), true)

  for (const [q, words] of [
    ["빈 트리", /이 AAS에는 내용이 없어요/],
    ["트리 오류", /AAS를 불러오지 못했어요 견본에서 일부러 낸 오류예요\. 다시 시도/],
    ["너무 큼", /AAS 구조가 너무 커서 화면에 불러오지 못했어요/],
    ["주소 없음", /SampleImported.*모델 명판에 URIOfTheProduct 값이 없어 등록할 수 없어요\./],
    ["surface-seg", /SampleImported.*모델과 데이터셋이 둘 다 있는 항목만 등록할 수 있어요\./],
  ]) {
    const got = await of(q)
    assert.match(got.seen, words, q)
    assert.equal(continueOff(got.html), true, q)
  }
})

// 등록 화면 AAS 트리: 처음엔 서브모델 이름까지만 열고, 찾기는 맞은 줄과 그 위 줄만 남긴다.
const leaf = (id, type, label, value) => ({ id, type, label, value })
const tree = () => ({
  id: "env", type: "Environment", label: "AAS Environment",
  children: [
    { id: "aas", type: "AssetAdministrationShell", label: "Shell", children: [
      { id: "sm1", type: "Submodel", label: "AIModelNameplate", children: [leaf("p1", "Property", "ModelName", "car-detector"), leaf("p2", "Property", "Version", "1.0")] },
      { id: "sm2", type: "Submodel", label: "AIDataset", children: [leaf("p3", "Property", "RowCount", "120")] },
    ] },
    { id: "cds", type: "Group", label: "ConceptDescriptions", children: [{ id: "cd1", type: "ConceptDescription", label: "ModelNameCD" }] },
  ],
})

test("등록 트리 처음 열림 — 뿌리와 AAS 만 열려 서브모델 이름까지 보이고 ConceptDescriptions 묶음은 닫힌다", async () => {
  const { openToSubmodels } = await load("lib/aas/filter-tree.ts")
  const t = tree()
  assert.deepEqual([t, t.children[0], t.children[0].children[0], t.children[1]].map(openToSubmodels), [true, true, false, false])
})

test("트리 찾기 — 맞은 줄과 그 위 줄만 남고 가는 길만 열린다 · 대소문자 무시 · 값으로도 찾는다", async () => {
  const { filterTree } = await load("lib/aas/filter-tree.ts")
  const byValue = filterTree(tree(), "CAR-DET")
  assert.equal(byValue.hits, 1)
  assert.deepEqual(byValue.root.children.map((n) => n.id), ["aas"])
  assert.deepEqual(byValue.root.children[0].children.map((n) => n.id), ["sm1"])
  assert.deepEqual(byValue.root.children[0].children[0].children.map((n) => n.id), ["p1"])
  assert.deepEqual([...byValue.open].sort(), ["aas", "env", "sm1"])

  const byName = filterTree(tree(), "modelname")
  assert.equal(byName.hits, 3) // AIModelNameplate · ModelName · ModelNameCD
  assert.deepEqual(byName.root.children[0].children[0].children.map((n) => n.id), ["p1"], "아래에도 맞은 줄이 있으면 맞은 가지만")
  assert.equal(byName.open.has("sm1"), true)
  const leafOnly = filterTree(tree(), "aidataset")
  assert.deepEqual(leafOnly.root.children[0].children[0].children.map((n) => n.id), ["p3"], "아래에 맞은 줄이 없으면 아래를 다 둔다")
  assert.equal(leafOnly.open.has("sm2"), false, "그 줄은 닫힌 채")

  const none = filterTree(tree(), "없는말")
  assert.deepEqual([none.root, none.hits], [null, 0])
  const blank = filterTree(tree(), "  ")
  assert.equal(blank.root.children.length, 2)
  assert.equal(blank.open.size, 0)
})

test("이미 등록된 Instance 는 넓은 줄 · 좁은 줄에 표시되고 고르면 알리며, 계속하기는 막지 않는다", async () => {
  const React = require("react")
  const { renderToStaticMarkup } = require("react-dom/server")
  const { listViewOf, treeViewOf } = await load("lib/works/hub-pick.ts")
  const { HubList } = await load("components/works/hub-pick/hub-list.tsx")
  const { HubTree } = await load("components/works/hub-pick/hub-tree.tsx")
  const { sample } = await load("lib/data-source/sample.ts")
  const none = () => {}
  const text = (el) => renderToStaticMarkup(el).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")

  const answer = await sample.hubItems(query("이미 등록"))
  const [item] = answer.data.items
  const view = listViewOf({ ok: true, data: answer.data })
  const environment = treeViewOf({ ok: true, data: (await sample.hubEnvironment(item.instance_key)).data })
  const list = (wide, items) => text(React.createElement(HubList, { wide, query: "", view: { ...view, items }, openKey: null, fetchedKey: null, onQuery: none, onFetch: none, onRetry: none }))
  const tree = (it, v) => React.createElement(HubTree, { item: it, view: v, onRetry: none, onContinue: none })

  for (const wide of [true, false]) {
    assert.match(list(wide, [item]), /이미 등록됨/, `wide=${wide}`)
    // 모름(null) · 아님 · 옛 응답(칸 없음)은 아무것도 보이지 않는다.
    for (const already_registered of [null, false, undefined]) assert.doesNotMatch(list(wide, [{ ...item, already_registered }]), /이미 등록됨/)
  }
  for (const v of [{ kind: "loading" }, environment]) assert.match(text(tree(item, v)), /이미 등록된 Instance예요\. 이대로 등록하면 거절될 수 있어요\./)
  assert.doesNotMatch(text(tree({ ...item, already_registered: null }, environment)), /이미 등록된 Instance예요/)
  assert.doesNotMatch(renderToStaticMarkup(tree(item, environment)), /<button[^>]*\sdisabled=""[^>]*>이 항목으로 계속/)
})
