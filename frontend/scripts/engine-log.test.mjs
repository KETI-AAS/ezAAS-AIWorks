// 엔진 로그 보기 — 줄 꼴(시각 · 출처 이름표 · 본문 그대로) · 생략 · 지움 · 접힌 보기(끝난 학습 · 기록 쪽) · 따라가기 규칙 · 큰 추론 로그 읽기(중계 · 쪽 이어 받기) · 바로 답받는 추론 안내. 가짜 fetch, 지어낸 값.
// 의존 없음:  node --test scripts/engine-log.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

import { fakeFetch, load, root, setEnv } from "./real-support.mjs"

const require = createRequire(import.meta.url)
const ts = require("typescript")
const stub = (source) => `data:text/javascript,${encodeURIComponent(source)}`

// 화면 부품(.tsx)을 그대로 그려 본다. real-support 의 풀이는 .ts 만 아니라서 .tsx 와 next 부품 풀이를 더한다.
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

const render = (Component, props) => {
  const React = require("react")
  const { renderToStaticMarkup } = require("react-dom/server")
  return renderToStaticMarkup(React.createElement(Component, props))
}
const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
const noop = () => {}

const { appendOutput, EMPTY_OUTPUT } = await load("lib/training/output-lines.ts")
const log = await load("lib/training/engine-log.ts")
const { EngineLogFold } = await load("components/works/engine-log.tsx")

// ---- 지어낸 재료 ------------------------------------------------------------

const AT = "2026-01-05T09:00:01Z"
const hms = (at) => {
  const d = new Date(at)
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":")
}
const line = (seq, body, over = {}) => ({ seq, at: AT, attempt: 1, origin: "container", text: body, ...over })
const batch = (lines, over = {}) => ({ lines, truncated: false, dropped_lines: 0, expired: false, ...over })
const state = (lines, over = {}) => appendOutput(EMPTY_OUTPUT, batch(lines, over))
const nLines = (n) => Array.from({ length: n }, (_, i) => line(i + 1, `반복 ${i + 1} 끝`, { origin: i % 2 ? "engine" : "container" }))

// 보이는 글에 있으면 안 되는 것(영어 코드 지킴이와 같은 모양)
const DOTTED = /[a-z]+(\.[a-z_]+)+/
const HEAD = /[A-Z_]{4,}:/
const noCodes = (visible, label) => {
  assert.doesNotMatch(visible, DOTTED, `${label} 점으로 이은 코드가 보인다: ${visible}`)
  assert.doesNotMatch(visible, HEAD, `${label} 대문자 코드 머리가 보인다: ${visible}`)
}

// ---- 줄 꼴 -------------------------------------------------------------------

test("로그 줄: 시각(시:분:초) · 출처 이름표 · 본문 그대로 — 영어 본문도 고치지 않고, 모르는 출처는 「기타」", () => {
  const body = "epoch 3/10 loss=0.25  [warn] Failed to load  \\n"
  const out = state([line(1, body), line(2, "엔진이 받았어요", { origin: "engine" }), line(3, "다른 출처", { origin: "sidecar" }), line(4, "시각 없음", { at: "" })])
  const rows = log.rowsOf(out, "train")
  assert.deepEqual(rows.map((r) => r.badge), ["학습 컨테이너", "엔진", "기타", "학습 컨테이너"])
  assert.equal(rows[0].time, hms(AT))
  assert.match(rows[0].time, /^\d\d:\d\d:\d\d$/)
  assert.equal(rows[0].text, body, "본문은 한 글자도 바꾸지 않는다")
  assert.equal(rows[3].time, "", "읽지 못하는 시각은 빈 글")
  assert.equal(log.rowsOf(out, "inference")[0].badge, "추론 컨테이너")
  assert.deepEqual(rows.map((r) => r.origin), ["container", "engine", "sidecar", "container"], "엔진이 준 출처 낱말은 data 속성용으로만 남는다")
  assert.equal(log.rowCopyText(rows[1]), `${hms(AT)} [엔진] 엔진이 받았어요`)
  assert.equal(log.copyTextOf(out, "train").split("\n").length, 4)
})

test("생략 · 지움: 생략 자리 줄은 우리말로, 줄에 자리가 없으면 위에 한 줄, 엔진이 지웠으면 그 말 — 같은 말을 두 번 하지 않는다", () => {
  const marker = line(2, "── 가운데 3000 줄 생략 ──", { origin: "engine" })
  const cut = state([line(1, "처음"), marker, line(3, "끝")], { truncated: true, dropped_lines: 3000 })
  const rows = log.rowsOf(cut, "train")
  assert.equal(rows[1].text, "가운데 3000줄 생략")
  assert.equal(rows[1].omitted, true)
  assert.deepEqual(log.notesOf(cut), [], "줄 안에 생략 자리가 있으면 위에 되풀이하지 않는다")
  assert.equal(log.countOf(cut), 2, "생략 자리 줄은 줄 수에 넣지 않는다")
  const noMarker = state([line(1, "처음")], { truncated: true, dropped_lines: 12 })
  assert.deepEqual(log.notesOf(noMarker), ["가운데 12줄 생략"])
  assert.deepEqual(log.notesOf(state([line(1, "처음")], { truncated: true })), ["출력이 많아 가운데를 생략합니다"])
  assert.deepEqual(log.notesOf(state([], { expired: true })), ["엔진이 오래된 로그를 지웠어요"])
})

test("접힌 보기의 상태: 출처가 줄을 안 주면 없음, 못 읽으면 못 읽었다, 줄이 없으면 없다, 지웠으면 지웠다, 있으면 「로그 (n줄)」", () => {
  assert.deepEqual(log.foldOf(undefined, "train"), { kind: "hidden" })
  assert.deepEqual(log.foldOf(null, "train"), { kind: "message", text: "학습 로그를 읽지 못했어요" })
  assert.deepEqual(log.foldOf(EMPTY_OUTPUT, "train"), { kind: "message", text: "엔진이 남긴 학습 로그가 없어요" })
  assert.deepEqual(log.foldOf(state([], { expired: true }), "train"), { kind: "message", text: "엔진이 오래된 로그를 지웠어요" })
  assert.deepEqual(log.foldOf(state(nLines(21)), "train"), { kind: "fold", summary: "학습 로그 (21줄)", count: 21 })
  assert.equal(log.foldOf(state(nLines(1234)), "inference").summary, "추론 로그 (1,234줄)")
  assert.equal(log.foldOf(null, "inference").text, "추론 로그를 읽지 못했어요")
})

test("따라가기 규칙: 끝에 있으면 따라가고, 위로 올라가 있으면 자리를 두고 새 줄만 센다", () => {
  assert.equal(log.atBottom(580, 320, 900), true, "끝에서 0px")
  assert.equal(log.atBottom(560, 320, 900), true, "끝에서 20px 은 끝으로 본다")
  assert.equal(log.atBottom(100, 320, 900), false)
  assert.deepEqual(log.followStep({ following: true, unseen: 0, prevCount: 5, nextCount: 9 }), { scroll: true, unseen: 0 })
  assert.deepEqual(log.followStep({ following: true, unseen: 0, prevCount: 9, nextCount: 9 }), { scroll: false, unseen: 0 })
  assert.deepEqual(log.followStep({ following: false, unseen: 2, prevCount: 9, nextCount: 12 }), { scroll: false, unseen: 5 })
  assert.deepEqual(log.followStep({ following: false, unseen: 2, prevCount: 12, nextCount: 10 }), { scroll: false, unseen: 2 }, "줄이 줄어도 새 줄이 아니다")
  assert.equal(log.unseenText(5), "새 줄 5개 · 끝으로")
})

// ---- 화면 --------------------------------------------------------------------

test("끝난 학습(결과 단계 · 학습 기록 쪽): 「학습 로그 (n줄)」 접힌 칸이 있고 닫혀 있으며, 줄 없음 · 못 읽음은 말로 알린다", async () => {
  const { ResultStep } = await load("components/works/training-steps/result-step.tsx")
  const run = (logLines) => ({ jobId: 8, job: { job_id: 8, status: "succeeded" }, logs: null, logLines, report: null, datasetName: null, trainRows: null, testRows: null, createdBy: null, note: null })
  // 기록 쪽(app/training/runs/[id])이 넘기는 속성과 같다.
  const page = (logLines) => render(ResultStep, { run: run(logLines), base: null, split: null, exampleHref: null, register: noop, onRestart: null, modelHref: null })
  const done = page(state(nLines(21)))
  assert.match(text(done), /학습 로그 \(21줄\)/)
  assert.match(done, /<details(?![^>]*\bopen\b)[^>]*>/, "처음에는 닫혀 있다")
  assert.doesNotMatch(text(done), /반복 1 끝/, "닫힌 동안 줄은 그리지 않는다")
  assert.match(text(page(EMPTY_OUTPUT)), /엔진이 남긴 학습 로그가 없어요/)
  assert.match(text(page(null)), /학습 로그를 읽지 못했어요/)
  assert.match(text(page(state([], { expired: true }))), /엔진이 오래된 로그를 지웠어요/)
  assert.doesNotMatch(text(page(undefined)), /학습 로그/, "견본처럼 출처가 줄을 안 주면 칸이 없다")
  noCodes(text(done), "끝난 학습")
})

test("접힌 칸: 전체 복사 단추 · 스크롤 높이는 열린 뒤에만 그려지고, 추론 로그는 같은 칸에 추론 이름으로 나온다", () => {
  const src = readFileSync(join(root, "components/works/engine-log.tsx"), "utf8")
  assert.match(src, /전체 복사/)
  assert.match(src, /max-h-\[30rem\]/, "열면 약 24줄 높이(줄 높이 1.25rem)")
  assert.match(src, /max-h-80/, "돌고 있는 동안은 약 16줄 높이")
  assert.match(text(render(EngineLogFold, { logs: state(nLines(3)), kind: "inference" })), /추론 로그 \(3줄\)/)
  assert.match(text(render(EngineLogFold, { logs: null, kind: "inference" })), /추론 로그를 읽지 못했어요/)
  assert.equal(render(EngineLogFold, { logs: null, kind: "inference", live: true }), "", "아직 도는 중이면 읽지 못했다고 말하지 않는다")
})

test("돌고 있는 학습: 새 줄을 시각 · 이름표 · 본문으로 그린다 — 줄 없는 견본은 글 목록 그대로, 아무것도 없으면 「아직 없음」", async () => {
  const { TrainStep } = await load("components/works/training-steps/train-step.tsx")
  const { initialForm } = await load("lib/works/train/settings.ts")
  const { sample } = await load("lib/data-source/sample.ts")
  const data = (await sample.training()).data
  const base = { model: data.models[0], dataset: null, fileName: null, info: null, form: initialForm(null), onForm: noop, blocked: null, onStart: noop, onRead: noop, onCancel: noop, onSettings: noop, onResult: noop, onGo: noop }
  const running = (extra) => ({ jobId: 8, job: { job_id: 8, status: "running" }, logs: null, report: null, datasetName: null, trainRows: null, testRows: null, createdBy: null, note: null, ...extra })
  const live = render(TrainStep, { ...base, run: running({ logLines: state([line(1, "데이터를 나눴어요"), line(2, "반복 10 / 300", { origin: "engine" })]) }) })
  const seen = text(live)
  assert.match(seen, new RegExp(`${hms(AT)} 학습 컨테이너 데이터를 나눴어요`))
  assert.match(seen, new RegExp(`${hms(AT)} 엔진 반복 10 / 300`))
  assert.match(live, /role="log"/)
  assert.match(live, /data-origin="container"/)
  noCodes(seen, "돌고 있는 학습")
  assert.match(text(render(TrainStep, { ...base, run: running({ logs: ["예시 출력 — 하나"] }) })), /예시 출력 — 하나/)
  assert.match(text(render(TrainStep, { ...base, run: running({ logLines: EMPTY_OUTPUT }) })), /학습 로그 아직 없음/)
})

// ---- 읽기: 실제 출처 ----------------------------------------------------------

test("학습 기록 읽기: 줄 · 시각 · 출처 · 지움 표시가 그대로 실리고, 못 읽으면 null", async () => {
  const { realTrainRun } = await load("lib/data-source/real/training.ts")
  const job = { job_id: 21, kind: "train", status: "succeeded", processed: 3, total: 3, error: null, provenance: null }
  const page = (lines, over = {}) => ({ job_id: 21, kind: "train", scope: "all", lines, truncated: false, dropped_lines: 0, next_after: lines.at(-1)?.seq ?? 0, more: false, finished: true, expired: false, ...over })
  const read = async (routes) => {
    setEnv()
    const f = fakeFetch({ "/train-runs/21": { status: 200, body: job }, "/train-runs/21/report": { status: 404, body: {} }, ...routes })
    try {
      return (await realTrainRun("21")).data.snapshot
    } finally {
      f.restore()
    }
  }
  const ok = await read({ "/train-runs/21/logs?after=0&limit=2000": page([line(1, "첫 줄"), line(2, "둘째 줄", { origin: "engine" })]) })
  assert.deepEqual(ok.logs, ["첫 줄", "둘째 줄"], "글 목록은 그대로")
  assert.deepEqual(ok.logLines.lines.map((l) => [l.seq, l.origin, l.at]), [[1, "container", AT], [2, "engine", AT]])
  const gone = await read({ "/train-runs/21/logs?after=0&limit=2000": page([], { expired: true }) })
  assert.equal(gone.logLines.expired, true)
  assert.deepEqual(log.foldOf(gone.logLines, "train"), { kind: "message", text: "엔진이 오래된 로그를 지웠어요" })
  const bad = await read({ "/train-runs/21/logs?after=0&limit=2000": { status: 500, body: {} } })
  assert.equal(bad.logLines, null)
  assert.equal(log.foldOf(bad.logLines, "train").text, "학습 로그를 읽지 못했어요")
})

// ---- 큰 추론 ------------------------------------------------------------------

/** 중계(/api/deploy-engine/…)를 흉내 내는 가짜 fetch. */
function relayNet(answer) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    const call = { method: init.method ?? "GET", path: String(url).replace("/api/deploy-engine/", "") }
    calls.push(call)
    const r = (await answer(call)) ?? { status: 404, body: { error: { code: "not_found", message: "x" } } }
    return new Response(JSON.stringify(r.body), { status: r.status })
  }
  return { calls, steps: () => calls.map((c) => `${c.method} ${c.path}`), restore: () => void (globalThis.fetch = original) }
}
const servingOn = { ai_model_version_id: 5, prepare: null, serving: { state: "on", desired_state: "on", changed_at: "2026-01-05T09:00:00+09:00" } }
const jobPage = (lines, over = {}) => ({ job_id: 21, kind: "inference", scope: "request_tagged", lines, truncated: false, dropped_lines: 0, next_after: lines.at(-1)?.seq ?? 0, more: false, finished: true, expired: false, ...over })
const bigRun = (logs) => async ({ method, path }) => {
  if (path === "model-versions/5") return { status: 200, body: servingOn }
  if (path === "model-versions/5/predict") return { status: 202, body: { job_id: 21, kind: "batch", status: "queued" } }
  if (path === "inference-jobs/21") return { status: 200, body: { job_id: 21, status: "succeeded", processed: 2, total: 2 } }
  if (path === "inference-jobs/21/result") return { status: 200, body: { result_id: 31 } }
  if (path === "inference-results/31") return { status: 200, body: { result_id: 31, inference_job_id: 21, input_row_count: 2, prediction_count: 2, predictions: [1, 2], storage_object_id: null, execution_ms: 12, created_at: "2026-01-05T09:00:09Z" } }
  if (path.startsWith("inference-jobs/21/logs")) return logs(path)
  return undefined
}
async function drive(port) {
  const { runTable, idleView } = await load("lib/works/table-infer/run.ts")
  const { prepareInput } = await load("lib/works/table-infer/fields.ts")
  const p = prepareInput([{ name: "a", dtype: "float" }], null, { tab: "direct", rows: [{ a: "1.5" }], jsonText: "[]", csv: null })
  assert.equal(p.ok, true)
  const seen = []
  await runTable(port, p.input, idleView, (v) => seen.push(v), () => false)
  return { seen, last: seen.at(-1) }
}
const mkPort = async () => (await load("lib/works/table-infer/real-port.ts")).realPort({ versionId: 5, compositionId: 3, pause: async () => {}, newKey: () => "k-1" })

test("큰 추론: 중계 허용 목록에 줄 읽기가 있고(그 밖은 거절), 잡 번호를 안 뒤로 next_after 로 쪽을 이어 받아 줄이 쌓인다", async () => {
  const route = await load("app/api/deploy-engine/[...path]/route.ts")
  setEnv()
  const f = fakeFetch({ "/inference-jobs/21/logs?after=0&limit=2000": { status: 200, body: { ok: 1 } } })
  try {
    const call = (path) => route.GET(new Request(`http://screen.test/api/deploy-engine/${path}`), { params: Promise.resolve({ path: path.split("?")[0].split("/") }) })
    assert.equal((await call("inference-jobs/21/logs?after=0&limit=2000")).status, 200)
    assert.equal((await call("inference-jobs/21/logs/x")).status, 404)
    assert.equal((await call("inference-jobs/abc/logs")).status, 404)
    assert.equal(f.calls.length, 1, "허용 밖은 엔진을 부르지 않는다")
  } finally {
    f.restore()
  }
  const net = relayNet(bigRun((path) => {
    if (path === "inference-jobs/21/logs?after=0&limit=2000") return { status: 200, body: jobPage([line(1, "첫 쪽 하나"), line(2, "첫 쪽 둘", { origin: "engine" })], { more: true }) }
    if (path === "inference-jobs/21/logs?after=2&limit=2000") return { status: 200, body: jobPage([line(5, "둘째 쪽")], { more: false }) }
    if (path === "inference-jobs/21/logs?after=5&limit=2000") return { status: 200, body: jobPage([]) }
    return undefined
  }))
  try {
    const { last } = await drive(await mkPort())
    assert.equal(last.phase, "done")
    assert.deepEqual(net.steps().filter((s) => s.includes("/logs")), ["GET inference-jobs/21/logs?after=0&limit=2000", "GET inference-jobs/21/logs?after=2&limit=2000"], "next_after 로 이어 받고, 더 없으면 멈춘다")
    assert.deepEqual(last.jobLogs.lines.map((l) => l.seq), [1, 2, 5])
    assert.equal(last.jobLogs.scope, "request_tagged")
    assert.equal(log.rowsOf(last.jobLogs, "inference")[1].badge, "엔진")
    assert.match(text(render(EngineLogFold, { logs: last.jobLogs, kind: "inference" })), /추론 로그 \(3줄\)/)
  } finally {
    net.restore()
  }
})

test("큰 추론: 줄을 못 읽어도 추론은 끝나고 「읽지 못했어요」, 줄이 없으면 「없어요」 — 바로 답받는 추론은 줄 길을 아예 부르지 않는다", async () => {
  const net = relayNet(bigRun(() => ({ status: 500, body: { error: { code: "internal", message: "x" } } })))
  try {
    const { last } = await drive(await mkPort())
    assert.equal(last.phase, "done", "줄 읽기 실패가 추론을 실패시키지 않는다")
    assert.equal(last.jobLogs, null)
    assert.match(text(render(EngineLogFold, { logs: last.jobLogs, kind: "inference" })), /추론 로그를 읽지 못했어요/)
  } finally {
    net.restore()
  }
  const empty = relayNet(bigRun(() => ({ status: 200, body: jobPage([]) })))
  try {
    const { last } = await drive(await mkPort())
    assert.match(text(render(EngineLogFold, { logs: last.jobLogs, kind: "inference" })), /엔진이 남긴 추론 로그가 없어요/)
  } finally {
    empty.restore()
  }
  const direct = relayNet(async ({ path }) => {
    if (path === "model-versions/5") return { status: 200, body: servingOn }
    if (path === "model-versions/5/predict") return { status: 200, body: { result_id: 11, predictions: [1.25] } }
    if (path === "inference-results/11") return { status: 200, body: { result_id: 11, inference_job_id: null, input_row_count: 1, prediction_count: 1, predictions: [1.25], storage_object_id: null, execution_ms: 12, created_at: "" } }
    return undefined
  })
  try {
    const { last } = await drive(await mkPort())
    assert.equal(last.jobLogs, undefined)
    assert.equal(direct.steps().some((s) => s.includes("/logs")), false)
  } finally {
    direct.restore()
  }
})

test("추론 진행 칸: 큰 추론이면 접힌 추론 로그, 바로 답받는 추론이면 엔진 로그가 없다는 한 줄 — 도는 동안에는 말하지 않는다", async () => {
  const { TableRunProgress } = await load("components/works/inference-table/run-progress.tsx")
  const { idleView } = await load("lib/works/table-infer/run.ts")
  const step = { id: "answer", label: "답 받음", status: "done", startedAt: 0, took: 100, note: null }
  const direct = render(TableRunProgress, { view: { ...idleView, phase: "done", log: [step], startedAt: 0, finishedAt: 100 }, now: null, expectedSeconds: null })
  assert.match(text(direct), /이 추론은 엔진 로그가 없어요 · 단계 시각만 기록돼요/)
  assert.doesNotMatch(text(direct), /추론 로그/)
  const running = render(TableRunProgress, { view: { ...idleView, phase: "sending", log: [{ ...step, status: "running", took: null }], startedAt: 0 }, now: 50, expectedSeconds: null })
  assert.doesNotMatch(text(running), /엔진 로그가 없어요/)
  const big = render(TableRunProgress, { view: { ...idleView, phase: "done", log: [step], job: { job_id: 21, status: "succeeded", processed: 2, total: 2 }, jobLogs: state(nLines(4)), startedAt: 0, finishedAt: 100 }, now: null, expectedSeconds: null })
  assert.match(text(big), /추론 로그 \(4줄\)/)
  assert.doesNotMatch(text(big), /엔진 로그가 없어요/)
  noCodes(text(big), "큰 추론")
  noCodes(text(direct), "바로 답받는 추론")
})

test("엔진 로그 보기 코드에는 타이머가 없다 — 줄 수가 바뀔 때와 스크롤 때만 움직인다", () => {
  for (const p of ["components/works/engine-log.tsx", "lib/training/engine-log.ts"]) assert.doesNotMatch(readFileSync(join(root, p), "utf8"), /setTimeout|setInterval|requestAnimationFrame/, p)
})
