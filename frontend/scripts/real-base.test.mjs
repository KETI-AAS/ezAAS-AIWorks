// 실제 어댑터 바탕 시험: 주소 · 「누가」 머리글 · 닿지 못함 · connection 순서. 가짜 fetch 사용.
// 의존 없음:  node --test scripts/real-base.test.mjs
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"

import { ENGINE, REGISTRY, fakeFetch, load, root, setEnv } from "./real-support.mjs"

const { listCatalogModels } = await load("lib/registry/catalog.ts")
const { ConfigError, registryEngineUrl } = await load("lib/config.ts")
const { engineGet } = await load("lib/data-source/real/engine-get.ts")

test("목록은 등록 서비스 주소의 /catalog/models?limit=200 을 부르고 행위자 머리글을 붙인다", async () => {
  setEnv()
  const f = fakeFetch({ "/catalog/models?limit=200": { items: [] } })
  try {
    const r = await listCatalogModels()
    assert.deepEqual(r, { kind: "ok", data: [] })
    assert.equal(f.calls.length, 1)
    assert.equal(f.calls[0].url, `${REGISTRY}/catalog/models?limit=200`)
    assert.equal(f.calls[0].headers["x-actor-user-id"], "7")
  } finally {
    f.restore()
  }
})

test("서버 사이 비밀 머리글은 등록 서비스에만 붙고 엔진에는 붙지 않는다", async () => {
  setEnv({ AIWORKS_RELAY_TOKEN: "test-token" })
  const f = fakeFetch({ "/a": { ok: 1 }, "/b": { ok: 1 } })
  try {
    await engineGet("registry", "/a")
    await engineGet("engine", "/b")
    assert.equal(f.calls[0].url, `${REGISTRY}/a`)
    assert.equal(f.calls[0].headers["x-aiworks-relay-token"], "test-token")
    assert.equal(f.calls[1].url, `${ENGINE}/b`)
    assert.equal(f.calls[1].headers["x-aiworks-relay-token"], undefined)
    assert.equal(f.calls[1].headers["x-actor-user-id"], "7")
  } finally {
    f.restore()
    setEnv()
  }
})

test("행위자 값이 없으면 머리글을 붙이지 않는다(지어내지 않는다)", async () => {
  setEnv({ DEPLOY_ENGINE_DEV_ACTOR_USER_ID: undefined })
  const f = fakeFetch({ "/a": { ok: 1 } })
  try {
    await engineGet("registry", "/a")
    assert.equal(f.calls[0].headers["x-actor-user-id"], undefined)
  } finally {
    f.restore()
    setEnv()
  }
})

test("주소가 비면 ConfigError 이고, 읽기는 fetch 를 부르지 않고 닿지 못함으로 답한다", async () => {
  setEnv({ REGISTRY_ENGINE_URL: undefined, DEPLOY_ENGINE_URL: "" })
  const f = fakeFetch({})
  try {
    assert.throws(() => registryEngineUrl(), ConfigError)
    assert.deepEqual(await listCatalogModels(), { kind: "unreachable" })
    assert.equal(await engineGet("registry", "/x"), null)
    assert.equal(await engineGet("engine", "/x"), null)
    assert.equal(f.calls.length, 0)
  } finally {
    f.restore()
    setEnv()
  }
})

test("서비스에 닿지 못하면 unreachable · engineGet 은 null", async () => {
  setEnv()
  const f = fakeFetch({ "/catalog/models?limit=200": "throw", "/x": "throw" })
  try {
    assert.deepEqual(await listCatalogModels(), { kind: "unreachable" })
    assert.equal(await engineGet("engine", "/x"), null)
  } finally {
    f.restore()
  }
})

test("서비스 오류 상태는 오류로, 꼴이 틀리면 지어내지 않고 오류로 답한다", async () => {
  setEnv()
  const f = fakeFetch({ "/catalog/models?limit=200": { status: 503, body: { error: { code: "down", message: "m" } } } })
  try {
    assert.deepEqual(await listCatalogModels(), { kind: "error", code: "down", message: "m" })
  } finally {
    f.restore()
  }
  const g = fakeFetch({ "/catalog/models?limit=200": { items: [{ name: "x" }] } })
  try {
    assert.equal((await listCatalogModels()).kind, "error")
  } finally {
    g.restore()
  }
})

test("real.ts 는 읽는 물음마다 connection() 을 먼저 부른다", () => {
  const src = readFileSync(join(root, "lib/data-source/real.ts"), "utf8")
  assert.match(src, /await import\("next\/server"\)/)
  assert.match(src, /await connection\(\)\s*\n\s*return read\(/)
  for (const q of ["catalog", "model", "dataset", "pair", "aasEdit"]) assert.match(src, new RegExp(`\\n  ${q}: reading\\(`), `${q} 이 reading() 을 거치지 않는다`)
})
