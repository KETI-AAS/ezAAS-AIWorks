// 학습 2 · 3단계(올리기 · 자동 전처리): DatasetEngine 중계 허용 목록 · 머리글 · 포트 순서 · 기다림 · 막힘 글 그대로 · 다시 읽기. 화면 그리기 시험은 training.test.mjs 에 있다.
// 가짜 fetch · 지어낸 값만. 회사 열 이름 · 값은 쓰지 않는다.   node --test scripts/dataset-prep.test.mjs
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { existsSync, statSync } from "node:fs"
import { registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
registerHooks({
  resolve(spec, context, next) {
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

const load = (path) => import(pathToFileURL(join(root, path)).href)

const DS = "http://dataset.test"
const env = (extra = {}) => {
  process.env.DATASET_ENGINE_URL = DS
  process.env.REGISTRY_ENGINE_URL = "http://registry.test"
  process.env.DEPLOY_ENGINE_URL = "http://engine.test"
  process.env.DEPLOY_ENGINE_DEV_ACTOR_USER_ID = "7"
  process.env.AIWORKS_RELAY_TOKEN = "fake-relay-token"
  for (const [k, v] of Object.entries(extra)) v === undefined ? delete process.env[k] : (process.env[k] = v)
}

/**
 * 전역 fetch 를 가짜로 낀다. routes 의 열쇠는 「METHOD 경로(쿼리 포함, 주소 앞의 서버 이름은 뗌)」.
 * 값: 객체(JSON 200) | { status, body } | 함수(call) → 위 꼴 또는 약속 | "throw"(연결 실패). 없으면 404.
 */
function fake(routes) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    const method = (init.method ?? "GET").toUpperCase()
    const key = `${method} ${String(url).replace(/^https?:\/\/[^/]+/, "")}`
    const headers = Object.fromEntries(new Headers(init.headers ?? {}).entries())
    const call = { method, key, url: String(url), headers, body: init.body }
    calls.push(call)
    let hit = routes[key]
    if (typeof hit === "function") hit = await hit(call)
    if (hit === "throw") throw new TypeError("fetch failed")
    if (hit === undefined) return new Response(JSON.stringify({ error: { code: "not_found", message: "x" } }), { status: 404 })
    const { status, body } = hit && typeof hit === "object" && typeof hit.status === "number" && "body" in hit ? hit : { status: 200, body: hit }
    return new Response(body === undefined ? null : JSON.stringify(body), { status })
  }
  return { calls, keys: () => calls.map((c) => c.key), restore: () => void (globalThis.fetch = original) }
}
const withFake = async (routes, fn) => {
  const f = fake(routes)
  try {
    return await fn(f)
  } finally {
    f.restore()
  }
}

// ---- 중계 허용 목록 · 머리글 -------------------------------------------------

const ctx = (path) => ({ params: Promise.resolve({ path }) })

test("DatasetEngine 중계: 학습 2 · 3단계가 부르는 길만 /api/v1 아래로 넘어가고 쿼리도 간다", async () => {
  env()
  const { GET, POST } = await load("app/api/dataset-engine/[...path]/route.ts")
  const allowed = [
    ["POST", "ingestion/uploads"],
    ["POST", "ingestion/sources"],
    ["POST", "ingestion/sources/src_1/test"],
    ["POST", "ingestion/sources/src_1/discover"],
    ["POST", "ingestion/sources/src_1/groups/g_1/register"],
    ["POST", "mapping/requirements/parse"],
    ["POST", "mapping/builds"],
    ["GET", "mapping/builds/bld_1/review"],
    ["POST", "mapping/builds/bld_1/decisions"],
    ["POST", "mapping/builds/bld_1/confirm"],
    ["POST", "mapping/builds/bld_1/generate"],
    ["GET", "mapping/datasets/ds_1"],
    // 동료 학습 화면이 더 부르는 길 일곱
    ["GET", "ingestion/sources/src_1/groups/g_1/annotation"],
    ["GET", "ingestion/sources/src_1/groups/g_1/preview"],
    ["GET", "mapping/builds/bld_1/feasibility"],
    ["GET", "mapping/specs/suggest"],
    ["POST", "mapping/specs/spec_1/reuse"],
    ["GET", "mapping/datasets/ds_1/download"],
    ["GET", "catalog/datasets/ds_1/aas"],
  ]
  await withFake({}, async (f) => {
    for (const [method, path] of allowed) {
      f.calls.length = 0
      const handler = method === "GET" ? GET : POST
      const req = new Request(`http://screen.test/api/dataset-engine/${path}?include_targets=true`, { method, body: method === "POST" ? "{}" : undefined })
      await handler(req, ctx(path.split("/")))
      assert.equal(f.calls.length, 1, path)
      assert.equal(f.calls[0].url, `${DS}/api/v1/${path}?include_targets=true`)
      assert.equal(f.calls[0].method, method)
    }
  })
})

test("DatasetEngine 중계: 허용 밖 경로 · 다른 방식 · 이상한 조각은 엔진에 닿기 전에 404 이고, PUT · PATCH · DELETE 길은 없다", async () => {
  env()
  const route = await load("app/api/dataset-engine/[...path]/route.ts")
  assert.deepEqual(Object.keys(route).filter((k) => /^[A-Z]+$/.test(k)).sort(), ["GET", "POST"])
  const refused = [
    ["GET", "ingestion/uploads"],
    ["POST", "mapping/datasets/ds_1"],
    ["POST", "mapping/builds/bld_1/standard"],
    ["GET", "mapping/history"],
    ["GET", "catalog/datasets"],
    ["POST", "catalog/datasets/ds_1/aas"],
    ["GET", "mapping/specs"],
    ["GET", "mapping/specs/spec_1/reuse"],
    ["GET", "mapping/datasets/ds_1/download/x"],
    ["POST", "ingestion/sources/../mapping/builds"],
    ["POST", "ingestion/sources/a b/test"],
    ["GET", ""],
  ]
  await withFake({}, async (f) => {
    for (const [method, path] of refused) {
      const handler = method === "GET" ? route.GET : route.POST
      const res = await handler(new Request(`http://screen.test/api/dataset-engine/${path}`, { method, body: method === "POST" ? "{}" : undefined }), ctx(path.split("/")))
      assert.equal(res.status, 404, `${method} ${path}`)
      assert.equal((await res.json()).error.code, "dataset_engine.not_found")
    }
    assert.equal(f.calls.length, 0)
  })
})

test("DatasetEngine 중계: 브라우저가 꾸민 행위자 · 서버 사이 비밀 · 쿠키는 가지 않고, 주소가 없거나 닿지 못하면 코드 있는 오류", async () => {
  env()
  const { POST } = await load("app/api/dataset-engine/[...path]/route.ts")
  const evil = { "X-Actor-User-Id": "999", "X-Aiworks-Relay-Token": "guess", Cookie: "s=1", Authorization: "Bearer x", "Content-Type": "application/json" }
  const call = () => POST(new Request("http://screen.test/api/dataset-engine/mapping/builds", { method: "POST", body: "{}", headers: evil }), ctx(["mapping", "builds"]))
  await withFake({ "POST /api/v1/mapping/builds": { build_id: "b" } }, async (f) => {
    await call()
    const h = f.calls[0].headers
    assert.equal(h["x-actor-user-id"], undefined)
    assert.equal(h["x-aiworks-relay-token"], undefined)
    assert.equal(h.cookie, undefined)
    assert.equal(h.authorization, undefined)
    assert.equal(h["content-type"], "application/json")
    assert.match(h["x-request-id"], /^[0-9a-f-]{36}$/)
  })
  await withFake({ "POST /api/v1/mapping/builds": "throw" }, async () => {
    const res = await call()
    assert.equal(res.status, 503)
    assert.equal((await res.json()).error.code, "dataset_engine.unreachable")
  })
  env({ DATASET_ENGINE_URL: undefined })
  await withFake({}, async (f) => {
    const res = await call()
    assert.equal(res.status, 503)
    assert.equal((await res.json()).error.code, "dataset_engine.not_configured")
    assert.equal(f.calls.length, 0)
  })
  env()
})

test("모델 AAS 읽기 중계: 모델 상세(models/번호)만 열리고 행위자는 서버 값으로만 붙는다", async () => {
  env()
  const { GET } = await load("app/api/catalog/[...path]/route.ts")
  await withFake({ "GET /catalog/models/12": { environment: {} } }, async (f) => {
    const ok = await GET(new Request("http://screen.test/api/catalog/models/12", { headers: { "X-Actor-User-Id": "999" } }), ctx(["models", "12"]))
    assert.equal(ok.status, 200)
    assert.equal(f.calls[0].headers["x-actor-user-id"], "7")
    for (const path of [["models"], ["datasets", "3"], ["pairs", "3"], ["models", "0"], ["models", "12", "x"], ["models", "a"]]) {
      const res = await GET(new Request(`http://screen.test/api/catalog/${path.join("/")}`), ctx(path))
      assert.equal(res.status, 404, path.join("/"))
    }
    assert.equal(f.calls.length, 1)
  })
})

// ---- 클라이언트 · 포트 ---------------------------------------------------------

const AAS = { assetAdministrationShells: [], submodels: [], conceptDescriptions: [] }
const E = "/api/dataset-engine"
const cand = (column, over = {}) => ({ column_name: column, similarity: 1, score: 1, tier: "recommended", category: "c", summary: `${column} 요약`, mismatches: [], unknowns: [], needs_confirmation: [], dtype_cast: null, unit_conversion: null, ...over })
const item = (id, name, over = {}) => ({ input_id: id, input_name: name, order_index: 0, is_required_input: true, requirement: {}, requirement_unknowns: [], candidates: { primary: null, resolution: "r", message: "m", candidates: [] }, state: { status: "pending", column_name: null }, ...over })
const REVIEW = {
  build_id: "bld_1",
  ready_to_confirm: false,
  blocking_issues: ["[b] 필수 입력항목 매핑 미확정"],
  items: [
    item("in_01", "a", { candidates: { primary: "a", resolution: "r", message: "m", candidates: [cand("a")] } }),
    item("in_02", "b", { candidates: { primary: null, resolution: "r", message: "m", candidates: [cand("b2", { tier: "needs_review", unknowns: ["단위"] })] } }),
    item("in_03", "c", { is_required_input: false }),
    item("tg_01", "t", { candidates: { primary: "t", resolution: "r", message: "m", candidates: [cand("t")] } }),
  ],
}
const UPLOAD = { upload_id: "u1", location: "s3://x/u1", pattern: "*.csv", annotation_uri: null, storage: "s3", tables: [{ path: "p", source: "s", encoding: "utf-8", rows: 80, bytes: 10 }], skipped: [], warnings: [], total_bytes: 10 }
const GROUP = { group_id: "g_1", columns: ["a", "b2", "t"].map((name) => ({ name, type: "float" })), file_count: 1, total_bytes: 10 }
const GENERATED = { ai_ready_dataset_id: "42", name: "reg-9-ai-ready-x", format: "csv", record_count: 80, column_count: 4, columns: [], validation: { passed: true, checks: {}, issues: [] } }
const READY = { ai_ready_dataset_id: 42, dataset_build_id: 3, name: "엔진 이름", version: "1", format: "csv", record_count: 79, column_count: 3, size_bytes: 1, created_at: "2026-01-05T09:00:00+09:00" }
const LIST = "GET /api/deploy-engine/ai-ready-datasets?limit=100"
const baseRoutes = () => ({
  [`POST ${E}/ingestion/uploads`]: { status: 201, body: UPLOAD },
  [`POST ${E}/ingestion/sources`]: { status: 201, body: { source_id: "src_1", name: "a.csv", status: "ok", groups: [] } },
  [`POST ${E}/ingestion/sources/src_1/test`]: { ok: true, file_count: 1, total_bytes: 10, message: "ok", warnings: [] },
  [`POST ${E}/ingestion/sources/src_1/discover`]: { source_id: "src_1", name: "a.csv", status: "ok", groups: [GROUP] },
  [`POST ${E}/ingestion/sources/src_1/groups/g_1/register`]: { status: 201, body: { legacy_dataset_id: "lg_1", name: "a", record_count: 80, column_count: 3, time_column: null } },
  "GET /api/catalog/models/9": { environment: AAS },
  [`POST ${E}/mapping/requirements/parse?include_targets=true`]: { status: 201, body: { requirement_set_id: "rq_1", model_name: "m", model_version: "1", inputs: [{ name: "a" }, { name: "b" }, { name: "t" }], warnings: [] } },
  [`POST ${E}/mapping/builds`]: { status: 201, body: { build_id: "bld_1" } },
  [`GET ${E}/mapping/builds/bld_1/review`]: REVIEW,
  [`POST ${E}/mapping/builds/bld_1/decisions`]: { ...REVIEW, ready_to_confirm: true, blocking_issues: [] },
  [`POST ${E}/mapping/builds/bld_1/confirm`]: { status: 201, body: { spec_id: "sp_1", spec_hash: "h" } },
  [`POST ${E}/mapping/builds/bld_1/generate`]: GENERATED,
  [LIST]: { items: [READY], next_before: null },
})
const csvFile = (name = "a.csv") => new File(["a,b2,t\n1,2,3\n"], name, { type: "text/csv" })
const FP = createHash("sha256").update("a,b2,t\n1,2,3\n").digest("hex")
const portOf = async (over = {}) => {
  const { realPrepPort } = await load("lib/training/real-prep-port.ts")
  const pauses = []
  const port = realPrepPort({ model: { id: "reg-9", versionId: 9, task: "Regression" }, pause: async (s) => (pauses.push(s), await new Promise((r) => setImmediate(r))), intervalSeconds: 0.5, now: () => new Date("2026-12-17T05:23:00Z"), ...over })
  return { port, pauses }
}
/** 화면이 하는 대로: 돌고 있으면 쉬고 다시 읽는다. */
async function settle(port, first) {
  let s = await first
  let reads = 0
  while (s.running) {
    await port.pause()
    s = await port.read()
    assert.ok(++reads < 200, "끝나지 않는다")
  }
  return { s, reads }
}
const lineStatus = (s) => Object.fromEntries(s.lines.map((l) => [l.key, l.status]))
/** 올리기 → 짝 맞추기까지 한 번에. */
async function reviewedPort() {
  const { port } = await portOf()
  await settle(port, port.ingest(csvFile()))
  const rows = (await settle(port, port.map())).s.rows
  return { port, rows }
}

test("올리기: 파일 올리기 → 위치 등록 → 확인 → 표 찾기 → 열 · 행 세기 순서로 가고, 센 값이 상태에 남는다", async () => {
  await withFake(baseRoutes(), async (f) => {
    const { port } = await portOf()
    const { s } = await settle(port, port.ingest(csvFile()))
    assert.deepEqual(f.keys(), [`POST ${E}/ingestion/uploads`, `POST ${E}/ingestion/sources`, `POST ${E}/ingestion/sources/src_1/test`, `POST ${E}/ingestion/sources/src_1/discover`, `POST ${E}/ingestion/sources/src_1/groups/g_1/register`])
    const up = f.calls[0].body
    assert.ok(up instanceof FormData)
    assert.equal(up.get("files").name, "a.csv")
    assert.deepEqual(JSON.parse(f.calls[1].body), { name: "a.csv", connector_type: "csv", config: { location: "s3://x/u1", pattern: "*.csv", annotation_uri: null } })
    assert.equal(s.stage, "ingested")
    assert.equal(s.running, null)
    assert.deepEqual(s.columns, ["a", "b2", "t"])
    assert.equal(s.rowCount, 80)
    assert.deepEqual(lineStatus(s), { upload: "done", source: "done", check: "done", discover: "done", register: "done" })
    assert.equal(s.lines.find((l) => l.key === "register").detail, "80행")
  })
})

test("기다림: 부르면 곧 돌아오고, 엔진이 답할 때까지 「돌고 있음」 으로 읽히며, 쉬는 시간은 포트가 정한다", async () => {
  let open
  const gate = new Promise((r) => (open = r))
  const slowDiscover = async () => (await gate, { source_id: "src_1", name: "a.csv", status: "ok", groups: [GROUP] })
  await withFake({ ...baseRoutes(), [`POST ${E}/ingestion/sources/src_1/discover`]: slowDiscover }, async () => {
    const { port, pauses } = await portOf()
    const first = await port.ingest(csvFile())
    assert.equal(first.running, "ingest")
    assert.equal(first.stage, "none")
    await new Promise((r) => setImmediate(r))
    const mid = await port.read()
    assert.equal(mid.running, "ingest")
    assert.equal(lineStatus(mid).discover, "running")
    assert.equal(lineStatus(mid).register, "waiting")
    // 도는 중에 같은 일을 또 시키면 새로 시작하지 않는다
    assert.equal((await port.ingest(csvFile("other.csv"))).running, "ingest")
    open()
    const { s } = await settle(port, port.read())
    assert.equal(s.stage, "ingested")
    assert.ok(pauses.every((v) => v === 0.5), "쉬는 시간은 포트가 정한 값")
    pauses.length = 0
    await port.pause()
    assert.deepEqual(pauses, [0.5])
  })
})

test("올리기가 막히면 엔진이 준 코드 · 글 그대로 남고, 뒤 줄은 시작하지 않는다", async () => {
  const refuse = { status: 422, body: { detail: { message: "지원하지 않는 형식입니다" } } }
  await withFake({ ...baseRoutes(), [`POST ${E}/ingestion/uploads`]: refuse }, async (f) => {
    const { port } = await portOf()
    const { s } = await settle(port, port.ingest(csvFile()))
    assert.equal(s.stage, "none")
    assert.equal(s.running, null)
    assert.deepEqual(s.problem, { code: "http.422", message: "지원하지 않는 형식입니다", issues: [] })
    assert.deepEqual(lineStatus(s), { upload: "failed", source: "waiting", check: "waiting", discover: "waiting", register: "waiting" })
    assert.equal(f.calls.length, 1)
  })
  // 중계가 닿지 못한 경우: 중계 코드는 problem.code 에 그대로 남고, 글에서는 영어 설정 이름이 빠진다
  const relay = { status: 503, body: { error: { code: "dataset_engine.not_configured", message: "DatasetEngine 주소(DATASET_ENGINE_URL)가 설정되지 않았습니다", retryable: false } } }
  await withFake({ ...baseRoutes(), [`POST ${E}/ingestion/uploads`]: relay }, async () => {
    const { port } = await portOf()
    const { s } = await settle(port, port.ingest(csvFile()))
    assert.equal(s.problem.code, "dataset_engine.not_configured")
    assert.doesNotMatch(s.problem.message, /DATASET_ENGINE_URL/)
    assert.match(s.problem.message, /주소가 설정되지 않았습니다/)
  })
})

test("짝 맞추기: 모델 AAS 읽기 → 입력 읽기 → 짝 만들기 → 검토 순서이고, 줄은 자동 연결 · 확인 필요 · 짝 없음으로 갈린다", async () => {
  await withFake(baseRoutes(), async (f) => {
    const { port } = await portOf()
    await settle(port, port.ingest(csvFile()))
    f.calls.length = 0
    const { s } = await settle(port, port.map())
    assert.deepEqual(f.keys(), ["GET /api/catalog/models/9", `POST ${E}/mapping/requirements/parse?include_targets=true`, `POST ${E}/mapping/builds`, `GET ${E}/mapping/builds/bld_1/review`])
    assert.deepEqual(JSON.parse(f.calls[2].body), { requirement_set_id: "rq_1", legacy_dataset_id: "lg_1" })
    assert.equal(s.stage, "reviewed")
    assert.deepEqual(s.rows.map((r) => [r.inputName, r.status, r.column, r.isTarget]), [["a", "matched", "a", false], ["b", "suggested", "b2", false], ["c", "unmatched", null, false], ["t", "matched", "t", true]])
    assert.deepEqual(s.blocking, ["[b] 필수 입력항목 매핑 미확정"])
  })
})

test("짝 맞추기가 막히는 경우: 올리기 전 · 모델 AAS 없음 · 엔진 오류가 각각 코드와 함께 남고, 다시 부르면 지난 문제는 지워진다", async () => {
  await withFake(baseRoutes(), async () => {
    const { port } = await portOf()
    assert.equal((await settle(port, port.map())).s.problem.code, "prep.not_ready")
  })
  await withFake({ ...baseRoutes(), "GET /api/catalog/models/9": { environment: null, environment_omitted: "too_large" } }, async () => {
    const { port } = await portOf()
    await settle(port, port.ingest(csvFile()))
    const { s } = await settle(port, port.map())
    assert.equal(s.stage, "ingested")
    assert.equal(s.problem.code, "prep.model_aas_missing")
    assert.match(s.problem.message, /너무 커서/)
    assert.equal(lineStatus(s).parse, "failed")
  })
  let tries = 0
  const flaky = () => (++tries === 1 ? { status: 409, body: { detail: "build conflict" } } : { status: 201, body: { build_id: "bld_1" } })
  await withFake({ ...baseRoutes(), [`POST ${E}/mapping/builds`]: flaky }, async () => {
    const { port } = await portOf()
    await settle(port, port.ingest(csvFile()))
    // 엔진 글이 영어뿐이면 화면 글은 일반 문장으로 바뀐다(409 는 다시 해도 같다)
    assert.equal((await settle(port, port.map())).s.problem.message, "이 요청은 처리할 수 없어요.")
    const again = (await settle(port, port.map())).s
    assert.equal(again.problem, null)
    assert.equal(again.stage, "reviewed")
  })
})

test("만들기: 결정 → 확정 → 만들기 → AI 엔진 목록에서 다시 읽기 순서이고, 번호는 숫자로 바뀌며 이름 · 행 수는 AI 엔진 목록 값이다", async () => {
  await withFake(baseRoutes(), async (f) => {
    const { port, rows } = await reviewedPort()
    f.calls.length = 0
    const { s } = await settle(port, port.generate(rows))
    // 맨 앞 목록 읽기는 앞서 만든 같은 파일의 학습 데이터를 찾는 것(없으면 새로 만든다)
    assert.deepEqual(f.keys(), [LIST, `POST ${E}/mapping/builds/bld_1/decisions`, `POST ${E}/mapping/builds/bld_1/confirm`, `POST ${E}/mapping/builds/bld_1/generate`, LIST])
    const decisions = JSON.parse(f.calls[1].body).decisions
    assert.deepEqual(decisions.map((d) => [d.input_id, d.decision, d.column_name ?? null]), [["in_01", "accept_recommendation", null], ["in_02", "select_candidate", "b2"], ["in_03", "leave_unmapped", null], ["tg_01", "accept_recommendation", null]])
    assert.equal(decisions[1].assume_target_unit, true)
    assert.deepEqual(JSON.parse(f.calls[3].body), { output_format: "csv", name: `reg-9-ai-ready-202612170523 · f${FP.slice(0, 12)}`, catalog_key: "reg-9", task: "Regression" })
    assert.equal(s.stage, "generated")
    assert.deepEqual(s.dataset, { id: 42, name: "엔진 이름", rows: 79, columns: 3, notes: [] })
    assert.equal(s.problem, null)
  })
})

test("엔진이 막은 까닭은 고치지 않고 그대로: 결정이 거절되면 막힘 줄, 만들기가 거절되면 검증 줄(코드: 글), 검사 미통과면 오류 줄", async () => {
  const blocked = { ...REVIEW, ready_to_confirm: false, blocking_issues: ["[x] 필수 입력항목 매핑 미확정 (직접 선택 필요)", "[y] 두 번째 까닭"] }
  await withFake({ ...baseRoutes(), [`POST ${E}/mapping/builds/bld_1/decisions`]: blocked }, async (f) => {
    const { port, rows } = await reviewedPort()
    const { s } = await settle(port, port.generate(rows))
    assert.equal(s.stage, "reviewed")
    assert.deepEqual(s.problem.issues, blocked.blocking_issues)
    assert.equal(s.problem.code, "dataset_engine.not_ready_to_confirm")
    assert.deepEqual(s.blocking, blocked.blocking_issues)
    assert.equal(f.keys().some((k) => k.endsWith("/confirm")), false)
  })
  const detail = { message: "최종 검증 실패", validation: { issues: [{ code: "INPUT_ORDER", message: "입력 순서 불일치: 기대 [x, y], 실제 [x]" }] } }
  await withFake({ ...baseRoutes(), [`POST ${E}/mapping/builds/bld_1/generate`]: { status: 422, body: { detail } } }, async () => {
    const { port, rows } = await reviewedPort()
    const { s } = await settle(port, port.generate(rows))
    assert.deepEqual(s.problem, { code: "http.422", message: "최종 검증 실패", issues: ["입력 순서 불일치: 기대 [x, y], 실제 [x]"] }, "영어 코드 머리는 떼고 엔진의 우리말 글은 그대로")
    assert.equal(s.dataset, null)
    assert.equal(lineStatus(s).generate, "failed")
    assert.equal(lineStatus(s).readback, "waiting")
  })
  const issues = [{ code: "NON_EMPTY", severity: "error", message: "비었습니다" }, { code: "MISSING_RATIO", severity: "warning", message: "빈 값 비율 높음" }]
  const failed = { ...GENERATED, validation: { passed: false, checks: {}, issues } }
  await withFake({ ...baseRoutes(), [`POST ${E}/mapping/builds/bld_1/generate`]: failed }, async () => {
    const { port, rows } = await reviewedPort()
    const { s } = await settle(port, port.generate(rows))
    assert.equal(s.problem.code, "dataset_engine.validation_failed")
    assert.deepEqual(s.problem.issues, ["비었습니다"], "영어 코드 머리는 떼고 엔진의 우리말 글은 그대로")
    assert.equal(s.dataset, null)
  })
})

test("다시 읽기: AI 엔진 목록이 여러 쪽이면 다음 쪽까지 찾고, 끝까지 없거나 번호가 숫자가 아니거나 목록이 막히면 만든 데이터로 치지 않는다", async () => {
  const pages = {
    [LIST]: { items: [{ ...READY, ai_ready_dataset_id: 50 }], next_before: 50 },
    [`${LIST}&before=50`]: { items: [READY], next_before: null },
  }
  await withFake({ ...baseRoutes(), ...pages }, async (f) => {
    const { port, rows } = await reviewedPort()
    const { s } = await settle(port, port.generate(rows))
    assert.equal(s.dataset.id, 42)
    assert.equal(f.keys().filter((k) => k.includes("ai-ready-datasets")).length, 4, "앞서 만든 것 찾기 두 쪽 + 다시 읽기 두 쪽")
  })
  const run = (generated, listed) =>
    withFake({ ...baseRoutes(), [`POST ${E}/mapping/builds/bld_1/generate`]: generated, [LIST]: listed }, async () => {
      const { port, rows } = await reviewedPort()
      return (await settle(port, port.generate(rows))).s
    })
  const missing = await run(GENERATED, { items: [{ ...READY, ai_ready_dataset_id: 1 }], next_before: null })
  assert.equal(missing.problem.code, "prep.dataset_not_listed")
  assert.equal(missing.dataset, null)
  // DatasetEngine 은 자기 안 번호(ard_…)를 준다 — 그때는 우리가 붙인 이름으로 AI 엔진 목록에서 찾아 DB 번호를 쓴다(12-17 실제로 막힘).
  const byName = await run({ ...GENERATED, ai_ready_dataset_id: "ard_abc" }, { items: [{ ...READY, ai_ready_dataset_id: 7 }, { ...READY, name: GENERATED.name }], next_before: null })
  assert.equal(byName.problem, null, "번호가 숫자가 아니어도 이름으로 찾으면 막히지 않는다")
  assert.equal(byName.dataset.id, 42, "학습에 쓰는 번호는 AI 엔진 목록의 숫자 번호")
  const nameMissing = await run({ ...GENERATED, ai_ready_dataset_id: "ard_abc" }, { items: [READY], next_before: null })
  assert.equal(nameMissing.problem.code, "prep.dataset_not_listed", "이름이 목록에 없으면 「아직 보이지 않아요」")
  const odd = await run({ ...GENERATED, ai_ready_dataset_id: "ard_abc", name: null }, { items: [READY], next_before: null })
  assert.equal(odd.problem.code, "prep.bad_dataset_id", "번호도 이름도 못 쓰면 찾을 열쇠가 없다")
  const down = await run(GENERATED, { status: 503, body: { error: { code: "relay.deploy_engine_unreachable", message: "AI 엔진에 연결하지 못했습니다", retryable: true } } })
  assert.equal(down.problem.code, "relay.deploy_engine_unreachable")
})

// ---- 앞서 만든 학습 데이터 다시 쓰기 ------------------------------------------------

test("지문: 파일 내용의 sha256 앞 12 글자가 이름 끝에 붙고, 이름에서 다시 읽힌다(없는 이름 · 모양이 다른 이름은 null)", async () => {
  const { fingerprintOf, nameWithFingerprint, fingerprintFromName, shortFingerprint } = await load("lib/training/data-fingerprint.ts")
  assert.equal(await fingerprintOf(csvFile()), FP, "브라우저의 crypto.subtle 과 같은 값")
  assert.equal(await fingerprintOf(csvFile("다른이름.csv")), FP, "파일 이름은 지문에 들지 않는다 — 내용만")
  assert.notEqual(await fingerprintOf(new File(["a,b2,t\n1,2,4\n"], "a.csv")), FP)
  const named = nameWithFingerprint("reg-9-ai-ready-202612170523", FP)
  assert.equal(named, `reg-9-ai-ready-202612170523 · f${FP.slice(0, 12)}`)
  assert.equal(fingerprintFromName(named), shortFingerprint(FP))
  assert.equal(nameWithFingerprint("x", null), "x", "지문을 못 구하면 이름 그대로")
  for (const odd of ["reg-9-ai-ready-202612170523", null, undefined, "x · fZZZZZZZZZZZZ", `x · f${FP.slice(0, 11)}`, `x · f${FP.slice(0, 12)} 뒤`]) assert.equal(fingerprintFromName(odd), null, String(odd))
  assert.equal(await fingerprintOf({ arrayBuffer: async () => { throw new Error("읽기 실패") } }), null, "읽지 못하면 null")
})

const EARLIER = { ...READY, ai_ready_dataset_id: 77, name: `reg-9-ai-ready-202612161000 · f${FP.slice(0, 12)}`, record_count: 199, column_count: 6, build_ai_model_version_id: 9 }
const madeKeys = (f) => f.keys().filter((k) => k.includes("/mapping/builds/bld_1/"))
const generated = (f) => f.keys().includes(`POST ${E}/mapping/builds/bld_1/generate`)

test("같은 모델 · 같은 파일로 만든 것이 있고 짝을 안 고쳤으면: 새로 만들지 않고 그걸 쓴다 — 결정 · 확정 · 만들기를 보내지 않고 바로 만든 상태", async () => {
  await withFake({ ...baseRoutes(), [LIST]: { items: [READY, EARLIER], next_before: null } }, async (f) => {
    const { port, rows } = await reviewedPort()
    f.calls.length = 0
    const { s } = await settle(port, port.generate(rows))
    assert.deepEqual(f.keys(), [LIST], "목록 한 번만 읽었다")
    assert.equal(s.stage, "generated")
    assert.deepEqual(s.dataset, { id: 77, name: EARLIER.name, rows: 199, columns: 6, notes: [], reused: true })
    assert.equal(s.found, null)
    assert.equal(s.problem, null)
    assert.equal(s.lines.some((l) => l.op === "generate"), false, "만드는 줄은 남기지 않는다")
  })
})

test("앞서 만든 것이 있어도 짝을 고쳤으면 묻는다: 아직 아무것도 보내지 않고 찾은 것을 알리며, 「이미 만든 것 쓰기」 는 그걸 쓰고 「새로 만들기」 는 새로 만든다", async () => {
  const { chooseColumn } = await load("lib/works/train/prep-rows.ts")
  const routes = { ...baseRoutes(), [LIST]: { items: [READY, EARLIER], next_before: null } }
  await withFake(routes, async (f) => {
    const { port, rows } = await reviewedPort()
    const changed = rows.map((r) => (r.inputId === "in_02" ? chooseColumn(r, "a") : r))
    f.calls.length = 0
    const asked = (await settle(port, port.generate(changed))).s
    assert.equal(asked.stage, "reviewed")
    assert.equal(asked.found.id, 77)
    assert.equal(asked.dataset, null)
    assert.equal(madeKeys(f).length, 0, "묻기 전에는 엔진에 아무것도 보내지 않는다")
    const reused = (await settle(port, port.generate(changed, "reuse"))).s
    assert.equal(reused.stage, "generated")
    assert.equal(reused.dataset.id, 77)
    assert.equal(reused.found, null)
    assert.equal(generated(f), false)
  })
  await withFake(routes, async (f) => {
    const { port, rows } = await reviewedPort()
    const changed = rows.map((r) => (r.inputId === "in_02" ? chooseColumn(r, "a") : r))
    await settle(port, port.generate(changed))
    f.calls.length = 0
    const made = (await settle(port, port.generate(changed, "new"))).s
    assert.equal(generated(f), true, "새로 만들기는 새로 만든다")
    assert.equal(f.keys().filter((k) => k.includes("ai-ready-datasets")).length, 1, "새로 만들기는 앞서 만든 것을 찾지 않는다 — 만든 뒤 다시 읽기만")
    assert.equal(made.dataset.id, 42)
    assert.equal(made.dataset.reused, undefined)
    assert.equal(made.found, null)
  })
})

test("새로 만들기: 앞서 만든 것을 쓰고 있다가 눌러도 새로 만든다, 만들기가 막히면 다시 누를 수 있다(만든 상태로 남지 않는다)", async () => {
  await withFake({ ...baseRoutes(), [LIST]: { items: [EARLIER], next_before: null } }, async (f) => {
    const { port, rows } = await reviewedPort()
    const first = (await settle(port, port.generate(rows))).s
    assert.equal(first.dataset.reused, true)
    f.calls.length = 0
    const again = (await settle(port, port.generate(rows, "new"))).s
    assert.equal(generated(f), true)
    assert.equal(again.dataset, null, "새 학습 데이터는 AI 엔진 목록에 없어서 막혔다(목록에는 앞서 만든 것뿐)")
    assert.equal(again.problem.code, "prep.dataset_not_listed")
    assert.equal(again.stage, "reviewed", "막히면 다시 만들 수 있는 단계로 돌아온다")
  })
})

test("앞서 만든 것이 없으면 새로 만든다: 다른 모델의 것 · 다른 파일의 것 · 지문 없는 옛 것은 맞는 것으로 치지 않는다", async () => {
  const others = [
    { ...EARLIER, build_ai_model_version_id: 13 },
    { ...EARLIER, build_ai_model_version_id: undefined },
    { ...EARLIER, name: `reg-9-ai-ready-202612161000 · f${"0".repeat(12)}` },
    { ...EARLIER, name: "reg-9-ai-ready-202612161000" },
  ]
  await withFake({ ...baseRoutes(), [LIST]: { items: [...others, READY], next_before: null } }, async (f) => {
    const { port, rows } = await reviewedPort()
    const { s } = await settle(port, port.generate(rows))
    assert.equal(generated(f), true)
    assert.equal(s.dataset.id, 42)
    assert.equal(s.dataset.reused, undefined)
  })
})

test("앞서 만든 것을 찾다가 목록을 못 읽으면 말없이 새로 만든다 — 문제도 줄도 남기지 않는다", async () => {
  const down = { status: 503, body: { error: { code: "relay.deploy_engine_unreachable", message: "AI 엔진에 연결하지 못했습니다", retryable: true } } }
  let reads = 0
  const flaky = () => (++reads === 1 ? down : { items: [READY], next_before: null })
  await withFake({ ...baseRoutes(), [LIST]: flaky }, async (f) => {
    const { port, rows } = await reviewedPort()
    const { s } = await settle(port, port.generate(rows))
    assert.equal(generated(f), true)
    assert.equal(s.problem, null)
    assert.equal(s.dataset.id, 42)
  })
  await withFake({ ...baseRoutes(), [LIST]: "throw" }, async () => {
    const { port, rows } = await reviewedPort()
    const { s } = await settle(port, port.generate(rows))
    assert.equal(s.problem.code, "relay.deploy_engine_unreachable", "만든 뒤 다시 읽기는 전과 같이 막힌다")
  })
  // 모델 판 번호가 없는 모델 · 지문을 못 구한 파일은 찾지도 않는다
  await withFake(baseRoutes(), async (f) => {
    const { port } = await portOf({ model: { id: "reg-9", versionId: null, task: null }, loadAas: async () => ({ aas: AAS, reason: null }) })
    await settle(port, port.ingest(csvFile()))
    const rows = (await settle(port, port.map())).s.rows
    f.calls.length = 0
    await settle(port, port.generate(rows))
    assert.equal(f.keys()[0], `POST ${E}/mapping/builds/bld_1/decisions`)
  })
  await withFake(baseRoutes(), async (f) => {
    const { port } = await portOf({ fingerprint: async () => null })
    await settle(port, port.ingest(csvFile()))
    const rows = (await settle(port, port.map())).s.rows
    f.calls.length = 0
    await settle(port, port.generate(rows))
    assert.equal(f.keys()[0], `POST ${E}/mapping/builds/bld_1/decisions`)
    assert.doesNotMatch(JSON.parse(f.calls[2].body).name, / · f/, "지문이 없으면 이름도 그대로")
  })
})
