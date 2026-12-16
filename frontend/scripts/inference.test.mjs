// 추론 화면의 갈래 · 표 모델 입력 · 실행 · 결과. 의존 없음:  node --test scripts/inference.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, relative, resolve, sep } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")
const stub = (source) => `data:text/javascript,${encodeURIComponent(source)}`

registerHooks({
  resolve(spec, context, next) {
    // 라우터는 그리는 동안 부르기만 하면 된다.
    if (spec === "next/navigation") return { url: stub("export const useRouter = () => ({ push() {} })"), shortCircuit: true }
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
const sampleData = async (id) => {
  const { sample } = await load("lib/data-source/sample.ts")
  return (await sample.inference(id)).data
}

// ---- 갈래

test("갈래는 입력 계약의 종류가 먼저, 없으면 데이터 종류 — 모르는 종류는 사진으로 가지 않는다", async () => {
  const { laneOf } = await load("lib/works/inference-lane.ts")
  const byType = Object.fromEntries(["시계열", "이미지", "정형 데이터", "텍스트", "오디오", "비디오", "멀티모달", ""].map((t) => [t, laneOf(t, null)]))
  assert.deepEqual(byType, { 시계열: "timeseries", 이미지: "image", "정형 데이터": "table", 텍스트: "unsupported", 오디오: "unsupported", 비디오: "unsupported", 멀티모달: "unsupported", "": "unsupported" })
  assert.equal(laneOf("이미지", "tabular"), "table")
  assert.equal(laneOf("시계열", "tabular"), "table")
  assert.equal(laneOf("정형 데이터", "image"), "image")
  assert.equal(laneOf("이미지", "audio"), "unsupported")
  assert.equal(laneOf("이미지", "constructor"), "unsupported")

  const { inputSpecOf } = await load("lib/works/io-schema.ts")
  const { model, dataset } = await sampleData("yolov8-car-inspection")
  assert.equal(inputSpecOf(model, dataset, "image", null).kind, "image")
  assert.equal(inputSpecOf(model, dataset, "table", null), null)
  assert.equal(inputSpecOf(model, dataset, "unsupported", null), null)
})

test("준비 안 된 모델 · 모르는 입력 종류 · 견본 값이 없는 출처에는 실행 단추가 없다", async () => {
  const { Inference } = await load("components/works/inference.tsx")
  const ready = await sampleData("yolov8-car-inspection")
  assert.match(text(render(Inference, ready)), /AI 실행하기/)

  const blocked = text(render(Inference, await sampleData("surface-defect-classifier")))
  assert.match(blocked, /이 AI는 아직 추론할 수 없어요 AAS에 추론 입력 정보가 없어요 \(빠진 항목 2개\)\. 다른 AI 찾아보기/)
  assert.doesNotMatch(blocked, /AI 실행하기|예시 이미지로 해보기/)

  const audio = text(render(Inference, { ...ready, model: { ...ready.model, dataType: "오디오" } }))
  assert.match(audio, /이 입력 종류의 추론 화면은 아직 없어요 데이터 종류: 오디오/)
  assert.doesNotMatch(audio, /AI 실행하기|이미지를 여기로 끌어 놓으세요/)

  const noDemo = text(render(Inference, { ...ready, demo: null, detailHref: null }))
  assert.match(noDemo, /이 AI의 추론 화면은 아직 없어요/)
  assert.doesNotMatch(noDemo, /AI 실행하기|AI 소개로 돌아가기/)
})

test("견본 값은 부품이 아니라 입구가 준다 — 브라우저로 가는 소스에 견본 글이 없고, 받은 값은 그대로 그려진다", async () => {
  const browserFiles = [
    "components/works/inference.tsx",
    "components/works/inference-image.tsx",
    "components/works/inference-series.tsx",
    "components/works/inference-series-direct.tsx",
    "components/works/inference-shared.tsx",
    "lib/works/io-schema.ts",
    "lib/works/inference-lane.ts",
  ]
  const words = ["MOTOR_A", "TEMP_01", "VIB_VEL", "2026-1124", "AX-3012", "도장 후 외관 검사", "검사자 서명", "진동 이상 예시", "과열 예시", "Bearing Wear", "Misalignment", "베어링 마모", "축 정렬 불량", "09:00:00,62.1"]
  const found = browserFiles.flatMap((f) => {
    const src = readFileSync(join(root, f), "utf8")
    return words.filter((w) => src.includes(w)).map((w) => `${f}: ${w}`)
  })
  assert.deepEqual(found, [])

  const { Inference } = await load("components/works/inference.tsx")
  const seen = text(render(Inference, await sampleData("predictive-maintenance")))
  assert.match(seen, /정상 예시 진동 이상 예시 과열 예시/)
  assert.match(seen, /허용 범위 -20–150 °C/)
  assert.match(seen, /허용 범위 0–50 mm\/s/)
  assert.match(seen, /허용 범위 0–100 A/)
})
