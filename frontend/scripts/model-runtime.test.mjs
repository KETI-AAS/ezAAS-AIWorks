// 0343: 모델 상세 · 추론 화면의 「프레임워크」 · 「실행 환경」 은 AAS 에 적힌 값이 아니라 AI 엔진이 실제로 실행하는 환경(runtime)을 보인다.
// 화면 글은 순수 함수(lib/registry/runtime-view.ts)로 만들고, 엔진 읽기는 가짜 fetch 로 시험한다. 지어낸 시험값.
//   node --test scripts/model-runtime.test.mjs
import assert from "node:assert/strict"
import { test } from "node:test"

import { datasetDetail, fakeFetch, load, modelDetail, modelRow, readyContract, registration, setEnv } from "./real-support.mjs"

const { runtimeView, runtimeEnvLine, parseRuntime, canonicalFramework } = await load("lib/registry/runtime-view.ts")
const { runtimeOfReply, loadEngineRuntime } = await load("lib/registry/engine-runtime.ts")
const { realInference } = await load("lib/data-source/real/inference-page.ts")
const { loadCatalogModel } = await load("lib/api/registry-engine-catalog.ts")

const rt = (framework, framework_version, python = "3.12", accelerator = "cpu") => ({ framework, framework_version, python, accelerator })

test("엔진은 ONNX 런타임인데 AAS 는 scikit-learn 이면 런타임 이름을 보이고 한 줄을 붙인다(판 29)", () => {
  const v = runtimeView("scikit-learn", rt("onnx", "1.31.1"))
  assert.equal(v.value, "ONNX 런타임 1.31.1")
  assert.equal(v.note, "AAS 에는 scikit-learn으로 적혀 있어요 — AI 엔진은 ONNX 런타임으로 실행해요")
  assert.equal(v.python, "3.12")
  assert.equal(v.accelerator, "CPU")
})

test("AAS 와 엔진이 같은 프레임워크면 한 줄이 없다 — 대소문자 · sklearn 별칭 · 뒤의 버전 글은 같은 이름으로 본다(판 28)", () => {
  assert.equal(runtimeView("CatBoost", rt("catboost", "1.2.10")).value, "CatBoost 1.2.10")
  assert.equal(runtimeView("CatBoost", rt("catboost", "1.2.10")).note, null)
  assert.equal(runtimeView("catboost", rt("catboost", "1.2.10")).note, null)
  assert.equal(runtimeView("scikit-learn 1.7", rt("sklearn", "1.7.2")).note, null)
  assert.equal(runtimeView("Scikit-Learn", rt("sklearn", "1.7.2")).note, null)
  assert.equal(runtimeView("sklearn", rt("sklearn", "1.7.2")).value, "scikit-learn 1.7.2")
  assert.equal(runtimeView("XGBoost", rt("xgboost", "2.1.0")).note, null)
  assert.equal(runtimeView("PyTorch 2.3", rt("pytorch", "2.3.0")).note, null)
})

test("엔진 정보가 없으면(null) AAS 값 그대로이고 한 줄 · 파이썬 · 실행 장치가 없다", () => {
  assert.deepEqual(runtimeView("scikit-learn", null), { value: "scikit-learn", note: null, python: null, accelerator: null })
  assert.deepEqual(runtimeView("", null), { value: "", note: null, python: null, accelerator: null })
  assert.deepEqual(runtimeView(null, undefined), { value: "", note: null, python: null, accelerator: null })
})

test("파이토치 「2.15.0+cpu」 는 읽기 쉬운 글로 — 판 31", () => {
  const v = runtimeView("PyTorch", rt("pytorch", "2.15.0+cpu"))
  assert.equal(v.value, "PyTorch 2.15.0 (CPU)")
  assert.equal(v.note, null)
  assert.equal(runtimeView("PyTorch", rt("pytorch", "2.5.1+cu121")).value, "PyTorch 2.5.1 (CUDA 12.1)")
  assert.equal(runtimeView("PyTorch", rt("pytorch", "2.5.1+")).value, "PyTorch 2.5.1")
  assert.equal(runtimeView("PyTorch", rt("pytorch", "")).value, "PyTorch")
})

test("AAS 가 다를 때 한 줄의 「으로 · 로」 는 끝 글자를 따른다", () => {
  assert.equal(runtimeView("ONNX", rt("pytorch", "2.15.0+cpu")).note, "AAS 에는 ONNX로 적혀 있어요 — AI 엔진은 PyTorch로 실행해요")
  assert.equal(runtimeView("LightGBM", rt("onnx", "1.31.1")).note, "AAS 에는 LightGBM으로 적혀 있어요 — AI 엔진은 ONNX 런타임으로 실행해요")
  assert.equal(runtimeView("Custom", rt("sklearn", "1.7.2")).note, "AAS 에는 Custom으로 적혀 있어요 — AI 엔진은 scikit-learn으로 실행해요")
  assert.equal(runtimeView("TensorFlow", rt("onnx", "1.31.1")).note, "AAS 에는 TensorFlow로 적혀 있어요 — AI 엔진은 ONNX 런타임으로 실행해요")
})

test("AAS 에 프레임워크가 적혀 있지 않으면 비교할 것이 없어 한 줄이 없다", () => {
  const v = runtimeView("", rt("onnx", "1.31.1"))
  assert.equal(v.value, "ONNX 런타임 1.31.1")
  assert.equal(v.note, null)
  assert.equal(runtimeView(null, rt("onnx", "1.31.1")).note, null)
})

test("파이썬 · 실행 장치: 비면 null, 장치 낱말은 읽기 쉽게, 모르는 값은 그대로", () => {
  assert.equal(runtimeView("x", rt("onnx", "1", "", "")).python, null)
  assert.equal(runtimeView("x", rt("onnx", "1", "", "")).accelerator, null)
  assert.equal(runtimeView("x", rt("onnx", "1", "3.12.4", "gpu")).accelerator, "GPU")
  assert.equal(runtimeView("x", rt("onnx", "1", "3.12.4", "cuda")).accelerator, "GPU (CUDA)")
  assert.equal(runtimeView("x", rt("onnx", "1", "3.12.4", "mps")).accelerator, "mps")
  assert.equal(runtimeView("x", rt("onnx", "1", "3.12.4", "cpu")).python, "3.12.4")
})

test("엔진이 모르는 새 프레임워크 낱말은 엔진 글 그대로 보인다", () => {
  assert.equal(runtimeView("x", rt("jax", "0.4.30")).value, "jax 0.4.30")
})

test("비교용 이름: 별칭과 버전 꼬리", () => {
  assert.equal(canonicalFramework("scikit-learn 1.7"), "sklearn")
  assert.equal(canonicalFramework("sklearn"), "sklearn")
  assert.equal(canonicalFramework("ONNX Runtime 1.20"), "onnx")
  assert.equal(canonicalFramework("PyTorch (CPU)"), "pytorch")
  assert.equal(canonicalFramework("torch2"), "pytorch")
})

test("추론 화면 실행 환경 한 줄: 런타임 · 파이썬 · 장치, 없으면 null(지금 글을 그대로 둔다)", () => {
  assert.equal(runtimeEnvLine(rt("onnx", "1.31.1")), "ONNX 런타임 1.31.1 · 파이썬 3.12 · CPU")
  assert.equal(runtimeEnvLine(rt("pytorch", "2.15.0+cpu", "", "")), "PyTorch 2.15.0 (CPU)")
  assert.equal(runtimeEnvLine(null), null)
  assert.equal(runtimeEnvLine(undefined), null)
})

test("옛 엔진(runtime 칸 없음) · 꼴이 다른 칸은 null 과 같다", () => {
  assert.equal(parseRuntime(undefined), null)
  assert.equal(parseRuntime(null), null)
  assert.equal(parseRuntime("onnx"), null)
  assert.equal(parseRuntime([]), null)
  assert.equal(parseRuntime({ framework: "" }), null)
  assert.equal(parseRuntime({ framework: 3 }), null)
  assert.deepEqual(parseRuntime({ framework: "onnx", framework_version: "1.31.1", python: "3.12", accelerator: "cpu" }), rt("onnx", "1.31.1"))
  assert.deepEqual(parseRuntime({ framework: "onnx" }), rt("onnx", "", "", ""))
  // 칸이 없는 응답으로 만든 화면 글은 null 로 만든 것과 같다.
  const oldEngine = runtimeOfReply({ status: 200, body: { ai_model_version_id: 29, prepare: null, serving: { state: "off" } } })
  assert.equal(oldEngine, null)
  assert.deepEqual(runtimeView("scikit-learn", oldEngine), runtimeView("scikit-learn", null))
  assert.equal(runtimeOfReply(null), null)
  assert.equal(runtimeOfReply({ status: 404, body: { runtime: rt("onnx", "1") } }), null)
  assert.equal(runtimeOfReply({ status: 200, body: null }), null)
  assert.deepEqual(runtimeOfReply({ status: 200, body: { runtime: rt("onnx", "1.31.1") } }), rt("onnx", "1.31.1"))
  assert.equal(runtimeOfReply({ status: 200, body: { runtime: null } }), null)
})

// ---- 엔진 읽기 -------------------------------------------------------------

const version = (more = {}) => ({
  ai_model_version_id: 5, prepare: null, serving: { state: "off", desired_state: "off", error_code: null, changed_at: null },
  readiness: { state: "ready", missing: null, conflicts: null }, review: null, ...more,
})

async function withFetch(routes, fn) {
  setEnv()
  const f = fakeFetch(routes)
  try {
    return { out: await fn(), calls: f.calls }
  } finally {
    f.restore()
  }
}

test("엔진 읽기: GET /model-versions/{판} 의 runtime 을 읽는다. 연결 실패 · 404 · 칸 없음은 null 로 조용히", async () => {
  const ok = await withFetch({ "/model-versions/5": version({ runtime: rt("onnx", "1.31.1") }) }, () => loadEngineRuntime(5))
  assert.deepEqual(ok.out, rt("onnx", "1.31.1"))
  assert.deepEqual(ok.calls.map((c) => c.url), ["http://engine.test/model-versions/5"])
  assert.equal((await withFetch({ "/model-versions/5": "throw" }, () => loadEngineRuntime(5))).out, null)
  assert.equal((await withFetch({}, () => loadEngineRuntime(5))).out, null)
  assert.equal((await withFetch({ "/model-versions/5": version() }, () => loadEngineRuntime(5))).out, null)
})

const pageRoutes = (versionBody) => ({
  "/catalog/models/5": modelDetail(),
  "/catalog/datasets/9": datasetDetail(),
  "/catalog/models?limit=200": { items: [modelRow()] },
  "/model-registrations/5": registration(),
  "/model-versions/5/input-contract": readyContract(),
  "/model-versions/5": versionBody,
})

test("모델 상세 읽기: runtime 이 페이지 자료에 실린다 — 칸이 없거나 엔진이 판을 모르면 null 이고 페이지는 그대로 열린다", async () => {
  const withRt = await withFetch(pageRoutes(version({ runtime: rt("onnx", "1.31.1") })), () => loadCatalogModel(5))
  assert.equal(withRt.out.kind, "ok")
  assert.deepEqual(withRt.out.data.runtime, rt("onnx", "1.31.1"))
  assert.equal(withRt.out.data.inference.state, "ready")

  const oldEngine = await withFetch(pageRoutes(version()), () => loadCatalogModel(5))
  assert.equal(oldEngine.out.kind, "ok")
  assert.equal(oldEngine.out.data.runtime, null)

  const down = await withFetch(pageRoutes("throw"), () => loadCatalogModel(5))
  assert.equal(down.out.kind, "ok")
  assert.equal(down.out.data.runtime, null)
})

test("추론 화면 읽기: 판 상태 읽기 한 번에서 runtime 도 나오고, 판정(readiness)은 그대로다", async () => {
  const a = await withFetch(pageRoutes(version({ runtime: rt("pytorch", "2.15.0+cpu") })), () => realInference("reg-5"))
  assert.deepEqual(a.out.data.runtime, rt("pytorch", "2.15.0+cpu"))
  assert.equal(a.out.data.entry.state, "ready")
  assert.equal(a.calls.filter((c) => c.url === "http://engine.test/model-versions/5").length, 1, "판 상태는 한 번만 읽는다")

  const old = await withFetch(pageRoutes(version()), () => realInference("reg-5"))
  assert.equal(old.out.data.runtime, null)

  const pending = await withFetch(pageRoutes(version({ readiness: { state: "pending", missing: null, conflicts: null }, runtime: rt("onnx", "1.31.1") })), () => realInference("reg-5"))
  assert.equal(pending.out.data.entry.state, "no_contract")
  assert.deepEqual(pending.out.data.runtime, rt("onnx", "1.31.1"))
})
