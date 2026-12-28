// 합본 걷기 발견 고침(0368): 상세 표기 · 제목 바로가기 · 0365 가 화면에 이은 줄. 가짜 응답, 지어낸 값.
// 의존 없음:  node --test scripts/walk-findings.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

import { mount } from "./hook-runner.mjs"
import { datasetDetail, ENGINE, fakeFetch, modelDetail, readyContract, registration, setEnv } from "./real-support.mjs"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")
globalThis.__react = require("react")
const stub = (source) => `data:text/javascript,${encodeURIComponent(source)}`
const NAVIGATION = "data:text/javascript,export const useRouter = () => ({ refresh() {}, replace() {}, push() {} }), usePathname = () => '/', useSearchParams = () => new URLSearchParams(), notFound = () => { throw new Error('notFound') }, redirect = () => null"

registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/navigation") return { url: NAVIGATION, shortCircuit: true }
    // 링크 · 이미지는 CJS 부품이라 ESM 에서 그대로 못 그린다. connection 은 요청 범위 밖에서 던진다.
    if (spec === "next/link") return { url: stub("const h = globalThis.__react.createElement; export default ({ href, children }) => h('a', { href }, children)"), shortCircuit: true }
    if (spec === "next/image") return { url: stub("const h = globalThis.__react.createElement; export default ({ alt }) => h('img', { alt })"), shortCircuit: true }
    if (spec === "next/server") return { url: stub("export const connection = async () => {}"), shortCircuit: true }
    if (spec === "lucide-react") return { url: pathToFileURL(require.resolve(spec)).href, shortCircuit: true }
    let base = null
    if (spec.startsWith("@/")) base = join(root, spec.slice(2))
    else if (spec.startsWith(".") && context.parentURL?.startsWith("file:") && !context.parentURL.includes("node_modules"))
      base = resolve(dirname(fileURLToPath(context.parentURL)), spec)
    if (base)
      for (const c of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")])
        if (existsSync(c) && statSync(c).isFile()) return { url: pathToFileURL(c).href, shortCircuit: true }
    if (/^next\/[\w-]+$/.test(spec)) return next(`${spec}.js`, context)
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
const h = React.createElement
const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")

const { parseDatasetDetail, parseModelDetail } = await load("lib/registry/catalog-parse.ts")
const { toDataset, toModel, toAssetPair } = await load("lib/registry/catalog-adapter.ts")

// ---- 상세 표기 -------------------------------------------------------------

const { DatasetDetail } = await load("components/registry-engine/dataset/dataset-detail.tsx")
const datasetPage = (over) => {
  const d = parseDatasetDetail(datasetDetail(over))
  return text(renderToStaticMarkup(h(DatasetDetail, { dataset: toDataset(d), linkedModels: [], labelClasses: d.label_classes, labeled: d.labeled, versionIds: [] })))
}

test("데이터셋 상세: 올린 파일에서 센 라벨별 건수를 많은 것부터 보이고, 없을 때만 「등록되지 않았습니다」", () => {
  const seen = datasetPage({ dataset_file: { format: "csv", rows: 1300, labels: { column: "y", counts: { 1: 100, 0: 1200 } } } })
  assert.match(seen, /0 1,200건 1 100건/)
  assert.doesNotMatch(seen, /라벨별 건수가 등록되지 않았습니다/)
  for (const over of [{}, { dataset_file: null }, { dataset_file: { format: "csv", rows: 3 } }, { dataset_file: { labels: { column: "y", counts: {} } } }])
    assert.match(datasetPage(over), /라벨별 건수가 등록되지 않았습니다/)
})

test("데이터셋 상세: 주석 파일 · 데이터 카테고리 줄이 화면에 있다", () => {
  const seen = datasetPage({ data_category: "공정 데이터", annotation_file: { name: "col_a.xlsx", format: "xlsx", size_bytes: 9, issue: null, download_version_id: 5 } })
  assert.match(seen, /데이터 카테고리 공정 데이터/)
  assert.match(seen, /주석 파일 col_a\.xlsx · XLSX/)
})

test("조합 상세: 비율 지표를 모두 0~1 소수 셋째 자리로 적는다(정확도와 F1 이 같은 꼴)", async () => {
  const { PairDetailView } = await load("components/works/pair-detail.tsx")
  const model = toModel(parseModelDetail(modelDetail({ metrics: { accuracy: 0.989, f1: 0.788, roc_auc: 0.991 } })))
  const line = { aas_composition_id: 3, ai_model_id: 1, model_name: "m", ai_dataset_id: 9, dataset_name: "d", aas_identifier: null, aas_version_label: null, created_at: null }
  const seen = text(renderToStaticMarkup(h(PairDetailView, { pair: toAssetPair(line, model, toDataset(parseDatasetDetail(datasetDetail())), "ready"), inference: { state: "ready" } })))
  assert.match(seen, /0\.989/)
  assert.match(seen, /F1.{0,200}?0\.788/)
  assert.match(seen, /ROC-AUC.{0,200}?0\.991/)
  assert.doesNotMatch(seen, /\d%/)
})

// ---- 등록 화면의 제목 바로가기 ------------------------------------------------

test("등록 화면: 카드 제목과 제목 칸의 id 가 겹치지 않아 바로가기가 입력 칸으로 간다", async () => {
  const { GroupCard, fieldId } = await load("components/registry-engine/register/register-form.tsx")
  for (const group of ["dataset", "model"]) {
    const id = fieldId(group, "title")
    const html = renderToStaticMarkup(h(GroupCard, { group, done: 0, total: 1 }, h("input", { id })))
    assert.equal(html.split(`id="${id}"`).length - 1, 1, group)
    const label = html.match(/<section aria-labelledby="([^"]+)"/)[1]
    assert.match(html, new RegExp(`<h3 id="${label}"`))
  }
})

// ---- 0365 가 화면에 이은 줄 ---------------------------------------------------

test("마이페이지는 내 학습 이력을 그린다", async () => {
  const { default: Page } = await load("app/my/page.tsx")
  const { MyTrainingHistory } = await load("components/my/my-training-history.tsx")
  assert.equal(mount(Page).findAll(MyTrainingHistory).length, 1)
})

test("추론 화면: 주소의 ?job= 이 화면 → 표 추론까지 가고, 그 작업을 읽기만 해서 다시 보인다", async () => {
  const { default: DeployPage } = await load("app/models/[id]/deploy/page.tsx")
  const { Inference } = await load("components/works/inference.tsx")
  const { TableWorkbench } = await load("components/works/inference-table/workbench.tsx")
  setEnv({ AIWORKS_DATA_SOURCE: "real" })
  const row = modelDetail()
  const page = fakeFetch({
    "/catalog/models/5": row, "/catalog/models?limit=200": { items: [] }, "/catalog/datasets/9": datasetDetail(),
    "/model-registrations/5": registration(5), "/model-registrations?limit=200": { items: [registration(5)] },
    "/model-versions/5/input-contract": readyContract(5), "/model-versions/5": { ai_model_version_id: 5, readiness: { state: "ready" } },
  })
  let tree
  try {
    tree = await DeployPage({ params: Promise.resolve({ id: "reg-5" }), searchParams: Promise.resolve({ job: "7" }) })
  } finally {
    page.restore()
  }
  assert.equal(tree.type, Inference)
  assert.equal(tree.props.jobId, 7)
  const bench = mount(Inference, tree.props).find(TableWorkbench)
  assert.ok(bench, "표 추론 화면이 그려진다")
  assert.equal(bench.props.jobId, 7)

  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    calls.push(`${init.method ?? "GET"} ${String(url)}`)
    return Response.json({ error: { code: "not_found", message: "x" } }, { status: 404 })
  }
  const view = mount(TableWorkbench, bench.props)
  try {
    await view.until(() => calls.length > 0, "작업 읽기")
    await view.settle()
  } finally {
    view.unmount()
    globalThis.fetch = original
  }
  assert.ok(calls.some((c) => /inference-jobs\/7(\?|$)/.test(c)), calls.join(" "))
  assert.deepEqual(calls.filter((c) => !c.startsWith("GET")), [])
})
