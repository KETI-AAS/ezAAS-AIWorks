// 등록 보내기(쓰기 1): 브라우저 → 화면 서버 중계 → 등록 서비스. 가짜 fetch 하나가 /api 길은 실제 중계 코드로, 서비스 쪽은 가짜 응답으로 받는다.
// 값은 모두 지어낸 시험값이다. 의존 없음:  node --test scripts/register-send.test.mjs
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
const { setEnv, REGISTRY } = await load("scripts/real-support.mjs")
const { aasFactsOf, newDraft, readFiles } = await load("lib/register/draft.ts")
const { registerHeaders, registerValues, withDatasetSha } = await load("lib/register/request.ts")
const { checkDraft } = await load("lib/register/draft.ts")
const { realSend, registerPort, samplePort } = await load("lib/register/send.ts")
const { sourceFields, sourceKind } = await load("lib/data-source/fields.ts")
const { sample } = await load("lib/data-source/sample.ts")
const routes = {
  entry: await load("app/api/bundle-entry/route.ts"),
  uploads: await load("app/api/dataset-uploads/route.ts"),
  models: await load("app/api/model-registrations/route.ts"),
  card: await load("app/api/model-registrations/[versionId]/dataset-card/route.ts"),
}

// 번들 입구는 실행 폴더 기준으로 assets/ 를 읽는다.
process.chdir(root)
setEnv()

// 중계의 로그 한 줄(JSON)은 따로 모은다 — 시험 보고 줄과 섞이지 않게, 값이 새지 않았는지도 본다.
const logged = []
const write = process.stdout.write.bind(process.stdout)
process.stdout.write = (chunk, ...rest) => {
  if (typeof chunk === "string" && chunk.startsWith('{"ts"')) {
    logged.push(chunk)
    return true
  }
  return write(chunk, ...rest)
}

// ---- 지어낸 초안 · 재료(register-request.test 와 같은 꼴) ----
const property = (idShort, value) => ({ modelType: "Property", idShort, value })
const group = (idShort, value) => ({ modelType: "SubmodelElementCollection", idShort, value })
const environment = {
  submodels: [
    {
      idShort: "AIModelNameplate",
      submodelElements: [
        group("Inputs", [property("KindOfInput", "tabular")]),
        group("Outputs", [group("Dimension1", [property("Result", "score")])]),
        property("ProgramLanguage", "Python 3.11"),
        property("Framework", "CatBoost"),
      ],
    },
    {
      idShort: "AIDataset",
      submodelElements: [group("Metadata", [property("TargetVariable", "y"), property("Filetype", "csv")]), group("Labeled", [group("Regression", [property("Kind", "continuous")])])],
    },
  ],
}
const facts = aasFactsOf(environment)
const picked = { item: { instance_key: 42 }, environment }
const text = { title: "시험 제목", task: "Regression", summary: "시험 개요", keywords: ["검사"] }
const draftOf = (change = {}) => ({
  ...newDraft(facts),
  path: "files",
  modelFile: new File([new Uint8Array([1, 2, 3])], "모델.cbm"),
  datasetFile: new File(["a,b,y\n1,2.5,3\n"], "학습.csv"),
  model: text,
  dataset: { ...text, title: "시험 데이터" },
  visibility: "비공개",
  detailType: "공정 데이터",
  baseModel: "__none__",
  ...change,
})

/** 화면이 「등록하기」 에서 만드는 RegisterSend 한 벌 */
async function sendOf(draft = draftOf()) {
  const reads = await readFiles({ dataset: draft.datasetFile, input: draft.inputFile, answer: draft.answerFile }, facts)
  const check = checkDraft(draft, environment, facts, reads)
  const planned = registerValues(picked, draft, facts, check)
  assert.ok(planned.ok, JSON.stringify(planned))
  return { values: planned.values, datasetFile: { name: draft.datasetFile.name, size: draft.datasetFile.size }, source: { picked, draft, facts, reads } }
}

const SHA = "ab".repeat(32)
const UPLOADED = { sha256: SHA, size_bytes: 14, file_name: "학습.csv", format: "csv", storage_object_id: 7 }
const REGISTERED = {
  ai_model_id: 3, ai_model_version_id: 12, aas_composition_id: 21, aas_instance_id: 42, superseded: 9, prepare: { job_id: 301, status: "queued" }, prepare_error: null, skipped: [],
  aasx_source: "mirror", hub_attachments: null, dataset: { ai_dataset_id: 5, aid_version_id: 9, name: "시험 데이터", version: "1.0.0", reused: false, notes: [] },
  training_dataset: { state: "linked" },
}
const CARD_SAVED = { ai_model_version_id: 12, ai_dataset_id: 5, status: "saved" }
const refuse = (status, code) => ({ status, body: { error: { code, message: "시험 거절" } } })

/**
 * 가짜 fetch 하나: 같은 출처 /api 는 실제 중계 코드로, 등록 서비스 주소는 가짜 서비스로 보낸다.
 * order 는 브라우저가 부른 차례(entry · 올리기 · 등록 · 카드), upstream 은 서비스가 받은 것.
 */
function world(service = {}) {
  const order = []
  const sent = []
  const upstream = []
  const original = globalThis.fetch
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input), "http://screen.test")
    if (url.origin === REGISTRY) {
      const body = init.body ? Buffer.from(await new Response(init.body).arrayBuffer()) : null
      const seen = { path: url.pathname + url.search, method: init.method, headers: new Headers(init.headers), body }
      upstream.push(seen)
      const hit = service[`${init.method} ${url.pathname}`]
      if (hit === "throw") throw new TypeError("fetch failed")
      const { status, body: json } = hit ?? { status: 200, body: {} }
      return new Response(JSON.stringify(json), { status, headers: { "content-type": "application/json" } })
    }
    order.push(url.pathname)
    sent.push({ path: url.pathname, headers: new Headers(init.headers) })
    const method = init.method ?? "GET"
    const make = () => new Request(url, { method, headers: init.headers, body: init.body })
    if (url.pathname === "/api/bundle-entry") return service.entry ? new Response("x", { status: service.entry }) : routes.entry.GET()
    if (url.pathname === "/api/dataset-uploads") return routes.uploads.POST(make())
    if (url.pathname === "/api/model-registrations") return routes.models.POST(make())
    const card = /^\/api\/model-registrations\/(\d+)\/dataset-card$/.exec(url.pathname)
    if (card) return routes.card.POST(make(), { params: Promise.resolve({ versionId: card[1] }) })
    return new Response("{}", { status: 404 })
  }
  return { order, sent, upstream, restore: () => void (globalThis.fetch = original) }
}

const good = {
  "POST /dataset-uploads": { status: 201, body: UPLOADED },
  "POST /model-registrations": { status: 201, body: REGISTERED },
  "POST /model-registrations/12/dataset-card": { status: 200, body: CARD_SAVED },
}
const run = async (service, draft) => {
  const w = world(service)
  try {
    return { w, got: await realSend(await sendOf(draft)) }
  } finally {
    w.restore()
  }
}

test("차례: 실행 코드 받기 → 데이터셋 올리기 → 지문을 실어 등록 → 데이터셋 카드", async () => {
  const { w, got } = await run(good)
  assert.deepEqual(w.order, ["/api/bundle-entry", "/api/dataset-uploads", "/api/model-registrations", "/api/model-registrations/12/dataset-card"])
  assert.deepEqual(w.upstream.map((u) => u.path), ["/dataset-uploads", "/model-registrations", "/model-registrations/12/dataset-card"])
  assert.equal(w.upstream[1].headers.get("x-dataset-sha256"), SHA)
  assert.equal(w.upstream[0].headers.get("x-dataset-sha256"), null)
  assert.ok(got.ok, JSON.stringify(got))
  assert.equal(got.data.registered.ai_model_version_id, 12)
  assert.equal(got.data.modelName, "시험 제목")
  assert.equal(got.data.visibility, "private")
  assert.equal(got.data.supersedes, 9)
  assert.deepEqual(got.data.trainingDataset, { state: "linked" })
  assert.equal(got.data.readiness, null)
  assert.equal(got.data.note, null)
})

test("올리기 본문은 파일 바이트 그대로, 등록 본문은 만든 묶음 zip 이고 실행 코드가 들어 있다", async () => {
  const { w } = await run(good)
  assert.equal(w.upstream[0].body.toString("utf8"), "a,b,y\n1,2.5,3\n")
  assert.equal(decodeURIComponent(w.upstream[0].headers.get("x-file-name")), "학습.csv")
  const zip = w.upstream[1].body
  assert.equal(zip.subarray(0, 2).toString("latin1"), "PK")
  assert.ok(zip.includes(Buffer.from("entry.py")))
  assert.ok(zip.includes(Buffer.from("# 출처: develop 535096b frontend/assets/bundle/entry.py")), "중계가 내준 실행 코드 본이 묶음에 들어간다")
})

test("서비스가 읽는 머리글 다섯이 사본 중계를 지나 그대로 도착한다(퍼센트 인코딩 · 이름 그대로)", async () => {
  const { w } = await run(good)
  const sent = w.sent.find((s) => s.path === "/api/model-registrations").headers
  const got = w.upstream[1].headers
  assert.equal(decodeURIComponent(got.get("x-model-summary")), "시험 개요")
  assert.deepEqual(JSON.parse(decodeURIComponent(got.get("x-model-keywords"))), ["검사"])
  assert.equal(got.get("x-visibility"), "private")
  assert.equal(decodeURIComponent(got.get("x-dataset-detail-type")), "공정 데이터")
  assert.equal(got.get("x-base-model"), "__none__")
  for (const name of ["x-model-summary", "x-model-keywords", "x-visibility", "x-dataset-detail-type", "x-base-model", "x-model-name", "x-task-type", "x-hub-instance-key", "x-inference-fields", "x-dataset-title"])
    assert.equal(got.get(name), sent.get(name), name)
  assert.ok(logged.length > 0)
  for (const line of logged) assert.doesNotMatch(line, /시험 개요|%EC%8B%9C|private/, "로그에 머리글 값이 새지 않는다")
})

test("중계는 모르는 머리글을 버리고 행위자는 서버 값(7)으로만 붙인다 — 계약 머리글 열넷이 모두 넘어간다", async () => {
  const all = withDatasetSha(
    registerHeaders({
      fileName: "m.zip", hubInstanceKey: 42, modelName: "모델", taskType: "Regression", pythonVersion: "3.11", inferenceFields: { a: 1 }, datasetTitle: "데이터",
      modelSummary: "개요 글", modelKeywords: ["가", "나"], visibility: "공개", datasetDetailType: "공정 데이터", baseModel: "b",
    }),
    SHA,
  )
  assert.equal(Object.keys(all).length, 14)
  const w = world(good)
  try {
    const res = await routes.models.POST(new Request("http://screen.test/api/model-registrations", { method: "POST", headers: { ...all, "X-Unlisted": "1", "X-Actor-User-Id": "99" }, body: "zip" }))
    assert.equal(res.status, 201)
  } finally {
    w.restore()
  }
  const h = w.upstream[0].headers
  for (const [name, value] of Object.entries(all)) assert.equal(h.get(name), value, name)
  assert.equal(h.get("x-unlisted"), null)
  assert.equal(h.get("x-actor-user-id"), "7")
})

test("카드 본문은 {summary, keywords, visibility} 셋이고 content-type 만 넘어간다", async () => {
  const { w } = await run(good)
  const card = w.upstream[2]
  assert.deepEqual(JSON.parse(card.body.toString("utf8")), { summary: "시험 개요", keywords: ["검사"], visibility: "private" })
  assert.equal(card.headers.get("content-type"), "application/json")
  assert.equal(card.headers.get("x-model-name"), null)
})

test("등록이 거절되면 서비스 코드와 상태를 그대로 돌려주고 카드는 부르지 않는다", async () => {
  const { w, got } = await run({ ...good, "POST /model-registrations": refuse(409, "registration.aas_already_registered") })
  assert.equal(got.ok, false)
  assert.equal(got.error.code, "registration.aas_already_registered")
  assert.equal(got.error.status, 409)
  assert.equal(got.error.message, "시험 거절")
  assert.deepEqual(w.upstream.map((u) => u.path), ["/dataset-uploads", "/model-registrations"])
})

test("올리기가 거절되면 코드는 그대로이고 등록은 보내지 않는다", async () => {
  const { w, got } = await run({ ...good, "POST /dataset-uploads": refuse(413, "registration.too_large") })
  assert.equal(got.ok, false)
  assert.equal(got.error.code, "registration.too_large")
  assert.equal(got.error.status, 413)
  assert.match(got.error.message, /^데이터셋 파일을 올리지 못했습니다 — /)
  assert.deepEqual(w.upstream.map((u) => u.path), ["/dataset-uploads"])
})

test("서비스에 닿지 못하면 중계가 연결 못 함 코드(503)를 준다", async () => {
  const { got } = await run({ ...good, "POST /dataset-uploads": "throw" })
  assert.equal(got.ok, false)
  assert.equal(got.error.code, "registration.service_unreachable")
  assert.equal(got.error.status, 503)
})

test("등록은 됐는데 카드가 거절되면 성공을 지어내지 않는다 — 등록 결과는 두고 공개 범위는 비우고 안내를 붙인다", async () => {
  const { got } = await run({ ...good, "POST /model-registrations/12/dataset-card": refuse(409, "registration.no_dataset") })
  assert.ok(got.ok)
  assert.equal(got.data.registered.ai_model_version_id, 12)
  assert.equal(got.data.visibility, null)
  assert.match(got.data.note, /저장되지 않았어요/)
})

test("실행 코드 본을 못 받으면 올리기도 등록도 하지 않는다 — 오류 코드는 그대로", async () => {
  const { w, got } = await run({ ...good, entry: 500 })
  assert.equal(got.ok, false)
  assert.equal(got.error.code, "registration.bundle_entry_unavailable")
  assert.equal(got.error.status, 500)
  assert.deepEqual(w.order, ["/api/bundle-entry"])
  assert.equal(w.upstream.length, 0)
})

test("카드 중계는 양의 정수가 아닌 판 번호를 서비스로 보내지 않고, 허용한 머리글 · 쿼리만 넘긴다", async () => {
  const w = world(good)
  try {
    for (const id of ["0", "abc", "01", "1/../2", "12abc", "-3", ""]) {
      const res = await routes.card.POST(new Request("http://screen.test/x", { method: "POST", body: "{}" }), { params: Promise.resolve({ versionId: id }) })
      assert.equal(res.status, 400, id)
      assert.equal((await res.json()).error.code, "registration.bad_request", id)
    }
    assert.equal(w.upstream.length, 0)
    const list = await routes.models.GET(new Request("http://screen.test/api/model-registrations?limit=5&evil=1"))
    assert.equal(list.status, 200)
    assert.equal(w.upstream[0].path, "/model-registrations?limit=5")
    await routes.uploads.POST(new Request("http://screen.test/api/dataset-uploads", { method: "POST", headers: { "x-file-name": "a.csv", "x-model-name": "x" }, body: "a" }))
    assert.equal(w.upstream[1].headers.get("x-model-name"), null)
    assert.equal(w.upstream[1].headers.get("x-file-name"), "a.csv")
  } finally {
    w.restore()
  }
})

test("/api/bundle-entry 는 실행 코드 본(entry.py)을 줄바꿈 LF 로 그대로 내준다", async () => {
  const res = await routes.entry.GET()
  const body = await res.text()
  assert.equal(res.status, 200)
  assert.match(res.headers.get("content-type"), /^text\/x-python/)
  assert.equal(body, readFileSync(join(root, "assets/bundle/entry.py"), "utf8").replace(/\r\n/g, "\n"))
  assert.doesNotMatch(body, /\r/)
  assert.ok(body.startsWith("# 출처: develop 535096b frontend/assets/bundle/entry.py\n"))
})

test("견본 길은 그대로 돈다: 서버 함수에는 values 와 파일 이름 · 크기만 가고 파일 · 초안은 가지 않는다", async () => {
  const w = world()
  const asked = []
  const server = async (ask) => (asked.push(ask), sample.register(ask))
  try {
    const send = await sendOf(draftOf({ model: { ...text, title: "치수 예측" } }))
    const got = await registerPort("sample", server)({ ...send, values: { ...send.values, header: { ...send.values.header, modelName: "치수 예측" } } })
    assert.ok(got.ok, JSON.stringify(got))
    assert.equal(got.data.modelName, "치수 예측")
    assert.deepEqual(Object.keys(asked[0]).sort(), ["datasetFile", "values"])
    assert.deepEqual(asked[0].datasetFile, { name: "학습.csv", size: 14 })
    assert.equal(w.order.length, 0, "견본은 /api 를 부르지 않는다")
  } finally {
    w.restore()
  }
})

test("출처가 포트를 고른다: real 은 서버 함수를 부르지 않고, sample 은 중계를 부르지 않는다", async () => {
  assert.equal(registerPort("real", async () => assert.fail("서버 함수를 부르면 안 된다")), realSend)
  assert.notEqual(registerPort("sample", async () => null), realSend)
  let called = 0
  await samplePort(async () => (called++, { ok: false, error: { status: 0, code: "registration.not_wired", message: "" } }))(await sendOf())
  assert.equal(called, 1)

  const was = process.env.AIWORKS_DATA_SOURCE
  try {
    delete process.env.AIWORKS_DATA_SOURCE
    assert.equal(sourceKind(), "sample")
    process.env.AIWORKS_DATA_SOURCE = "real"
    assert.equal(sourceKind(), "real")
    assert.equal(sourceFields().demoPanels, false)
    process.env.AIWORKS_DATA_SOURCE = "sample"
    assert.equal(sourceKind(), "sample")
    assert.equal(sourceFields().demoPanels, true)
  } finally {
    if (was === undefined) delete process.env.AIWORKS_DATA_SOURCE
    else process.env.AIWORKS_DATA_SOURCE = was
  }
})
