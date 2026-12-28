// 등록 결과 주소(/register/result/<판 번호>)의 실제 자료: 등록 행 · 엔진의 준비 잡 · 판정 · 대신한 판. 가짜 fetch, 지어낸 값.
// 의존 없음:  node --test scripts/register-address.test.mjs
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
const stub = (source) => `data:text/javascript,${encodeURIComponent(source)}`

registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/navigation") return { url: stub("export const useRouter = () => ({ replace() {} }); export const useSearchParams = () => new URLSearchParams('')"), shortCircuit: true }
    if (spec === "next/link" || spec === "next/image") return next(`${spec}.js`, context)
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
const React = require("react")
const { renderToStaticMarkup } = require("react-dom/server")
const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")

const { resultView } = await load("lib/register/result-view.ts")

const rowRoutes = (over = {}) => ({
  "/model-registrations/5": { ...registration(5), training_dataset: { state: "linked", ai_ready_dataset_id: 3 } },
  "/model-versions/5": { ai_model_version_id: 5, prepare: { job_id: 22, status: "succeeded", error: null }, readiness: { state: "ready", missing: null, conflicts: null }, review: null, serving: { state: "off", desired_state: "off", changed_at: null } },
  "/catalog/models/5/superseded": { status: 404, body: { error: { code: "not_found", message: "x" } } },
  ...over,
})
async function realView(routes) {
  setEnv()
  const f = fakeFetch(routes)
  try {
    const { realRegistration } = await load("lib/data-source/real/registration.ts")
    return { r: await realRegistration(5), calls: f.calls }
  } finally {
    f.restore()
  }
}

test("결과 주소(실제): 등록 행 · 준비 잡 · 판정으로 같은 결과 화면을 다시 만들고, 행에 없는 값은 지어내지 않는다", async () => {
  const { r, calls } = await realView(rowRoutes())
  assert.equal(r.state, "ok")
  const view = r.data.view
  assert.equal(view.modelName, "시험 모델 가")
  assert.deepEqual(view.registered.prepare, { job_id: 22, status: "succeeded" })
  assert.equal(view.registered.prepare_error, null)
  assert.equal(view.registered.from_row, true)
  assert.equal(view.readiness.state, "ready")
  assert.equal(view.visibility, null)
  assert.equal(view.supersedes, null)
  assert.equal(view.supersededBy, null)
  assert.deepEqual(view.trainingDataset, { state: "linked", ai_ready_dataset_id: 3 })
  assert.equal(resultView(view).state, "ready")
  assert.ok(calls.every((c) => c.url.startsWith(ENGINE) || c.url.startsWith("http://registry.test")))
  assert.ok(calls.some((c) => c.url.endsWith("/model-versions/5")), "엔진의 판 상태를 읽는다")
  assert.ok(calls.every((c) => (c.url.startsWith(ENGINE) ? c.headers["x-actor-user-id"] === "7" : true)), "엔진 읽기에도 누가 머리글이 붙는다")
})

test("결과 주소(실제): 대신한 새 판 · 엔진이 이 판을 모르는 때 · 엔진이 닿지 않을 때 · 등록이 없을 때 · 등록 서버가 닿지 않을 때", async () => {
  const later = (await realView(rowRoutes({ "/catalog/models/5/superseded": { superseded_by: 9 } }))).r.data.view
  assert.equal(later.supersededBy, 9)

  const unknownToEngine = (await realView(rowRoutes({ "/model-versions/5": { status: 404, body: { error: { code: "model_version.not_found", message: "x" } } } }))).r.data.view
  assert.deepEqual(unknownToEngine.registered.prepare_error, { code: "prepare.not_started", status: null })
  assert.equal(resultView(unknownToEngine).state, "failed")

  const engineDown = (await realView(rowRoutes({ "/model-versions/5": "throw" }))).r.data.view
  assert.equal(engineDown.registered.prepare, null)
  assert.equal(engineDown.registered.prepare_error, null, "엔진을 읽지 못한 것을 준비 실패로 지어내지 않는다")
  assert.match(engineDown.note, /AI 엔진에서 추론 준비 상태를 읽지 못했어요/)

  const none = (await realView(rowRoutes({ "/model-registrations/5": { status: 404, body: { error: { code: "registration.not_found", message: "x" } } } }))).r
  assert.equal(none.data.view, null)
  assert.match(none.data.note, /이 번호의 등록은 없어요/)

  const down = (await realView(rowRoutes({ "/model-registrations/5": "throw" }))).r
  assert.equal(down.data.view, null)
  assert.match(down.data.note, /등록 서버에 닿지 못했어요/)

  const odd = (await realView(rowRoutes({ "/model-registrations/5": { not: "a row" } }))).r
  assert.equal(odd.data.view, null)
})

test("결과 주소(실제): 엔진 판정의 꼴이 이상하면 판정 없음으로 두고, 모자란 것 · 어긋남은 그대로 옮긴다", async () => {
  const odd = (await realView(rowRoutes({ "/model-versions/5": { ai_model_version_id: 5, prepare: null, readiness: { state: 7 }, serving: {} } }))).r.data.view
  assert.equal(odd.readiness, null)
  const blocked = (await realView(rowRoutes({ "/model-versions/5": { ai_model_version_id: 5, prepare: { job_id: 22, status: "succeeded", error: null }, readiness: { state: "blocked", missing: [{ what: "modality", fill: "screen" }, { nope: 1 }], conflicts: null }, serving: {} } }))).r.data.view
  assert.deepEqual(blocked.readiness.missing, [{ what: "modality", fill: "screen" }])
  assert.deepEqual(resultView(blocked).missingItems, ["모달리티 (Modality) — 등록 화면에서 채워 주세요"])
})

test("결과 주소(실제): 등록 서버가 숨긴 대신된 판은 「누가 대신했나」 와 AI 엔진의 준비 결과로 다시 세우고, 이름 · 데이터셋은 지어내지 않는다", async () => {
  const hiddenRow = { "/model-registrations/5": { status: 404, body: { error: { code: "registration.not_found", message: "x" } } } }
  const failed = { ai_model_version_id: 5, prepare: { job_id: 22, status: "failed", error: { code: "prep.build_failed", message: "엔진 글" } }, readiness: null, review: null, serving: { state: "off", desired_state: "off", changed_at: null } }
  const { r } = await realView(rowRoutes({ ...hiddenRow, "/catalog/models/5/superseded": { superseded_by: 9 }, "/model-versions/5": failed }))
  const view = r.data.view
  assert.equal(view.rowHidden, true)
  assert.equal(view.supersededBy, 9)
  assert.deepEqual(view.registered.prepare, { job_id: 22, status: "failed" })
  assert.equal(view.modelName, "")
  assert.match(view.note, /새 등록\(버전 9\)이 대신했어요/)
  const rv = resultView(view)
  assert.deepEqual(rv.facts, [{ label: "모델", value: "버전 5 · 이름 · 데이터셋은 등록 서버가 보여 주지 않아요" }], "모르는 모델 번호 · 데이터셋 줄을 만들지 않는다")
  // 대신된 판이 아니면(…/superseded 404) 원래대로 「없어요」
  const none = (await realView(rowRoutes(hiddenRow))).r
  assert.equal(none.data.view, null)
  assert.match(none.data.note, /이 번호의 등록은 없어요/)
  // 대신된 판인데 엔진도 모르면 화면을 세우지 않고 까닭을 말한다
  const gone = (await realView(rowRoutes({ ...hiddenRow, "/catalog/models/5/superseded": { superseded_by: 9 }, "/model-versions/5": { status: 404, body: { error: { code: "model_version.not_found", message: "x" } } } }))).r
  assert.equal(gone.data.view, null)
  assert.match(gone.data.note, /버전 9\)이 대신했어요.*준비 기록을 읽지 못했어요/)
})
