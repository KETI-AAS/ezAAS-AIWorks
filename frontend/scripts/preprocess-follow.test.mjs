// 전처리 생성 호출이 끊겨도 작업 번호를 읽어 이어 간다(카드 0368).  node --test scripts/preprocess-follow.test.mjs
import assert from "node:assert/strict"
import { test } from "node:test"

import { load } from "./real-support.mjs"

const lib = await load("lib/training-dataset-engine.ts")
const api = await load("lib/api/dataset-engine.ts")

let now = 0
lib.generateClock.now = () => now
lib.generateClock.sleep = async (ms) => void (now += ms)

const session = (buildId) => ({ buildId, requirements: { model: { id: "reg-1", name: "시험 모델", task: "regression" } } })
const dataset = { ai_ready_dataset_id: "ard_t1", spec_id: "spec_t1" }

/** builds: 읽을 때마다 앞에서 하나씩, 마지막은 되풀이. post: generate 의 답 */
function serve({ post, builds = [] }) {
  const calls = []
  globalThis.fetch = async (url, init) => {
    const path = String(url).replace("/api/dataset-engine/", "")
    calls.push(`${init.method} ${path}`)
    if (init.method === "POST") return post()
    if (path.startsWith("mapping/datasets/")) return Response.json(dataset)
    return Response.json(builds.length > 1 ? builds.shift() : builds[0])
  }
  return { calls, posts: () => calls.filter((c) => c.startsWith("POST ")).length }
}
const step = (current_step, more = {}) => ({ current_step, ai_ready_dataset_id: null, last_validation: null, ...more })
const cut = () => Response.json({ error: { code: "dataset_engine.unreachable", message: "연결하지 못했어요" } }, { status: 503 })
const done = step("completed", { ai_ready_dataset_id: "ard_t1" })

/** 되묻기가 시작될 때까지. 오지 않으면 멈추지 않고 실패로 끝낸다. */
async function reached(condition) {
  for (const end = Date.now() + 2000; !condition(); await new Promise((ok) => setTimeout(ok, 1))) assert.ok(Date.now() < end, "되묻기가 시작되지 않았다")
}

test("중계 503 뒤에는 다시 POST 하지 않고 작업 번호를 읽어 끝난 데이터셋을 받는다", async () => {
  const net = serve({ post: cut, builds: [step("standard_ready"), step("standard_ready"), done] })
  let waited = 0
  const r = await lib.generateDataset(session("bld_t1"), () => waited++)
  assert.deepEqual([r.ok, r.dataset?.ai_ready_dataset_id, net.posts(), waited], [true, "ard_t1", 1, 1])
})

test("연결이 끊겨 fetch 가 던져도 같다", async () => {
  const net = serve({ post: () => Promise.reject(new TypeError("fetch failed")), builds: [done] })
  const r = await lib.generateDataset(session("bld_t2"))
  assert.deepEqual([r.ok, net.posts()], [true, 1])
})

test("409 는 글자가 아니라 작업 상태로 가른다", async () => {
  const conflict = () => Response.json({ detail: { message: "지어낸 거절 글" } }, { status: 409 })
  serve({ post: conflict, builds: [done] })
  assert.equal((await lib.generateDataset(session("bld_t3"))).ok, true)
  serve({ post: conflict, builds: [step("mapping_confirmed")] })
  assert.deepEqual(await lib.generateDataset(session("bld_t4")), { ok: false, issues: ["지어낸 거절 글"] })
})

test("검증 실패는 까닭을 주고, 끝난 실패는 다시 해 볼 수 있다", async () => {
  const net = serve({ post: cut, builds: [step("validation_failed", { last_validation: { issues: [{ severity: "error", message: "시험 까닭" }, { severity: "warning", message: "주의" }] } })] })
  assert.deepEqual(await lib.generateDataset(session("bld_t5")), { ok: false, issues: ["시험 까닭"] })
  await lib.generateDataset(session("bld_t5"))
  assert.equal(net.posts(), 2)
})

test("시작되지 않은 작업은 짧은 상한에서 끝낸다", async () => {
  serve({ post: cut, builds: [step("mapping_confirmed")] })
  const from = now
  const r = await lib.generateDataset(session("bld_t6"))
  assert.match(r.issues[0], /시작되지 않은 것 같아요/)
  assert.ok(now - from <= 3 * 60_000, String(now - from))
})

test("31분 상한 뒤에는 다시 들어와도 POST 하지 않고, 상태 다시 확인은 읽기만 한다", async () => {
  const builds = [step("standard_ready")]
  const net = serve({ post: cut, builds })
  const from = now
  const r = await lib.generateDataset(session("bld_t7"))
  assert.deepEqual([r.ok, r.stalled], [false, true])
  assert.ok(now - from >= 31 * 60_000)
  assert.equal((await lib.generateDataset(session("bld_t7"))).stalled, true)
  assert.equal(await lib.checkGenerate(session("bld_t7")), null)
  builds[0] = done
  assert.equal((await lib.checkGenerate(session("bld_t7"))).ok, true)
  assert.equal(net.posts(), 1)
})

test("만드는 중에 다시 들어오면 같은 약속을 잇고 기다리는 중을 바로 안다", async () => {
  let release
  const sleep = lib.generateClock.sleep
  const builds = [step("standard_ready")]
  const n2 = serve({ post: cut, builds })
  lib.generateClock.sleep = () => new Promise((ok) => (release = ok))
  const first = lib.generateDataset(session("bld_t8"))
  await reached(() => release)
  let waited = 0
  const second = lib.generateDataset(session("bld_t8"), () => waited++)
  assert.equal(second, first)
  assert.equal(waited, 1)
  builds[0] = done
  release()
  assert.equal((await second).ok, true)
  assert.equal(n2.posts(), 1)
  lib.generateClock.sleep = sleep
})

test("중계는 작업 읽기 GET 을 통과시킨다", async () => {
  process.env.DATASET_ENGINE_URL = "http://dataset.test"
  const route = await load("app/api/dataset-engine/[...path]/route.ts")
  const seen = []
  globalThis.fetch = async (url) => (seen.push(String(url)), Response.json(step("standard_ready")))
  const res = await route.GET(new Request("http://front.test/api/dataset-engine/mapping/builds/bld_t9"), { params: Promise.resolve({ path: ["mapping", "builds", "bld_t9"] }) })
  assert.deepEqual([res.status, seen], [200, ["http://dataset.test/api/v1/mapping/builds/bld_t9"]])
  assert.equal(typeof api.mapping.build, "function")
})

test("만드는 중에 다시 확정해도 결정 · 생성을 또 보내지 않고, 결정을 바꾸면 막는다", async () => {
  const builds = [step("standard_ready")]
  let release
  lib.generateClock.sleep = () => new Promise((ok) => (release = ok))
  const calls = []
  globalThis.fetch = async (url, init) => {
    const path = String(url)
    calls.push(`${init.method} ${path}`)
    if (path.endsWith("/decisions")) return Response.json({ ready_to_confirm: true, blocking_issues: [] })
    if (path.endsWith("/confirm")) return Response.json({ spec_id: "spec_t1", spec_hash: "h" })
    if (path.endsWith("/generate")) return cut()
    if (path.includes("/datasets/")) return Response.json(dataset)
    return Response.json(builds[0])
  }
  const sent = (end) => calls.filter((c) => c.endsWith(end)).length
  const s = session("bld_c1")
  const row = { inputId: "in_1", column: "a", primary: "a", status: "auto", required: true, candidates: [], decision: "apply" }
  assert.deepEqual(await lib.confirmMapping(s, [row]), { ok: true, specId: "spec_t1" })
  const first = lib.generateDataset(s)
  await reached(() => release)

  assert.deepEqual(await lib.confirmMapping(s, [row]), { ok: true, specId: "spec_t1" })
  assert.equal(lib.generateDataset(s), first)
  const changed = await lib.confirmMapping(s, [{ ...row, column: "b", status: "review" }])
  assert.equal(changed.ok, false)
  assert.match(changed.issues[0], /아직 끝나지 않았어요/)
  assert.deepEqual([sent("/decisions"), sent("/confirm"), sent("/generate")], [1, 1, 1])

  builds[0] = done
  release()
  assert.equal((await first).ok, true)
  await lib.confirmMapping(s, [{ ...row, column: "b", status: "review" }])
  assert.equal(sent("/decisions"), 2, "끝난 뒤 바꾼 결정은 서비스로 보낸다")
})
