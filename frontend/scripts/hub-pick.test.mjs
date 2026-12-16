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
  assert.equal(items.length, 6)
  for (const item of items) {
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
  assert.deepEqual(await keys(""), [1, 2, 3, 4, 5, 6])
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
  const { latestOnly, SEARCH_DELAY_MS } = await load("lib/works/hub-pick.ts")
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
  const { blockReason, pickedOf, treeViewOf } = await load("lib/works/hub-pick.ts")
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
  const { listViewOf, treeViewOf } = await load("lib/works/hub-pick.ts")
  const { HubList } = await load("components/works/hub-pick/hub-list.tsx")
  const { HubTree } = await load("components/works/hub-pick/hub-tree.tsx")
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

test("「이 항목으로 계속」 이 켜지는 견본 항목은 전부 2단계가 받는 줄로 이어진다", async (t) => {
  const { sample } = await load("lib/data-source/sample.ts")
  const { blockReason } = await load("lib/works/hub-pick.ts")
  const { legacyInstanceOf } = await load("lib/works/hub-pick-legacy.ts")
  const { instances, initialStates } = (await sample.hub()).data

  t.mock.timers.enable({ apis: ["setTimeout"] })
  const after = async (answer) => {
    t.mock.timers.tick(2000)
    return (await answer).data
  }

  let continuable = 0
  for (const q of ["", "느림", "빈 트리", "트리 오류", "너무 큼", "주소 없음"]) {
    for (const item of (await after(sample.hubItems(query(q)))).items) {
      if (blockReason(item)) continue
      const instance = legacyInstanceOf({ item, environment: {} }, instances)
      assert.equal(instance?.kind, "combined", item.name)
      assert.ok(initialStates[instance.id], item.name)
      continuable += 1
    }
  }
  assert.ok(continuable > 0)
})
