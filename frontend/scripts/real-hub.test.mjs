// 실제 자료 어댑터 — Hub 읽기. 가짜 fetch 로 주소 · 머리글 · 오류 · 꼴을 본다. 서비스 · 네트워크 없음.
// 의존 없음:  node --test scripts/real-hub.test.mjs
import assert from "node:assert/strict"
import { existsSync, statSync } from "node:fs"
import { registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { afterEach, beforeEach, test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")

// next/server 는 요청 범위 밖에서 connection() 이 던진다 — 부른 순서만 남기는 대역으로 바꾼다.
const connectionStub =
  "data:text/javascript," +
  encodeURIComponent("export const connection = async () => { (globalThis.__events ??= []).push('connection') }")

registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/server") return { url: connectionStub, shortCircuit: true }
    let base = null
    if (spec.startsWith("@/")) base = join(root, spec.slice(2))
    else if (spec.startsWith(".") && context.parentURL?.startsWith("file:") && !context.parentURL.includes("node_modules"))
      base = resolve(dirname(fileURLToPath(context.parentURL)), spec)
    if (base)
      for (const c of [`${base}.ts`, join(base, "index.ts")])
        if (existsSync(c) && statSync(c).isFile()) return { url: pathToFileURL(c).href, shortCircuit: true }
    return next(spec, context)
  },
})

const { hub, hubItems, hubEnvironment } = await import(pathToFileURL(join(root, "lib/data-source/real-hub.ts")).href)

const BASE = "http://registry.test:9000"
const realFetch = globalThis.fetch
const saved = {}
let calls
let reply

const reset = (name, value) => {
  if (!(name in saved)) saved[name] = process.env[name]
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}

beforeEach(() => {
  calls = []
  reply = () => new Response("{}", { status: 200 })
  globalThis.__events = []
  reset("REGISTRY_ENGINE_URL", `${BASE}/`)
  reset("DEPLOY_ENGINE_DEV_ACTOR_USER_ID", "7")
  reset("AIWORKS_RELAY_TOKEN", undefined)
  globalThis.fetch = async (url, init) => {
    globalThis.__events.push("fetch")
    calls.push({ url: String(url), init })
    return reply(String(url))
  }
})
afterEach(() => {
  globalThis.fetch = realFetch
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
})

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
const syncOf = () => ({ as_of: null, stalled: null, consecutive_failures: null, last_attempt_at: null, last_error: null, newest_hub_updated_at: null })
const listOf = (items) => ({ items, total: items.length, total_not_deleted: items.length, limit: 50, offset: 0, sync: syncOf() })
const itemOf = (n) => ({
  instance_key: n, name: `시험 설비 ${n}`, aas_identifier: null, aas_id_short: null, asset_id: null, platform: "sample",
  updated_at: null, contains: ["Nameplate"], submodel_count: 1, status: null, deleted: false,
})
const query = (change = {}) => ({ q: "", includeDeleted: false, limit: 50, offset: 0, ...change })

test("hub(): 빈 ok — 등록 화면 문이 열린다", async () => {
  assert.deepEqual(await hub(), { state: "ok", data: { instances: [], initialStates: {} } })
  assert.equal(calls.length, 0)
})

test("hubItems: 주소 · 쿼리 · 머리글, connection 이 fetch 보다 먼저", async () => {
  reply = () => json(listOf([itemOf(1)]))
  const got = await hubItems(query({ q: "  가나다 ", limit: 20, offset: 40 }))
  assert.equal(got.state, "ok")
  assert.equal(got.data.items[0].instance_key, 1)
  assert.deepEqual(globalThis.__events, ["connection", "fetch"])
  assert.equal(calls.length, 1)
  const url = new URL(calls[0].url)
  assert.equal(`${url.origin}${url.pathname}`, `${BASE}/hub-instances`)
  assert.equal(url.searchParams.get("q"), "가나다")
  assert.equal(url.searchParams.get("limit"), "20")
  assert.equal(url.searchParams.get("offset"), "40")
  assert.equal(url.searchParams.get("include_deleted"), "false")
  const h = new Headers(calls[0].init.headers)
  assert.equal(h.get("x-actor-user-id"), "7")
  assert.equal(h.get("x-aiworks-relay-token"), null)
  assert.equal(calls[0].init.cache, "no-store")
})

test("hubItems: 빈 찾기는 q 를 보내지 않고, 지워진 것은 물을 때만, 중계 비밀은 설정됐을 때만", async () => {
  reply = () => json(listOf([]))
  reset("AIWORKS_RELAY_TOKEN", "test-token")
  await hubItems(query({ q: "   ", includeDeleted: true }))
  const url = new URL(calls[0].url)
  assert.equal(url.searchParams.has("q"), false)
  assert.equal(url.searchParams.get("include_deleted"), "true")
  assert.equal(new Headers(calls[0].init.headers).get("x-aiworks-relay-token"), "test-token")
})

test("hubItems: 503 → error(서비스 코드 그대로), 닿지 못함 → error", async () => {
  reply = () => json({ error: { code: "registration.service_busy", message: "잠시 뒤" } }, 503)
  assert.deepEqual(await hubItems(query()), { state: "error", error: { status: 503, code: "registration.service_busy", message: "잠시 뒤" } })
  reply = () => new Response("down", { status: 502 })
  const e = await hubItems(query())
  assert.equal(e.state, "error")
  assert.equal(e.error.code, "http.502")
  globalThis.fetch = async () => {
    throw new TypeError("fetch failed")
  }
  const u = await hubItems(query())
  assert.equal(u.state, "error")
  assert.equal(u.error.code, "registration.service_unreachable")
})

test("hubItems: 꼴이 틀리면 hub.bad_shape", async () => {
  reply = () => json({ items: "x" })
  assert.equal((await hubItems(query())).error.code, "hub.bad_shape")
  reply = () => json(listOf([{ instance_key: "1", name: "a", contains: [] }]))
  assert.equal((await hubItems(query())).error.code, "hub.bad_shape")
  reply = () => new Response("<html>", { status: 200 })
  assert.equal((await hubItems(query())).error.code, "hub.bad_shape")
})

test("hubItems: 서비스 주소가 없으면 던지지 않고 error", async () => {
  reset("REGISTRY_ENGINE_URL", undefined)
  const got = await hubItems(query())
  assert.equal(got.state, "error")
  assert.equal(got.error.code, "registration.not_configured")
  assert.equal(calls.length, 0)
})

const envOf = (key) => ({ instance_key: key, deleted: false, environment: { assetAdministrationShells: [], submodels: [] } })

test("hubEnvironment: 주소 · 머리글 · 정상 답", async () => {
  reply = () => json(envOf(12))
  const got = await hubEnvironment(12)
  assert.equal(got.state, "ok")
  assert.equal(got.data.instance_key, 12)
  assert.deepEqual(globalThis.__events, ["connection", "fetch"])
  assert.equal(calls[0].url, `${BASE}/hub-instances/12/environment`)
  assert.equal(new Headers(calls[0].init.headers).get("x-actor-user-id"), "7")
})

test("hubEnvironment: 404 hub_instance_not_found → ok(null), 다른 404 · 503 → error", async () => {
  reply = () => json({ error: { code: "registration.hub_instance_not_found", message: "없음" } }, 404)
  assert.deepEqual(await hubEnvironment(99), { state: "ok", data: null })
  reply = () => json({ error: { code: "registration.something_else", message: "조건 밖" } }, 404)
  assert.deepEqual(await hubEnvironment(99), { state: "error", error: { status: 404, code: "registration.something_else", message: "조건 밖" } })
  reply = () => json({ error: { code: "registration.service_busy", message: "잠시 뒤" } }, 503)
  assert.equal((await hubEnvironment(99)).state, "error")
})

test("hubEnvironment: 구조 없음은 too_large 일 때만 정상, 그 밖의 꼴 · 키는 error", async () => {
  reply = () => json({ instance_key: 3, deleted: false, environment: null, environment_omitted: "too_large" })
  assert.equal((await hubEnvironment(3)).state, "ok")
  reply = () => json({ instance_key: 3, deleted: false, environment: null })
  assert.equal((await hubEnvironment(3)).error.code, "hub.bad_shape")
  reply = () => json({ instance_key: 3, environment: { submodels: [] } })
  assert.equal((await hubEnvironment(3)).error.code, "hub.bad_shape")
  calls.length = 0
  for (const key of [0, -1, 1.5, Number.NaN]) assert.equal((await hubEnvironment(key)).error.code, "registration.bad_request")
  assert.equal(calls.length, 0)
})
