// 실제 출처에서 어댑터가 고정값으로 채우던 칸(산업 분야 · 공개 범위 · 검증 상태 · 사용 횟수 · 체험 패널 · 바닥글 안내)이 화면에 나오지 않는다.
// 견본 출처는 그대로. 가짜 fetch, 지어낸 값.  node --test scripts/real-fixed-values.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

import { datasetDetail, datasetRow, fakeFetch, load, modelDetail, modelRow, pairLine, readyContract, registration, root, setEnv, storageRow } from "./real-support.mjs"

const require = createRequire(import.meta.url)
const ts = require("typescript")
globalThis.__react = require("react")
const stub = (source) => `data:text/javascript,${encodeURIComponent(source)}`

// 화면 부품(.tsx)을 그대로 그려 본다. real-support 의 풀이는 .ts 만 아니라서 .tsx 와 next 부품 풀이를 더한다.
registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/navigation") return { url: stub("export const useRouter = () => ({ push() {} }); export const usePathname = () => '/'"), shortCircuit: true }
    // 링크 · 이미지는 글과 주소만 남기는 자리표시로 바꾼다(CJS 부품이라 ESM 에서 그대로는 그릴 수 없다).
    if (spec === "next/link") return { url: stub("const h = globalThis.__react.createElement; export default ({ href, children, ...p }) => h('a', { href, className: p.className }, children)"), shortCircuit: true }
    if (spec === "next/image") return { url: stub("const h = globalThis.__react.createElement; export default ({ src, alt }) => h('img', { src: String(src), alt })"), shortCircuit: true }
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

const { realCatalog, realModel } = await load("lib/data-source/real/catalog.ts")
const { realDataset, realPair } = await load("lib/data-source/real/detail.ts")
const { sample } = await load("lib/data-source/sample.ts")
const { REAL_FIELDS, SAMPLE_FIELDS, sourceFields } = await load("lib/data-source/fields.ts")
const { facetsFor } = await load("lib/works/catalog-rules.ts")
const { AppFooter } = await load("components/app-footer.tsx")
const { Home } = await load("components/works/home.tsx")
const { Explore } = await load("components/works/explore.tsx")
const { ModelDetailView } = await load("components/works/model-detail.tsx")
const { DatasetDetailView } = await load("components/works/dataset-detail.tsx")
const { PairDetailView } = await load("components/works/pair-detail.tsx")

async function withFetch(routes, run) {
  setEnv()
  const f = fakeFetch(routes)
  try {
    return await run(f)
  } finally {
    f.restore()
  }
}

const routes = {
  "/catalog/models?limit=200": { items: [modelRow()] },
  "/catalog/datasets?limit=200": { items: [datasetRow()] },
  "/catalog/pairs?limit=200": { items: [pairLine()] },
  "/catalog/models/5": modelDetail(),
  "/catalog/datasets/9": datasetDetail(),
  "/catalog/pairs/3": { ...pairLine(), environment: null, model: modelDetail(), dataset: datasetDetail() },
  "/model-registrations/5": registration(),
  "/model-versions/5/input-contract": readyContract(),
  "/storage-objects?ref_table=model_version&ref_id=5": { items: [storageRow(1)] },
  "/storage-objects?ref_table=dataset_version&ref_id=21": { items: [storageRow(4)] },
}
const realData = await withFetch(routes, async () => ({
  catalog: (await realCatalog()).data,
  model: (await realModel("reg-5")).data,
  dataset: (await realDataset("regd-9")).data,
  pair: (await realPair("regp-3")).data,
}))
const sampleData = async () => {
  const catalog = (await sample.catalog()).data
  const model = catalog.models.find((m) => m.id === catalog.featuredModelId)
  return {
    catalog,
    model: (await sample.model(model.id)).data,
    dataset: (await sample.dataset(model.datasetId)).data,
    pair: (await sample.pair(catalog.pairs[0].id)).data,
  }
}
const sampleScreens = await sampleData()
render(AppFooter, { demoNotice: false }) // 첫 그리기의 준비 시간은 시험 시간에 넣지 않는다
const ALL_FALSE = { industry: false, access: false, status: false, usage: false, demoPanels: false }
const ALL_TRUE = { industry: true, access: true, status: true, usage: true, demoPanels: true }

test("칸 묶음: 실제는 전부 false, 견본은 전부 true, 바닥글처럼 응답이 없는 곳은 빌드 때 박힌 출처를 따른다", () => {
  assert.deepEqual(REAL_FIELDS, ALL_FALSE)
  assert.deepEqual(SAMPLE_FIELDS, ALL_TRUE)
  const before = process.env.AIWORKS_DATA_SOURCE
  try {
    process.env.AIWORKS_DATA_SOURCE = "real"
    assert.deepEqual(sourceFields(), ALL_FALSE)
    process.env.AIWORKS_DATA_SOURCE = "sample"
    assert.deepEqual(sourceFields(), ALL_TRUE)
    delete process.env.AIWORKS_DATA_SOURCE
    assert.deepEqual(sourceFields(), ALL_TRUE)
  } finally {
    if (before === undefined) delete process.env.AIWORKS_DATA_SOURCE
    else process.env.AIWORKS_DATA_SOURCE = before
  }
})

test("실제 어댑터: 목록 · 모델 · 데이터셋 · 짝 응답 모두 고정값 칸을 값 없음으로 밝힌다", () => {
  for (const key of ["catalog", "model", "dataset", "pair"]) assert.deepEqual(realData[key].fields, ALL_FALSE, key)
})

test("견본 어댑터: 같은 네 응답이 모든 칸을 값으로 밝힌다(견본 화면은 그대로)", () => {
  for (const key of ["catalog", "model", "dataset", "pair"]) assert.deepEqual(sampleScreens[key].fields, ALL_TRUE, key)
})

test("산업 분야: 실제는 세 탭 어디에도 거르기 묶음이 없고, 견본은 세 탭 모두 있다", () => {
  for (const mode of ["models", "datasets", "pairs"]) {
    assert.ok(!facetsFor(mode, realData.catalog.fields).some((f) => f.key === "industry"), `real ${mode}`)
    assert.ok(facetsFor(mode, sampleScreens.catalog.fields).some((f) => f.key === "industry"), `sample ${mode}`)
  }
})

test("바닥글: 실제 출처는 「데모용 예시」 안내 없이, 견본은 안내와 함께", () => {
  const real = text(render(AppFooter, { demoNotice: REAL_FIELDS.demoPanels }))
  const demo = text(render(AppFooter, { demoNotice: SAMPLE_FIELDS.demoPanels }))
  assert.ok(real.includes("AI Works"))
  assert.ok(!real.includes("데모용 예시"))
  assert.ok(demo.includes("데모용 예시"))
})

test("홈: 실제는 체험 · 결과 예시 · 학습 결과 예시 패널이 없고, 견본은 셋 다 있다", () => {
  const real = text(render(Home, realData.catalog))
  for (const word of ["예시 AI 바로 실행해 보기", "결과 예시", "학습 결과 예시 보기", "체험하기"]) assert.ok(!real.includes(word), `real: ${word}`)
  assert.ok(real.includes("어떤 문제를 해결하고 싶나요?"))
  const demo = text(render(Home, sampleScreens.catalog))
  for (const word of ["예시 AI 바로 실행해 보기", "결과 예시", "학습 결과 예시 보기"]) assert.ok(demo.includes(word), `sample: ${word}`)
})

const explore = (c, mode) => text(render(Explore, { mode, ...c }))

test("찾아보기 목록(모델): 실제는 「Training 사용」 · 산업 분야가 없고, 견본은 둘 다 있다", () => {
  const real = explore(realData.catalog, "models")
  assert.ok(!real.includes("Training 사용"))
  assert.ok(!real.includes("산업 분야"))
  assert.ok(real.includes(realData.catalog.models[0].name))
  const demo = explore(sampleScreens.catalog, "models")
  assert.ok(demo.includes("Training 사용"))
  assert.ok(demo.includes("산업 분야"))
})

test("찾아보기 목록(짝 · 데이터셋): 실제는 산업 분야 거르기가 없고, 견본은 있다", () => {
  for (const mode of ["pairs", "datasets"]) {
    assert.ok(!explore(realData.catalog, mode).includes("산업 분야"), `real ${mode}`)
    assert.ok(explore(sampleScreens.catalog, mode).includes("산업 분야"), `sample ${mode}`)
  }
})

test("모델 상세: 실제는 「Training 사용」 · 「현장용」 이 없고, 견본은 있다", () => {
  const real = text(render(ModelDetailView, realData.model))
  assert.ok(!real.includes("Training 사용"))
  assert.ok(!real.includes("현장용"))
  assert.ok(real.includes(realData.model.model.name))
  const demo = text(render(ModelDetailView, sampleScreens.model))
  assert.ok(demo.includes("Training 사용"))
  assert.ok(demo.includes("현장용"))
})

test("데이터셋 상세: 실제는 「검증 대기」 상태 표시가 없고, 견본은 검증 상태를 단다", () => {
  assert.equal(realData.dataset.dataset.validation.registryStatus, "검증 대기") // 어댑터의 고정값 — 화면이 그리지 않는 것이 요점
  const real = text(render(DatasetDetailView, realData.dataset))
  assert.ok(!real.includes("검증 대기"))
  const demo = text(render(DatasetDetailView, sampleScreens.dataset))
  assert.ok(demo.includes(sampleScreens.dataset.dataset.validation.registryStatus))
})

test("짝 상세: 실제는 「비공개」 가 없고, 견본은 공개 범위를 단다. 내려받기 · 별점은 실제에서 null", () => {
  assert.equal(realData.pair.pair.access, "Private") // 어댑터의 고정값 — 화면이 그리지 않는 것이 요점
  const real = text(render(PairDetailView, realData.pair))
  assert.ok(!real.includes("비공개"))
  assert.ok(real.includes("검증 전") || real.includes("확인 필요") || real.includes("검증 완료")) // 서버가 준 검증 상태는 그대로
  const labels = { Public: "누구나 사용", Restricted: "사내 한정", Private: "비공개" }
  assert.ok(text(render(PairDetailView, sampleScreens.pair)).includes(labels[sampleScreens.pair.pair.access]))
  assert.deepEqual([realData.pair.pair.downloads, realData.pair.pair.stars], [null, null])
})
