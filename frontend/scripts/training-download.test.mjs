// 학습 모델 내려받기: 화면 서버 길(종류 허용 목록 · 번호 · 머리글 · 없음 · 행위자) · 학습 결과 화면의 단추 둘 · 저장 안내 줄 · 진행 막대 안내 글.
// 가짜 fetch, 지어낸 값. 의존 없음:  node --test scripts/training-download.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

import { ENGINE, setEnv } from "./real-support.mjs"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")

registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/navigation") return { url: `data:text/javascript,${encodeURIComponent("export const useRouter = () => ({ replace() {} }); export const useSearchParams = () => new URLSearchParams('')")}`, shortCircuit: true }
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
const render = (Component, props) => {
  const React = require("react")
  const { renderToStaticMarkup } = require("react-dom/server")
  return renderToStaticMarkup(React.createElement(Component, props))
}
const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
const noop = () => {}

// 보이는 글에 있으면 안 되는 것(no-english-codes.test.mjs 와 같은 규칙)
const noCodes = (t) => {
  assert.doesNotMatch(t, /[a-z]+(\.[a-z_]+)+/)
  assert.doesNotMatch(t, /[A-Z_]{4,}:/)
}

const { route } = await (async () => ({ route: await load("app/api/training/runs/[id]/download/[kind]/route.ts") }))()
const dl = await load("lib/training/download.ts")

const ask = (id, kind, headers = {}) =>
  route.GET(new Request(`http://screen.test/api/training/runs/${id}/download/${kind}`, { headers }), { params: Promise.resolve({ id: String(id), kind }) })

/** 엔진 대역: 부른 주소 · 머리글을 쌓고, 정해 둔 응답을 준다. */
function fakeEngine(reply) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? "GET", headers: Object.fromEntries(new Headers(init.headers ?? {}).entries()) })
    const r = typeof reply === "function" ? reply(String(url)) : reply
    if (r === "throw") throw new TypeError("fetch failed")
    return new Response(r.body ?? null, { status: r.status ?? 200, headers: r.headers ?? {} })
  }
  return { calls, restore: () => void (globalThis.fetch = original) }
}

const ZIP = Uint8Array.from([0x50, 0x4b, 3, 4, 9, 8, 7])

test("받을 파일: 번호는 양의 정수 글만, 종류는 bundle · aasx 만 — 이름 · 머리글 값은 우리말과 아스키 둘 다", () => {
  assert.deepEqual(dl.parseDownload("9", "bundle"), { id: 9, kind: "bundle" })
  assert.deepEqual(dl.parseDownload("1234567890", "aasx"), { id: 1234567890, kind: "aasx" })
  for (const id of ["0", "09", "-1", "9a", "9.5", "", " 9", "99999999999", "٩"]) assert.equal(dl.parseDownload(id, "bundle"), null, `번호 ${id}`)
  for (const kind of ["model", "zip", "BUNDLE", "constructor", "__proto__", "bundle/..", "bundle ", ""]) assert.equal(dl.parseDownload("9", kind), null, `종류 ${kind}`)
  assert.equal(dl.downloadName(9, "bundle"), "학습-9-모델.zip")
  assert.equal(dl.downloadName(9, "aasx"), "학습-9-모델.aasx")
  assert.equal(dl.asciiName(9, "bundle"), "train-9-model.zip")
  assert.equal(dl.contentDisposition(9, "bundle"), `attachment; filename="train-9-model.zip"; filename*=UTF-8''%ED%95%99%EC%8A%B5-9-%EB%AA%A8%EB%8D%B8.zip`)
  assert.equal(decodeURIComponent(dl.contentDisposition(9, "aasx").split("filename*=UTF-8''")[1]), "학습-9-모델.aasx")
})

test("길: 엔진 파일을 흘려 주고, 서버가 정한 행위자로 부르며(브라우저 값은 버림), 이름 · nosniff · 저장 안 함 머리글을 단다", async () => {
  setEnv()
  const net = fakeEngine({ body: ZIP, headers: { "content-type": "application/zip", "content-length": String(ZIP.length), "x-content-sha256": "ab12" } })
  try {
    for (const [kind, name, ascii] of [["bundle", "%ED%95%99%EC%8A%B5-9-%EB%AA%A8%EB%8D%B8.zip", "train-9-model.zip"], ["aasx", "%ED%95%99%EC%8A%B5-9-%EB%AA%A8%EB%8D%B8.aasx", "train-9-model.aasx"]]) {
      const res = await ask(9, kind, { "x-actor-user-id": "99" })
      assert.equal(res.status, 200)
      assert.deepEqual(new Uint8Array(await res.arrayBuffer()), ZIP)
      assert.equal(res.headers.get("content-disposition"), `attachment; filename="${ascii}"; filename*=UTF-8''${name}`)
      assert.equal(res.headers.get("x-content-type-options"), "nosniff")
      assert.equal(res.headers.get("cache-control"), "no-store")
      assert.equal(res.headers.get("content-type"), "application/zip")
      assert.equal(res.headers.get("content-length"), String(ZIP.length))
      assert.equal(res.headers.get("x-content-sha256"), "ab12")
    }
    assert.deepEqual(net.calls.map((c) => c.url), [`${ENGINE}/train-runs/9/artifacts/bundle`, `${ENGINE}/train-runs/9/artifacts/aasx`])
    assert.ok(net.calls.every((c) => c.method === "GET" && c.headers["x-actor-user-id"] === "7"), "행위자는 서버 설정값(7), 브라우저가 보낸 99 는 아님")
  } finally {
    net.restore()
  }
})

test("길: 허용 밖 종류 · 번호는 엔진을 부르지 않고 우리말로 거절하고, 종류를 모르는 엔진 응답은 종류별 기본 형식으로 내린다", async () => {
  setEnv()
  const net = fakeEngine({ body: ZIP })
  try {
    for (const [id, kind] of [[9, "model"], [9, "zip"], ["09", "bundle"], ["abc", "aasx"], [0, "bundle"], ["9;x", "aasx"]]) {
      const res = await ask(id, kind)
      assert.equal(res.status, 404, `${id} ${kind}`)
      assert.equal(res.headers.get("x-content-type-options"), "nosniff")
      const { error } = await res.json()
      assert.equal(error.message, "받을 수 없는 파일이에요")
      noCodes(error.message)
    }
    assert.equal(net.calls.length, 0, "거절한 요청은 엔진까지 가지 않는다")
    assert.equal((await ask(9, "bundle")).headers.get("content-type"), "application/zip")
    assert.equal((await ask(9, "aasx")).headers.get("content-type"), "application/octet-stream")
  } finally {
    net.restore()
  }
})

test("길: 엔진이 404 면 404 와 「엔진에 이 파일이 없어요」, 그 밖의 실패는 같은 상태 + 우리말 한 문장, 닿지 않으면 503", async () => {
  setEnv()
  const missing = fakeEngine({ status: 404, body: JSON.stringify({ error: { code: "train.artifact_missing", message: "engine says no" } }) })
  try {
    const res = await ask(9, "aasx")
    assert.equal(res.status, 404)
    assert.equal(res.headers.get("content-disposition"), null, "오류 응답에는 내려받기 이름이 없다")
    const { error } = await res.json()
    assert.equal(error.message, "엔진에 이 파일이 없어요")
    assert.doesNotMatch(JSON.stringify(error), /engine says no|artifact_missing/, "엔진의 영어 글 · 코드는 넘기지 않는다")
  } finally {
    missing.restore()
  }
  const busy = fakeEngine({ status: 503, headers: { "retry-after": "7" }, body: "x" })
  try {
    const res = await ask(9, "bundle")
    assert.equal(res.status, 503)
    assert.equal(res.headers.get("retry-after"), "7")
    const { error } = await res.json()
    assert.equal(error.message, dl.DOWNLOAD_FAILED)
    noCodes(error.message)
  } finally {
    busy.restore()
  }
  const gone = fakeEngine("throw")
  try {
    const res = await ask(9, "bundle")
    assert.equal(res.status, 503)
    noCodes((await res.json()).error.message)
  } finally {
    gone.restore()
  }
})

test("화면 쪽 요청: 브라우저는 화면 서버 주소만 부르고, 받으면 우리말 이름, 없으면 「엔진에 이 파일이 없어요」, 끊기면 한 문장", async () => {
  const seen = []
  const reply = (r) => async (url, init) => (seen.push([String(url), init?.cache]), r === "throw" ? Promise.reject(new TypeError("Failed to fetch")) : new Response(r.body ?? null, { status: r.status ?? 200 }))
  const ok = await dl.requestDownload(reply({ body: ZIP }), 9, "bundle")
  assert.equal(ok.ok, true)
  assert.equal(ok.name, "학습-9-모델.zip")
  assert.equal(ok.blob.size, ZIP.length)
  assert.deepEqual((await dl.requestDownload(reply({ status: 404 }), 9, "aasx")), { ok: false, message: "엔진에 이 파일이 없어요" })
  assert.deepEqual((await dl.requestDownload(reply({ status: 500 }), 9, "aasx")), { ok: false, message: dl.DOWNLOAD_FAILED })
  const cut = await dl.requestDownload(reply("throw"), 9, "aasx")
  assert.deepEqual(cut, { ok: false, message: dl.DOWNLOAD_FAILED })
  noCodes(cut.message)
  assert.ok(seen.every(([url, cache]) => url.startsWith("/api/training/runs/9/download/") && cache === "no-store"), seen.join(" "))
  assert.deepEqual(seen.map(([url]) => url), ["/api/training/runs/9/download/bundle", "/api/training/runs/9/download/aasx", "/api/training/runs/9/download/aasx", "/api/training/runs/9/download/aasx"])
})

test("학습 결과 화면: 성공이면 「학습 모델 다운로드」 단추 둘과 저장 안내 줄, 성공이 아니면 단추 없이 안내 한 줄, 등록 단추는 어디에도 없다", async () => {
  const { ResultStep } = await load("components/works/training-steps/result-step.tsx")
  const { KEPT_LINE, AFTER_SUCCESS_LINE } = await load("components/works/training-steps/download-panel.tsx")
  assert.equal(KEPT_LINE, "학습에 쓴 데이터 · 설정 · 로그 · 결과는 AI Works 에 저장돼 있어요.")
  const run = (status) => ({ jobId: 9, job: { job_id: 9, status }, logs: null, report: null, datasetName: null, trainRows: null, testRows: null, createdBy: null, note: null })
  const page = (status) => render(ResultStep, { run: run(status), base: null, split: null, exampleHref: null, onRestart: null, modelHref: null })
  const done = page("succeeded")
  const t = text(done)
  assert.match(t, /학습 모델 다운로드/)
  assert.deepEqual([...done.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]), ["모델 묶음 받기 (zip)", "모델 AASX 받기"])
  assert.ok(t.includes(KEPT_LINE))
  assert.doesNotMatch(done, /<button[^>]* disabled(=|>)/, "처음에는 둘 다 눌러 볼 수 있다")
  for (const status of ["running", "failed", "canceled", "queued"]) {
    const h = page(status)
    assert.doesNotMatch(h, /모델 묶음 받기|모델 AASX 받기/, status)
    assert.ok(text(h).includes(AFTER_SUCCESS_LINE), status)
    assert.ok(text(h).includes(KEPT_LINE), status)
  }
  assert.equal(AFTER_SUCCESS_LINE, "학습이 성공으로 끝나면 여기에서 모델을 내려받을 수 있어요.")
  for (const h of [done, page("failed")]) assert.doesNotMatch(text(h), /학습 결과 등록|등록하는 중|새 모델 이름/)
  // 등록 단추의 흔적이 화면 코드에 남지 않는다
  for (const p of ["components/works/training-steps/result-step.tsx", "components/works/training.tsx", "app/training/page.tsx", "app/training/runs/[id]/page.tsx"]) {
    assert.doesNotMatch(readFileSync(join(root, p), "utf8"), /RegisterPanel|registerView|trainRegister|register-view|produced-model-version/, p)
  }
  assert.equal(existsSync(join(root, "lib/works/train/register-view.ts")), false)
  noCodes(t)
})

test("단추 코드: 엔진 주소 · 환경 값 · 타이머를 모르고, 받는 동안은 단추를 잠그며, 실패 글은 알림 자리(role=status)에 뜬다", async () => {
  const src = readFileSync(join(root, "components/works/training-steps/download-panel.tsx"), "utf8")
  assert.doesNotMatch(src, /deploy-engine|train-runs|artifacts|process\.env|setTimeout|setInterval/)
  assert.match(src, /disabled=\{busy !== null\}/)
  assert.match(src, /role="status"/)
})

test("돌고 있는 학습: 진행 막대 가까이에 「학습이 짧으면 진행 막대가 한 번에 끝날 수 있어요.」 한 줄(까닭은 말하지 않는다)", async () => {
  const { TrainStep, PROGRESS_NOTE } = await load("components/works/training-steps/train-step.tsx")
  const { initialForm } = await load("lib/works/train/settings.ts")
  const { sample } = await load("lib/data-source/sample.ts")
  const data = (await sample.training()).data
  const base = { model: data.models[0], dataset: null, fileName: null, info: null, form: initialForm(null), onForm: noop, blocked: null, onStart: noop, onRead: noop, onCancel: noop, onSettings: noop, onResult: noop, onGo: noop }
  const running = (job) => ({ jobId: 8, job: { job_id: 8, ...job }, logs: null, report: null, datasetName: null, trainRows: null, testRows: null, createdBy: null, note: null })
  assert.equal(PROGRESS_NOTE, "학습이 짧으면 진행 막대가 한 번에 끝날 수 있어요.")
  const t = text(render(TrainStep, { ...base, run: running({ status: "running", processed: 120, total: 300 }) }))
  assert.match(t, /40%.*반복 120 \/ 300 학습이 짧으면 진행 막대가 한 번에 끝날 수 있어요\./)
  assert.doesNotMatch(PROGRESS_NOTE, /때문|이유|느려|빨라|서버|엔진/, "까닭을 단정하지 않는다")
  noCodes(t)
})
