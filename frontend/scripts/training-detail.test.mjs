// 학습 결과 화면 세 덩어리: 학습 설정 표 · 학습 오차 곡선 · 점수 옆 노란 상자, 그리고 모델 묶음 meta.json 의 행 수 읽기.
// 가짜 fetch · 지어낸 값. 의존 없음:  node --test scripts/training-detail.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { deflateRawSync } from "node:zlib"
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
const noCodes = (t, label = "") => {
  assert.doesNotMatch(t, /[a-z]+(\.[a-z_]+)+/, `${label} 점으로 이은 코드가 보인다: ${t}`)
  assert.doesNotMatch(t, /[A-Z_]{4,}:/, `${label} 대문자 코드 머리가 보인다: ${t}`)
}

const curve = await load("lib/training/curve.ts")
const detail = await load("lib/training/run-detail.ts")
const meta = await load("lib/training/bundle-meta.ts")
const rowRoute = await load("app/api/training/runs/[id]/row-counts/route.ts")

// ---- 지어낸 값 ------------------------------------------------------------------

const LINES = [
  "학습 준비 시작 — 데이터셋 확인",
  "0:\tlearn: 0.0236950\ttotal: 50.9ms\tremaining: 50.8s",
  "단계 1/1000 · 체크포인트 없음",
  "500:\tlearn: 0.0012000\ttotal: 300ms\tremaining: 300ms",
  "999:\tlearn: 0.0008412\ttotal: 598ms\tremaining: 0us",
]

const report = (over = {}) => ({
  run: { created_at: "2026-12-17T08:38:24.725355Z", started_at: "2026-12-17T08:38:26.290359Z", finished_at: "2026-12-17T08:38:52.926988Z", elapsed_seconds: 26.6 },
  recipe: { algorithm: "catboost", hyperparameters: { depth: 6, iterations: 1000, l2_leaf_reg: 3, learning_rate: 0.05 }, split_method: "random", time_column: null, train_ratio: 0.7, valid_ratio: 0.1, test_ratio: 0.2, random_seed: 42, problem_type: "regression" },
  result: { primary_metric_name: "rmse", primary_metric_value: 0.0259, metrics: { rmse: 0.0259, mae: 0.02, r2: -0.108 }, valid_metrics: { rmse: 0.03, mae: 0.022, r2: -0.2 } },
  model_file: null, events: [], container: null, log: null,
  ...over,
})
const runOf = (over = {}) => ({ jobId: 8, job: { job_id: 8, status: "succeeded" }, logs: LINES, report: report(), datasetName: null, trainRows: null, testRows: null, createdBy: null, note: null, ...over })
const COUNTS = { train: 139, valid: 19, test: 41 }
const props = { base: null, split: null, exampleHref: null, onRestart: null, modelHref: null }

// 가짜 zip(저장 0 · deflate 8). 시험에서만 쓴다.
function zip(entries) {
  const u16 = (n) => Buffer.from([n & 255, (n >> 8) & 255])
  const u32 = (n) => Buffer.from([n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255])
  const locals = []
  const centrals = []
  let at = 0
  for (const { name, data, method = 8 } of entries) {
    const raw = Buffer.from(data)
    const body = method === 8 ? deflateRawSync(raw) : raw
    const nm = Buffer.from(name)
    const local = Buffer.concat([u32(0x04034b50), u16(20), u16(0), u16(method), u16(0), u16(0), u32(0), u32(body.length), u32(raw.length), u16(nm.length), u16(0), nm, body])
    centrals.push(Buffer.concat([u32(0x02014b50), u16(20), u16(20), u16(0), u16(method), u16(0), u16(0), u32(0), u32(body.length), u32(raw.length), u16(nm.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(at), nm]))
    locals.push(local)
    at += local.length
  }
  const central = Buffer.concat(centrals)
  return new Uint8Array(Buffer.concat([...locals, central, u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(central.length), u32(at), u16(0)]))
}
const metaJson = (extra = {}) => JSON.stringify({ algorithm: "catboost", row_counts: COUNTS, ...extra })

/** 엔진 대역. */
function fakeEngine(reply) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), headers: Object.fromEntries(new Headers(init.headers ?? {}).entries()) })
    const r = typeof reply === "function" ? reply(String(url)) : reply
    if (r === "throw") throw new TypeError("fetch failed")
    return new Response(r.body ?? null, { status: r.status ?? 200, headers: r.headers ?? {} })
  }
  return { calls, restore: () => void (globalThis.fetch = original) }
}

// ---- 곡선 읽기 ------------------------------------------------------------------

test("곡선 읽기: CatBoost 줄만 점이 되고, 섞인 줄은 건너뛰며, 맞는 줄이 없으면 null · 반복 번호 순 · 다시 시도한 번호는 나중 값", () => {
  assert.deepEqual(curve.curveOf(LINES), [{ iteration: 0, value: 0.023695 }, { iteration: 500, value: 0.0012 }, { iteration: 999, value: 0.0008412 }])
  assert.equal(curve.curveOf(["단계 1/500 · 체크포인트 없음", "학습 준비 시작"]), null)
  assert.equal(curve.curveOf([]), null)
  // 다른 알고리즘 · 다른 꼴: 읽지 않는다
  assert.equal(curve.curveOf(["[100]\tvalid_0's rmse: 0.5", "learn: 0.5", "10: test: 0.4", "x0:\tlearn: 0.5", "5:\tlearn: abc"]), null)
  assert.deepEqual(curve.curveOf(["10:\tlearn: 0.5", "0:\tlearn: 0.9", "10:\tlearn: 0.4", "1:\tlearn: 1e-3"]), [{ iteration: 0, value: 0.9 }, { iteration: 1, value: 0.001 }, { iteration: 10, value: 0.4 }])
  // 이 쪽은 줄 본문만 본다: 생략 자리 줄은 맞지 않는다
  const out = { lines: [{ seq: 1, at: "", attempt: 1, origin: "engine", text: "── 가운데 3 줄 생략 ──" }, { seq: 2, at: "", attempt: 1, origin: "container", text: "0:\tlearn: 0.5\ttotal: 1ms" }, { seq: 3, at: "", attempt: 1, origin: "container", text: "9:\tlearn: 0.1\ttotal: 1ms" }], lastSeq: 3, truncated: true, dropped: 3, scope: "all", expired: false }
  return load("components/works/training-steps/run-detail.tsx").then(({ curveOfRun }) => {
    assert.equal(curveOfRun({ logs: null, logLines: out }).length, 2)
    assert.equal(curveOfRun({ logs: null, logLines: null }), null)
    assert.equal(curveOfRun({ logs: LINES }).length, 3)
  })
})

test("곡선 그림: 점이 n 개면 점 n 개 · 선 하나 · 눈금 글자와 축 이름 · 검증 곡선 없음 한 줄, 점이 둘보다 적으면 그리지 않는다", async () => {
  const { CurveCard } = await load("components/works/training-steps/run-detail.tsx")
  const html = render(CurveCard, { points: curve.curveOf(LINES) })
  assert.equal((html.match(/<circle/g) ?? []).length, 3)
  assert.equal((html.match(/<path/g) ?? []).length, 1)
  assert.match(html, /data-points="3"/)
  const seen = text(html)
  assert.match(seen, /학습 오차 곡선/)
  assert.match(seen, /반복/)
  assert.match(seen, /학습 오차/)
  assert.match(seen, /0 250 500 749 999/, "가로 눈금")
  assert.match(seen, /0 0\.0079 0\.0158 0\.0237/, "세로 눈금(0 부터 가장 큰 값까지)")
  assert.match(seen, /검증 곡선은 없어요 — 엔진이 학습 중에 검증 오차를 재지 않아요\./)
  for (const few of [null, [], [{ iteration: 0, value: 1 }]]) assert.equal(render(CurveCard, { points: few }), "")
  assert.equal(curve.chartOf(curve.curveOf(["0:\tlearn: 1", "0:\tlearn: 2"])), null, "같은 반복 번호는 점 하나")
})

// ---- 학습 설정 표 ---------------------------------------------------------------

test("학습 설정 표: 보고의 설정 · 묶음의 행 수 · 시각에서만 채우고, 설정에 없는 값만 「(기본값)」 이며, 행 수를 못 읽으면 「아직 없음」", () => {
  const rows = (r, counts) => Object.fromEntries(detail.settingsRows(r, counts).map((x) => [x.label, x.value]))
  const full = rows(report(), COUNTS)
  assert.equal(full["알고리즘 (Algorithm)"], "CatBoost")
  assert.equal(full["반복 횟수 (Iterations)"], "1000")
  assert.equal(full["트리 깊이 (Depth)"], "6")
  assert.equal(full["학습률 (Learning rate)"], "0.05")
  assert.equal(full["L2 정규화 (L2 leaf regularization)"], "3")
  assert.equal(full["나누는 방식 (Split method)"], "무작위 (Random)")
  assert.equal(full["나누는 비율 (Split ratio) 학습 · 검증 · 평가"], "70% · 10% · 20%")
  assert.equal(full["시드 (Random seed)"], "42")
  assert.equal(full["행 수 (Rows) 학습 · 검증 · 평가"], "139 · 19 · 41")
  assert.equal(full["걸린 시간 (Elapsed) 전체 · 학습"], "전체 28초 · 학습 27초")
  assert.ok(!Object.values(full).some((v) => v.includes("(기본값)")), "설정에 다 있으면 기본값 표시가 없다")
  // 설정에 없는 값만 이미지 기본값 + 표시
  const partial = rows(report({ recipe: { ...report().recipe, hyperparameters: { iterations: 200 } } }), COUNTS)
  assert.equal(partial["반복 횟수 (Iterations)"], "200")
  assert.equal(partial["트리 깊이 (Depth)"], "6 (기본값)")
  assert.equal(partial["학습률 (Learning rate)"], "0.05 (기본값)")
  assert.equal(partial["L2 정규화 (L2 leaf regularization)"], "3 (기본값)")
  // 시간 순서 + 시간 열
  const timed = rows(report({ recipe: { ...report().recipe, split_method: "time_based", time_column: "측정시각" } }), COUNTS)
  assert.equal(timed["나누는 방식 (Split method)"], "시간 순서 (Time-based) · 시간 열 측정시각")
  // 행 수: 못 읽음 → 아직 없음 · 읽는 중 → 불러오는 중. 비율로 세지 않는다.
  assert.equal(rows(report(), null)["행 수 (Rows) 학습 · 검증 · 평가"], "아직 없음")
  assert.equal(rows(report(), "loading")["행 수 (Rows) 학습 · 검증 · 평가"], "불러오는 중")
  // 모르는 알고리즘은 이미지 기본값을 짐작하지 않는다
  const odd = detail.settingsRows(report({ recipe: { ...report().recipe, algorithm: "mystery", hyperparameters: { alpha: 2 } } }), null)
  assert.ok(odd.some((r) => r.value === "2"))
  assert.ok(!odd.some((r) => r.value.includes("(기본값)")))
  assert.equal(detail.settingsRows(report({ recipe: {} }), null), null, "알고리즘이 없으면 표가 없다")
  assert.equal(detail.settingsRows(null, null), null)
})

test("걸린 시간: 보고의 시각 칸에서만 — 끝이 없으면 학습 중이라 값이 없고, 거꾸로 된 시각 · 읽지 못하는 글도 「아직 없음」(elapsed_seconds 로 지어내지 않는다)", () => {
  const base = report().run
  assert.equal(detail.elapsedText(report()), "전체 28초 · 학습 27초")
  assert.equal(detail.elapsedText(report({ run: { ...base, finished_at: null } })), "전체 아직 없음 · 학습 아직 없음")
  assert.equal(detail.elapsedText(report({ run: { ...base, started_at: null } })), "전체 28초 · 학습 아직 없음")
  assert.equal(detail.elapsedText(report({ run: { ...base, created_at: "아님" } })), "전체 아직 없음 · 학습 27초")
  assert.equal(detail.elapsedText(report({ run: { ...base, finished_at: "2020-01-01T00:00:00Z" } })), "전체 아직 없음 · 학습 아직 없음")
  assert.equal(detail.elapsedText(report({ run: { elapsed_seconds: 99 } })), "전체 아직 없음 · 학습 아직 없음")
  assert.equal(detail.elapsedText(null), "전체 아직 없음 · 학습 아직 없음")
  assert.deepEqual([0.4, 5, 59.6, 60, 72, 3600, 3720].map(detail.durationText), ["1초 미만", "5초", "1분", "1분", "1분 12초", "1시간", "1시간 2분"])
})

// ---- 노란 상자 ------------------------------------------------------------------

test("노란 상자: R² 가 0 보다 작으면 그 뜻 · 검증 오차가 평가의 세 배 이상이면 · 학습 오차 마지막 값이 평가 RMSE 의 3분의 1 이하면 숫자만 나란히, 원인 낱말은 없다", () => {
  const pts = curve.curveOf(LINES)
  const notes = detail.metricNotes({ report: report(), curve: pts, hasBase: false })
  assert.deepEqual(notes, [detail.NEGATIVE_R2_NOTE, "학습 오차 마지막 값 0.0008 · 평가 RMSE 0.0259"])
  const worse = detail.metricNotes({ report: report({ result: { metrics: { rmse: 0.01, mae: 0.01 }, valid_metrics: { rmse: 0.031, mae: 0.02 } } }), curve: null, hasBase: false })
  assert.deepEqual(worse, ["검증 RMSE 0.0310 · 평가 RMSE 0.0100"])
  for (const n of [...notes, ...worse, detail.NEGATIVE_R2_NOTE, detail.REGISTERED_BASE_NOTE, detail.NO_VALID_CURVE_NOTE]) assert.doesNotMatch(n, /과적합|적어서|부족|때문|이유|원인|탓/, n)
  // 문턱 밑 · 종류 아님 · 값 없음 → 줄 없음
  assert.deepEqual(detail.metricNotes({ report: report({ result: { metrics: { rmse: 0.0088, r2: 0.07 }, valid_metrics: { rmse: 0.0087 } } }), curve: curve.curveOf(["0:\tlearn: 0.0084", "499:\tlearn: 0.0063"]), hasBase: false }), [])
  assert.deepEqual(detail.metricNotes({ report: report({ recipe: { problem_type: "binary_classification" } }), curve: pts, hasBase: false }).filter((n) => n.startsWith("학습 오차")), [])
  assert.deepEqual(detail.metricNotes({ report: null, curve: null, hasBase: false }), [])
  assert.deepEqual(detail.metricNotes({ report: report({ result: { metrics: { rmse: 0 }, valid_metrics: { rmse: 1 } } }), curve: null, hasBase: false }), [], "평가 값이 0 이면 배수를 셈하지 않는다")
  assert.deepEqual(detail.metricNotes({ report: report({ result: { metrics: { rmse: 0.02 } } }), curve: [{ iteration: 0, value: 1 }], hasBase: false }), [], "점이 하나면 곡선이 아니다")
  // 기존 모델 점수 안내는 한 곳에서 한 번만
  assert.deepEqual(detail.metricNotes({ report: report({ result: { metrics: { r2: 0.5 } } }), curve: null, hasBase: true }), [detail.REGISTERED_BASE_NOTE])
})

test("결과 화면: 노란 상자는 점수 표 바로 밑 한 곳 — R² · 등록값 안내는 한 번씩만, 기존 점수가 없으면 등록값 안내가 없고, 중요도 · 실제 대 예측 · 큰 오차 · MAPE 자리는 없다", async () => {
  const { ResultStep } = await load("components/works/training-steps/result-step.tsx")
  const compare = { metrics: [{ name: "rmse", value: 0.5 }], measured: true, versionId: null }
  const html = render(ResultStep, { ...props, run: runOf(), compare, directions: [{ name: "rmse", higher_is_better: false }] })
  const seen = text(html)
  assert.equal((seen.match(/R² 가 0 보다 작아요/g) ?? []).length, 1)
  assert.equal((seen.match(/등록할 때 적어 둔 값이라/g) ?? []).length, 1)
  assert.match(seen, /학습 오차 마지막 값 0\.0008 · 평가 RMSE 0\.0259/)
  assert.match(html, /<ul aria-label="점수를 볼 때 알아 둘 것" class="[^"]*bg-warning\/10/)
  assert.ok(html.indexOf("점수를 볼 때 알아 둘 것") > html.indexOf("기존 모델과 이번 학습 비교") && html.indexOf("점수를 볼 때 알아 둘 것") < html.indexOf("학습 번호"))
  assert.doesNotMatch(text(render(ResultStep, { ...props, run: runOf(), compare: null, directions: [] })), /등록할 때 적어 둔 값이라/)
  assert.doesNotMatch(seen, /중요도|Importance|실제 값|예측 값|큰 오차|MAPE|과적합/)
  // 학습 설정 표 · 곡선도 같은 화면에, 행 수는 읽는 동안 「불러오는 중」
  assert.match(seen, /학습 설정 알고리즘 \(Algorithm\) CatBoost 반복 횟수 \(Iterations\) 1000/)
  assert.match(seen, /행 수 \(Rows\) 학습 · 검증 · 평가 불러오는 중/)
  assert.match(seen, /학습 오차 곡선/)
  // 곡선이 없으면(다른 알고리즘) 곡선 칸만 빠진다
  const none = text(render(ResultStep, { ...props, run: runOf({ logs: ["단계 1/10"] }), compare: null, directions: [] }))
  assert.match(none, /학습 설정/)
  assert.doesNotMatch(none, /학습 오차 곡선|검증 곡선은 없어요/)
  // 학습 행 수 · 시험 행 수는 학습 설정 표가 맡는다(옛 「아직 없음」 두 줄은 없다)
  assert.doesNotMatch(seen, /학습 행 수|시험 행 수/)
})

// ---- 행 수 읽기(서버) -----------------------------------------------------------

test("묶음 meta.json: 행 수 셋을 읽고, zip 이 아니거나 meta.json 이 없거나 크거나 칸이 틀리면 null", async () => {
  assert.deepEqual(await meta.rowCountsFromBundle(zip([{ name: "entry.py", data: "x" }, { name: "meta.json", data: metaJson() }])), COUNTS)
  assert.deepEqual(await meta.rowCountsFromBundle(zip([{ name: "meta.json", data: metaJson(), method: 0 }])), COUNTS, "저장(무압축)도 읽는다")
  assert.equal(await meta.rowCountsFromBundle(Uint8Array.from([1, 2, 3, 4, 5, 6])), null, "zip 이 아님")
  assert.equal(await meta.rowCountsFromBundle(new Uint8Array(0)), null)
  assert.equal(await meta.rowCountsFromBundle(zip([{ name: "entry.py", data: "x" }])), null, "meta.json 없음")
  assert.equal(await meta.rowCountsFromBundle(zip([{ name: "model/meta.json", data: metaJson() }])), null, "맨 위가 아니면 읽지 않는다")
  assert.equal(await meta.rowCountsFromBundle(zip([{ name: "meta.json", data: "{깨짐" }])), null, "JSON 아님")
  for (const bad of [{ train: 1, valid: 2 }, { train: 1.5, valid: 2, test: 3 }, { train: -1, valid: 2, test: 3 }, { train: "1", valid: 2, test: 3 }, null]) {
    assert.equal(await meta.rowCountsFromBundle(zip([{ name: "meta.json", data: JSON.stringify({ row_counts: bad }) }])), null, JSON.stringify(bad))
  }
  // 풀린 크기가 상한을 넘으면(압축하면 작아도) 풀지 않는다
  const big = metaJson({ pad: " ".repeat(meta.MAX_META_BYTES + 10) })
  assert.ok(deflateRawSync(Buffer.from(big)).length < 10_000)
  assert.equal(await meta.rowCountsFromBundle(zip([{ name: "meta.json", data: big }])), null)
  // 칸이 말한 크기보다 실제로 큰 거짓 항목도 상한에서 멈춘다
  const lie = zip([{ name: "meta.json", data: metaJson({ pad: " ".repeat(meta.MAX_META_BYTES * 2) }) }])
  const view = new DataView(lie.buffer)
  const central = lie.length - 22 - 46 - "meta.json".length
  assert.equal(view.getUint32(central, true), 0x02014b50)
  view.setUint32(central + 24, 100, true)
  assert.equal(await meta.rowCountsFromBundle(lie), null)
})

test("행 수 길: 엔진 묶음에서 읽어 서버가 정한 행위자로 부르고, 받는 크기 상한 · 엔진 실패 · 엔진 닿지 않음 · 허용 밖 번호는 모두 null 이거나 거절 — 엔진 글은 새지 않는다", async () => {
  setEnv()
  const good = zip([{ name: "meta.json", data: metaJson() }])
  const ask = (id) => rowRoute.GET(new Request(`http://screen.test/api/training/runs/${id}/row-counts`, { headers: { "x-actor-user-id": "99" } }), { params: Promise.resolve({ id: String(id) }) })
  let net = fakeEngine({ body: good, headers: { "content-length": String(good.length) } })
  try {
    const res = await ask(9)
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { rowCounts: COUNTS })
    assert.equal(res.headers.get("cache-control"), "no-store")
    assert.deepEqual(net.calls.map((c) => c.url), [`${ENGINE}/train-runs/9/artifacts/bundle`])
    assert.equal(net.calls[0].headers["x-actor-user-id"], "7", "서버가 정한 행위자, 브라우저가 보낸 99 는 아님")
  } finally {
    net.restore()
  }
  // 알린 크기가 상한을 넘으면 몸통을 읽지 않는다
  net = fakeEngine({ body: good, headers: { "content-length": String(meta.MAX_BUNDLE_BYTES + 1) } })
  try {
    assert.equal(await meta.readRowCounts(9), null)
  } finally {
    net.restore()
  }
  // 크기를 알리지 않아도 흘러 들어오는 양이 상한을 넘으면 멈춘다
  const stream = new ReadableStream({ start(c) { for (let i = 0; i < 5; i++) c.enqueue(new Uint8Array(20_000_000)); c.close() } })
  net = fakeEngine({ body: stream })
  try {
    assert.equal(await meta.readRowCounts(9), null)
  } finally {
    net.restore()
  }
  for (const reply of [{ status: 404, body: JSON.stringify({ error: { code: "x", message: "model_file_missing" } }) }, { status: 500 }, "throw"]) {
    net = fakeEngine(reply)
    try {
      const res = await ask(9)
      assert.equal(res.status, 200)
      const body = await res.json()
      assert.deepEqual(body, { rowCounts: null })
      assert.doesNotMatch(JSON.stringify(body), /model_file_missing/)
    } finally {
      net.restore()
    }
  }
  net = fakeEngine({ body: good })
  try {
    for (const id of ["0", "09", "abc", "9;x", "99999999999"]) assert.equal((await ask(id)).status, 404, id)
    assert.equal(net.calls.length, 0, "거절한 번호는 엔진까지 가지 않는다")
  } finally {
    net.restore()
  }
})

test("행 수 요청(브라우저): 화면 서버 길의 답에서 세 칸만 읽고, 실패 · 틀린 꼴은 null", async () => {
  const answer = (status, body) => async () => new Response(body === undefined ? null : JSON.stringify(body), { status })
  assert.deepEqual(await detail.requestRowCounts(answer(200, { rowCounts: COUNTS }), 9), COUNTS)
  assert.equal(await detail.requestRowCounts(answer(200, { rowCounts: null }), 9), null)
  assert.equal(await detail.requestRowCounts(answer(200, { rowCounts: { train: 1 } }), 9), null)
  assert.equal(await detail.requestRowCounts(answer(404, { error: {} }), 9), null)
  assert.equal(await detail.requestRowCounts(async () => { throw new TypeError("fetch failed") }, 9), null)
  const urls = []
  await detail.requestRowCounts(async (url) => (urls.push(String(url)), new Response("{}")), 9)
  assert.deepEqual(urls, ["/api/training/runs/9/row-counts"])
})

// ---- 영어 코드 관문 ---------------------------------------------------------------

test("영어 코드 관문: 설정 표 · 곡선 · 노란 상자 · 행 수 칸 어디에도 점으로 이은 코드 · 대문자 코드 머리가 보이지 않는다", async () => {
  const { ResultStep } = await load("components/works/training-steps/result-step.tsx")
  const { SettingsTable } = await load("components/works/training-steps/run-detail.tsx")
  const compare = { metrics: [{ name: "rmse", value: 0.5 }], measured: true, versionId: null }
  noCodes(text(render(ResultStep, { ...props, run: runOf(), compare, directions: [] })), "결과 화면")
  for (const counts of [COUNTS, null, "loading"]) {
    for (const algorithm of ["catboost", "xgboost", "lightgbm", "random_forest", "mystery"]) {
      const r = report({ recipe: { ...report().recipe, algorithm, hyperparameters: {} } })
      noCodes(text(render(SettingsTable, { run: { report: r }, counts })), `${algorithm} ${counts}`)
    }
  }
})
