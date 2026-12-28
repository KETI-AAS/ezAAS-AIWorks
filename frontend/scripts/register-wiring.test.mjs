// 등록 화면 RegisterWorkflow 가 판정 함수들과 실제로 이어져 있나(카드 0360). 화면을 hook-runner 로 돌리고 사용자가 보는 결과로 단언한다.
//   node --test scripts/register-wiring.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { afterEach, beforeEach, test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

import { mount, where } from "./hook-runner.mjs"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")
const NAVIGATION = "data:text/javascript,export const useRouter = () => globalThis.__router"

registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/navigation") return { url: NAVIGATION, shortCircuit: true }
    // 아이콘은 그리지 않는다. ESM 판은 파일이 천 개가 넘어 느려서 한 파일짜리 CJS 판을 읽는다.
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
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      })
      return { format: "module", source: outputText, shortCircuit: true }
    }
    // 리포의 .ts 는 처음부터 모듈로 읽는다(package.json 에 type 이 없어 CommonJS 로 먼저 풀어 보는 시간을 없앤다).
    if (url.startsWith("file:") && url.endsWith(".ts") && !url.includes("node_modules")) return next(url, { ...context, format: "module-typescript" })
    return next(url, context)
  },
})
const load = (path) => import(pathToFileURL(join(root, path)).href)

const { sample } = await load("lib/data-source/sample.ts")
const { RegisterWorkflow } = await load("components/registry-engine/register/register-workflow.tsx")
const F = await load("components/registry-engine/register/register-form.tsx")
const { HubDatasetLine, ModelAutoCheck, RegisterNotices } = await load("components/registry-engine/register/auto-check.tsx")
const { DatasetRead } = await load("components/works/register-input/dataset-read.tsx")
const { HubList } = await load("components/works/hub-pick/hub-list.tsx")
const { HubTree } = await load("components/works/hub-pick/hub-tree.tsx")
const { aasFactsOf } = await load("lib/register/draft.ts")
const { aasInputOrder } = await load("lib/register/register-plan.ts")
const { readZip, itemText } = await load("lib/register/bundle/zip-top.ts")
const { storeZip } = await load("lib/register/bundle/store-zip.ts")
const { exactSubmodelKind } = await load("lib/aas/ai-submodel.ts")
const { parseReference } = await load("lib/register/bundle/reference.ts")

/* ── 자료: 견본 Hub 항목에 순서 있는 AAS 입력 둘을 더한다. 데이터셋의 열 순서는 AAS 와 반대다. ── */
const [ITEM] = (await sample.hubItems({ q: "sample-tabular-molding", includeDeleted: false, limit: 50, offset: 0 })).data.items
const OTHER = { ...ITEM, instance_key: ITEM.instance_key + 1000, name: "다른 Instance" }
const environment = structuredClone((await sample.hubEnvironment(ITEM.instance_key)).data.environment)
const dimension = (n, name) => ({ modelType: "SubmodelElementCollection", idShort: `Dimension${n}`, value: [{ modelType: "Property", idShort: "Information", valueType: "xs:string", value: `${name}: 시험 입력` }] })
environment.submodels.find((s) => s.idShort === "AIModelNameplate").submodelElements.find((e) => e.idShort === "Inputs").value.push(dimension(1, "pressure"), dimension(2, "heat"))
const AAS_ORDER = ["pressure", "heat"]
const DATASET_URI = "urn:test:dataset:wiring"
environment.submodels.find((s) => exactSubmodelKind(s) === "dataset").submodelElements.unshift({ modelType: "Property", idShort: "URIOfTheProduct", valueType: "xs:string", value: DATASET_URI })

const csv = (name) => new File(["heat,pressure,target\n1.5,2.5,3.5\n4.5,5.5,6.5\n"], name)
const goodModel = () => new File([new Uint8Array([0x43, 0x42, 0x4d, 0x31, 0, 0, 0, 0])], "m.cbm") // CatBoost 머리(CBM1 + 길이 0)
const unrunnableModel = () => new File(["x"], "m.pt") // 받는 확장자지만 파일 하나로는 돌릴 수 없다

/* ── 대역: 화면 서버의 /api · document · window · router ── */
let registeredItems, requests, unknown, held, datasetFiles, lookedUp, focused, view

/** 데이터셋 파일 답을 붙잡아 두었다가 시험이 정한 때에 보낸다. */
const holdDatasetFile = (key) => new Promise((send) => (held[key] = (fileName) => send(new Response(csv(fileName), { headers: { "content-disposition": `attachment; filename*=UTF-8''${fileName}` } }))))

globalThis.fetch = async (url, init = {}) => {
  const { pathname } = new URL(url, "http://test.local")
  requests.push({ path: pathname, body: init.body })
  const hub = /^\/api\/hub-instances\/(\d+)\/(environment|dataset-file)$/.exec(pathname)
  if (pathname === "/api/hub-instances") return Response.json({ items: [ITEM, OTHER], total: 2, total_not_deleted: 2, limit: 50, offset: 0, sync: {} })
  if (hub?.[2] === "environment") return Response.json({ instance_key: Number(hub[1]), deleted: false, environment })
  if (hub) return datasetFiles === "hold" ? holdDatasetFile(Number(hub[1])) : Response.json({ state: "none" })
  if (pathname === "/api/registered-datasets") return registeredItems ? Response.json({ items: registeredItems }) : new Response("", { status: 503 })
  if (pathname === "/api/bundle-entry") return new Response("# entry\n")
  if (pathname === "/api/dataset-uploads") return Response.json({ sha256: "0".repeat(64), size_bytes: 1, file_name: "a.csv", format: "csv", storage_object_id: 1 })
  if (pathname === "/api/model-registrations") return Response.json({ ai_model_version_id: 7 })
  if (pathname === "/api/model-registrations/7/dataset-card") return Response.json({ status: "ok" })
  unknown.push(pathname)
  return new Response("", { status: 404 })
}
globalThis.window = { scrollTo() {} }
globalThis.document = {
  getElementById(id) {
    lookedUp.push(id)
    return { scrollIntoView() {}, focus: () => focused.push(id) }
  },
}
globalThis.__router = { push() {} }

beforeEach(() => {
  registeredItems = []
  requests = []
  unknown = []
  held = {}
  datasetFiles = "none"
  lookedUp = []
  focused = []
})
afterEach(() => {
  view?.unmount()
  assert.deepEqual(unknown, [], "대역에 없는 주소를 불렀다")
})

/* ── 화면 다루기 ── */
const named = (name) => where((el) => el.type?.name === name)
const reviewPanel = () => view.find(named("ReviewPanel"))
const field = (group, key) => view.find(where((el) => el.props.id === F.fieldId(group, key)))
const fileOf = (group) => field(group, "file").props.file

/** 1단계: 목록에서 가져오기 → 「이 항목으로 계속」. */
async function pick(item) {
  const list = await view.until(() => view.findAll(HubList).find((l) => l.props.view.kind === "ok"), "Hub 목록")
  list.props.onFetch(item)
  const tree = await view.until(() => view.findAll(HubTree).find((t) => t.props.item.instance_key === item.instance_key && t.props.view.kind === "ok"), "AAS 구조")
  tree.props.onContinue({ item, environment: tree.props.view.environment })
  await view.settle()
}

/** 2단계: 글 칸을 다 채우고 파일 둘을 올린 뒤, 두 파일이 다 읽힐 때까지 기다린다. */
async function fill(model) {
  for (const group of ["dataset", "model"]) {
    field(group, "title").props.onChange(`${group} 제목`)
    field(group, "summary").props.onChange("개요")
    field(group, "keywords").props.onChange(["시험"])
  }
  field("dataset", "file").props.onChange(csv("a.csv"))
  await upload(model)
}
async function upload(model) {
  field("model", "file").props.onChange(model)
  await view.until(() => view.find(ModelAutoCheck)?.props.read?.done && view.find(DatasetRead)?.props.view?.state === "read", "파일 읽기")
  await view.settle()
}

/** 「다음: 등록 내용 확인하기」 */
async function next() {
  view.find(named("StatusPanel")).props.onReview()
  await view.settle()
}

test("AASX 에서 늦게 온 데이터셋 파일은 사람이 올린 파일을 덮지 않는다", async () => {
  datasetFiles = "hold"
  view = mount(RegisterWorkflow)
  await pick(ITEM)
  field("dataset", "file").props.onChange(csv("mine.csv"))
  held[ITEM.instance_key]("from-aasx.csv")
  await view.until(() => view.find(HubDatasetLine).props.got?.kind === "file", "AASX 파일 답")
  assert.equal(fileOf("dataset")?.name, "mine.csv", "사람이 올린 데이터셋 파일이 그대로여야 한다")
})

test("Instance 를 바꾼 뒤에 온 앞 Instance 의 답은 버린다", async () => {
  datasetFiles = "hold"
  view = mount(RegisterWorkflow)
  await pick(ITEM)
  view.find(where((el) => el.type === "button" && [el.props.children].flat().includes(" 다른 Instance 고르기"))).props.onClick()
  await view.settle()
  await pick(OTHER)

  held[ITEM.instance_key]("first.csv")
  await view.settle()
  assert.equal(fileOf("dataset"), null, "앞 Instance 의 파일이 지금 Instance 의 칸에 들어가면 안 된다")

  held[OTHER.instance_key]("second.csv")
  await view.until(() => fileOf("dataset"), "지금 Instance 의 파일")
  assert.equal(fileOf("dataset").name, "second.csv")
})

test("등록 요청의 기준 입력은 AAS 입력 순서의 열로 나간다", async () => {
  assert.deepEqual(aasInputOrder(aasFactsOf(environment)), AAS_ORDER, "견본 AAS 에 입력 순서가 있어야 시험이 뜻이 있다")
  view = mount(RegisterWorkflow)
  await pick(ITEM)
  await fill(goodModel())
  await next()
  assert.ok(reviewPanel(), "3단계로 가야 한다")
  await reviewPanel().props.onRegister()
  const sent = requests.find((r) => r.path === "/api/model-registrations")
  assert.ok(sent, `등록 요청이 나가야 한다(${reviewPanel()?.props.regError?.message ?? "오류 글 없음"})`)
  const items = await readZip(sent.body)
  const input = await itemText(sent.body, items.find((i) => i.name === "reference/input.json"), 10_000)
  assert.deepEqual(parseReference(input, "reference/input.json").file.columns, AAS_ORDER, "기준 입력의 열 순서")
})

test("돌릴 수 없는 모델 파일이면 칸이 다 차 있어도 「다음」 이 막힌다", async () => {
  view = mount(RegisterWorkflow)
  await pick(ITEM)
  await fill(unrunnableModel())
  assert.ok(field("model", "file").props.error, "모델 파일 칸에 까닭이 보여야 한다")
  await next()
  assert.equal(reviewPanel(), undefined, "돌릴 수 없는 모델 파일로 3단계에 가면 안 된다")

  await upload(goodModel())
  await next()
  assert.ok(reviewPanel(), "파일만 바꾸면 3단계로 간다(다른 칸은 다 차 있었다)")
})

test("3단계 「고치러 가기」 는 2단계로 돌아가 그 칸에 초점을 둔다", async () => {
  view = mount(RegisterWorkflow)
  await pick(ITEM)
  await fill(goodModel())
  field("model", "task").props.onChange("Classification") // AAS 는 Regression — 알림이 뜬다
  await view.settle()
  await next()
  const notices = view.find(RegisterNotices)
  assert.ok(notices.props.notices.some((n) => n.field === "model.task"), "모델 역할 알림이 있어야 한다")
  lookedUp = []
  focused = []
  notices.props.onFix("model.task")
  await view.settle()
  const id = F.fieldId("model", "task")
  assert.equal(reviewPanel(), undefined, "2단계로 돌아가야 한다")
  assert.deepEqual(lookedUp, [id], "고칠 칸을 찾아가야 한다")
  assert.deepEqual(focused, [id], "고칠 칸에 초점을 둬야 한다")
})

/* ── 검수 회차 3(카드 0377) ── */
const missingFiles = () => view.find(named("StatusPanel")).props.groups.flatMap((g) => g.missing.filter((m) => m.key === "file").map(() => g.group))
async function chooseModel(file) {
  field("model", "file").props.onChange(file)
  await view.settle()
  await view.until(() => view.find(ModelAutoCheck)?.props.read?.done, "모델 읽기")
  await view.settle()
}
const bundle = async (names) => new File([await storeZip(names.map((name) => ({ name, data: new Blob([name.endsWith("/") ? "" : "x"]) })))], "b.zip")

test("24번: 엔진이 거절할 모델 zip 은 고른 순간 모델 파일 칸 오류이고 「다음」 이 막힌다", async () => {
  view = mount(RegisterWorkflow)
  await pick(ITEM)
  for (const [names, why] of [
    [["readme.txt"], /모델 묶음이 아니에요/],
    [["model/m.cbm", "reference/input.json"], /실행 파일\(entry\.py\)이 없어요/],
    [["entry.py"], /model 폴더에 모델 파일이 없어요/],
    [["pack/entry.py", "pack/model/m.cbm"], /「pack」 폴더가 한 겹 더 있어요/],
    [["entry.py", "model/m.cbm", "readme.txt"], /맨 위에 둘 수 없는 「readme\.txt」/],
  ]) {
    await chooseModel(await bundle(names))
    assert.match(field("model", "file").props.error ?? "", why, names.join(" "))
    assert.ok(missingFiles().includes("model"), `${names}: 「다음」 이 막혀야 한다`)
  }
})

test("24번: 정상 묶음은 막지 않는다(둘 수 있는 폴더 · meta.json · 폴더 항목 · 맥 찌꺼기 · 우리가 못 읽는 zip64)", async () => {
  view = mount(RegisterWorkflow)
  await pick(ITEM)
  const end = new Uint8Array(22) // 항목 수 0xffff = zip64 표시
  new DataView(end.buffer).setUint32(0, 0x06054b50, true)
  new DataView(end.buffer).setUint16(10, 0xffff, true)
  const fine = [
    await bundle(["entry.py", "model/m.cbm"]),
    await bundle(["model/", "entry.py", "requirements.txt", "meta.json", "model/m.cbm", "model/.DS_Store", "code/a.py", "reference/input.json", "reference/output.json", "__MACOSX/._entry.py", ".DS_Store"]),
    new File([end], "big.zip"),
  ]
  for (const [i, file] of fine.entries()) {
    await chooseModel(file)
    assert.equal(field("model", "file").props.error, undefined, `${i}번째`)
    assert.ok(!missingFiles().includes("model"), `${i}번째`)
  }
})

const twoRows = () => {
  const row = (id, name) => ({ ai_dataset_id: id, product_aas_identifier: DATASET_URI, name, version_count: 1 })
  return [row(2, "나중 데이터"), row(1, "먼저 데이터")] // 서비스는 번호가 큰 것부터 준다
}
const linkLines = (props) => {
  const box = mount(view.find(named("DatasetReuseNotice")).type, props)
  const line = box.find(where((el) => el.props["data-dataset-link"] !== undefined))
  box.unmount()
  return line?.props.children
}

test("새 2: 화면을 연 뒤 다른 등록이 같은 데이터셋을 만들었으면, 검토로 갈 때 다시 읽어 연결될 데이터셋과 그 제목을 알린다", async () => {
  view = mount(RegisterWorkflow)
  await pick(ITEM)
  await fill(goodModel())
  assert.equal(view.find(named("DatasetReuseNotice")), undefined, "아직 등록된 것이 없다")
  registeredItems = twoRows()
  await next()
  assert.ok(reviewPanel(), "막지 않는다")
  const { reuse } = view.find(named("DatasetReuseNotice")).props
  assert.equal(reuse?.name, "먼저 데이터", "서비스가 쓰는 줄(번호가 작은 것)")
  assert.match(linkLines({ reuse }), /이미 있는 데이터셋 〈먼저 데이터〉 에 연결/)
  assert.equal(reviewPanel().props.summaries.dataset.fields[0].value, "먼저 데이터", "검토에 보이는 제목도 저장될 이름")
})

test("새 2: Instance 를 고를 때도 다시 읽고, 다시 못 읽으면 앞서 읽은 목록을 버리지 않는다", async () => {
  view = mount(RegisterWorkflow)
  await view.settle()
  registeredItems = twoRows()
  await pick(ITEM)
  await view.settle()
  assert.equal(view.find(named("DatasetReuseNotice"))?.props.reuse.name, "먼저 데이터")
  await fill(goodModel())
  registeredItems = null // 503
  await next()
  assert.equal(view.find(named("DatasetReuseNotice"))?.props.reuse?.name, "먼저 데이터")
})
