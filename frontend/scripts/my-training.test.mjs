// 마이페이지 내 학습 이력: 서버 읽기(/api/my/training-runs) · 목록 그리기. 가짜 fetch · 지어낸 값.
// 의존 없음:  node --test scripts/my-training.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

import { ENGINE, fakeFetch, registration, setEnv } from "./real-support.mjs"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")

registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/link") return next(`${spec}.js`, context)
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
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      })
      return { format: "module", source: outputText, shortCircuit: true }
    }
    return next(url, context)
  },
})

const load = (path) => import(pathToFileURL(join(root, path)).href)
const { GET } = await load("app/api/my/training-runs/route.ts")
const { MyTrainingList } = await load("components/my/my-training-list.tsx")

// ---- 지어낸 재료 ------------------------------------------------------------

const FIRST = "/jobs?kind=train&limit=20&user_id=7"
const job = (id, over = {}) => ({
  job_id: id, kind: "train", status: "succeeded", processed: null, total: null, cancel_requested: false, error: null,
  created_at: "2026-02-03T04:05:00+09:00", started_at: null, finished_at: null, queue_position: null, user_id: 7, ai_model_version_id: 5, ...over,
})
const report = (datasetId, produced = null) => ({ run: { ai_ready_dataset_id: datasetId }, recipe: {}, result: { produced_model_version_id: produced } })
const datasets = { items: [{ ai_ready_dataset_id: 31, name: "시험 데이터 가" }], next_before: null }

async function ask(routes, { search = "", env = {} } = {}) {
  setEnv(env)
  const f = fakeFetch(routes)
  try {
    const res = await GET(new Request(`http://screen.test/api/my/training-runs${search}`))
    return { res, body: await res.json(), calls: f.calls }
  } finally {
    f.restore()
  }
}
const engineUrls = (calls) => calls.filter((c) => c.url.startsWith(ENGINE)).map((c) => c.url.slice(ENGINE.length))

// ---- 서버 읽기 -------------------------------------------------------------

test("사용자를 모르면(없음 · 0 · 숫자 아님) 어디도 부르지 않고 오류다 — 거르지 않은 목록이 나가지 않는다", async () => {
  for (const actor of [undefined, "", "0", "-1", "abc", "7.5"]) {
    const { res, body, calls } = await ask({ "/jobs?kind=train&limit=20": { items: [job(1)] } }, { env: { DEPLOY_ENGINE_DEV_ACTOR_USER_ID: actor } })
    assert.equal(calls.length, 0, String(actor))
    assert.equal(res.status, 503)
    assert.equal(body.error.code, "my.actor_unknown")
    assert.equal(body.items, undefined)
  }
})

test("브라우저가 준 user_id · kind · status 는 버린다. before 와 상한 있는 limit 만 옮기고 요청 ID 를 붙인다", async () => {
  const want = "/jobs?kind=train&limit=50&before=abc_-1&user_id=7"
  const { res, body, calls } = await ask({ [want]: { items: [], next_before: null } }, { search: "?user_id=99&kind=inference&status=failed&limit=9999&before=abc_-1" })
  assert.deepEqual(engineUrls(calls), [want])
  assert.equal(res.status, 200)
  assert.equal(res.headers.get("cache-control"), "no-store")
  assert.deepEqual(body, { items: [], next_before: null })
  assert.equal(calls[0].headers["x-request-id"], res.headers.get("x-request-id"))
})

test("남의 줄 · 학습이 아닌 줄은 버리고 그 보고도 읽지 않는다", async () => {
  const { body, calls } = await ask({
    [FIRST]: { items: [job(3, { user_id: 8 }), job(2), job(1, { kind: "inference" }), job(4, { user_id: null })], next_before: "cur" },
  })
  assert.deepEqual(body.items.map((r) => r.jobId), [2])
  assert.equal(body.next_before, "cur")
  assert.deepEqual(engineUrls(calls), [FIRST, "/train-runs/2/report"])
})

test("이름 · 데이터 · 만든 모델을 채운다. 보고 하나나 등록 목록을 못 읽어도 줄은 남고 그 칸만 못 읽음이다", async () => {
  const routes = {
    [FIRST]: { items: [job(3, { status: "running", processed: 2, total: 10 }), job(2, { status: "mystery" }), job(1, { ai_model_version_id: null, status: "running" })] },
    "/train-runs/3/report": report(31, 12),
    "/train-runs/2/report": "throw",
    "/train-runs/1/report": report(999),
    "/ai-ready-datasets?limit=200": datasets,
    "/model-registrations?limit=200": { items: [registration(5)] },
  }
  const { body, calls } = await ask(routes)
  const [a, b, c] = body.items
  assert.deepEqual([a.baseName, a.datasetName, a.produced], ["시험 모델 가", "시험 데이터 가", { label: "버전 12", href: "/models/reg-12" }])
  assert.deepEqual([b.baseName, b.datasetName, b.produced, b.status, b.statusLabel], ["시험 모델 가", "못 읽음", "unread", null, "상태를 알 수 없음"])
  assert.deepEqual([c.baseName, c.datasetName, c.produced, c.statusLabel], ["—", "데이터셋 999 (지워졌거나 쓸 수 없음)", null, "실행 중"])
  assert.equal(a.statusLabel, "실행 중 — 학습 2 / 10 회")
  assert.equal(engineUrls(calls).filter((u) => u.startsWith("/ai-ready-datasets")).length, 1)

  const noNames = await ask({ ...routes, "/model-registrations?limit=200": "throw", "/ai-ready-datasets?limit=200": "throw" })
  assert.equal(noNames.res.status, 200)
  assert.deepEqual(noNames.body.items.map((r) => [r.baseName, r.datasetName]), [["버전 5", "데이터셋 31 (이름을 못 읽음)"], ["버전 5", "못 읽음"], ["—", "데이터셋 999 (이름을 못 읽음)"]])
})

test("데이터 칸: 최근 200개 밖 · 지워짐 · 보고에 번호 없음을 서로 다르게 말한다", async () => {
  const names = async (next_before) => {
    const { body } = await ask({
      [FIRST]: { items: [job(4), job(3), job(2), job(1)] },
      "/train-runs/4/report": report(50), "/train-runs/3/report": report(45), "/train-runs/2/report": report(12), "/train-runs/1/report": report(null),
      "/ai-ready-datasets?limit=200": { items: [{ ai_ready_dataset_id: 50, name: "시험 데이터 가" }, { ai_ready_dataset_id: 40, name: "시험 데이터 나" }], next_before },
    })
    return body.items.map((r) => r.datasetName)
  }
  // 엔진은 next_before 를 숫자로 준다(더 오래된 것이 있음)
  assert.deepEqual(await names(40), ["시험 데이터 가", "데이터셋 45 (지워졌거나 쓸 수 없음)", "데이터셋 12 (최근 200개 밖)", "—"])
  // 목록이 전부면 작은 번호도 「밖」 이 아니다
  assert.equal((await names(null))[2], "데이터셋 12 (지워졌거나 쓸 수 없음)")
})

test("엔진에 못 닿음 · 엔진 오류 · 틀린 꼴은 빈 목록이 아니라 오류다", async () => {
  for (const [hit, status, code] of [
    ["throw", 503, "relay.deploy_engine_unreachable"],
    [{ status: 500, body: {} }, 502, "my.engine_error"],
    [{ items: "x" }, 502, "my.engine_error"],
  ]) {
    const { res, body } = await ask({ [FIRST]: hit })
    assert.equal(res.status, status)
    assert.equal(body.error.code, code)
    assert.equal(body.items, undefined)
  }
})

// ---- 그리기 ----------------------------------------------------------------

const render = (props) => {
  const React = require("react")
  const { renderToStaticMarkup } = require("react-dom/server")
  return renderToStaticMarkup(React.createElement(MyTrainingList, { rows: null, nextBefore: null, loading: false, error: null, onMore() {}, onRetry() {}, ...props }))
}
const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")

test("목록: 받은 순서 그대로 · 학습 작업 링크 · 상태 · 바탕 모델. 빈 목록 · 오류 · 사용자 모름은 서로 다른 글", () => {
  const row = (jobId, over = {}) => ({ jobId, status: "completed", statusLabel: "완료", createdAt: "2026-02-03T04:05:00", finishedAt: null, baseName: "시험 모델 가", datasetName: "—", produced: null, ...over })
  const html = render({ rows: [row(9, { produced: { label: "버전 12", href: "/models/reg-12" } }), row(4, { status: "failed", statusLabel: "실패" })], nextBefore: "cur" })
  assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), ["/training/runs/9", "/models/reg-12", "/training/runs/4"])
  const seen = text(html)
  assert.match(seen, /학습 작업 9 완료 바탕 모델 시험 모델 가/)
  assert.match(seen, /학습 작업 4 실패/)
  assert.match(seen, /만든 때 2026-02-03 04:05 끝난 때 —/)
  assert.match(seen, /더 보기/)

  assert.match(text(render({ rows: [row(5, { produced: "unread" })] })), /만든 모델 못 읽음/)
  assert.match(text(render({ rows: [row(5)] })), /만든 모델 —/)

  const NONE = /아직 시작한 학습이 없습니다/
  assert.match(text(render({ rows: [] })), NONE)
  const failed = text(render({ error: { code: "relay.deploy_engine_unreachable", message: "AI 엔진에 연결하지 못했습니다." } }))
  assert.match(failed, /학습 이력을 읽지 못했습니다/)
  assert.doesNotMatch(failed, NONE)
  const unknown = text(render({ error: { code: "my.actor_unknown", message: "사용자를 알 수 없어 학습 이력을 읽지 않았습니다." } }))
  assert.match(unknown, /사용자를 알 수 없습니다/)
  assert.doesNotMatch(unknown, NONE)
  // 줄을 버려 이 쪽이 비었어도 다음 쪽이 있으면 「이력 없음」 이 아니다
  assert.doesNotMatch(text(render({ rows: [], nextBefore: "cur" })), NONE)
})
