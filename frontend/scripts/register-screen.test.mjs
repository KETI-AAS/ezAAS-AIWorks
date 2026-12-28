// 동료 등록 화면(1~4단계)에 이식한 것이 그 자리에서 보이는 꼴: 기본 접힘 · 알림 줄 · 숨는 때(카드 0360).  node --test scripts/register-screen.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")

registerHooks({
  resolve(spec, context, next) {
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
    return next(url, context)
  },
})
const load = (path) => import(pathToFileURL(join(root, path)).href)
const React = require("react")
const { renderToStaticMarkup } = require("react-dom/server")

const { aasFactsOf } = await load("lib/register/draft.ts")
const { sample } = await load("lib/data-source/sample.ts")
const { HubDatasetLine, ModelAutoCheck, RegisterNotices } = await load("components/registry-engine/register/auto-check.tsx")
const { usePrepExtras } = await load("components/registry-engine/register/prep-extras.tsx")
const { CheckLines } = await load("components/registry-engine/register/validation-groups.tsx")
const { TextField } = await load("components/registry-engine/register/register-form.tsx")

const h = React.createElement
const html = (el) => renderToStaticMarkup(el)
const none = () => {}
const opened = (s) => (s.match(/<details[^>]* open=""/g) ?? []).length
const [item] = (await sample.hubItems({ q: "sample-tabular-molding", includeDeleted: false, limit: 50, offset: 0 })).data.items
const facts = aasFactsOf((await sample.hubEnvironment(item.instance_key)).data.environment)

test("AASX 데이터셋 줄: 상태마다 글이 있고, 자리가 비었거나 사람이 올린 파일이 있으면 보이지 않는다", () => {
  const line = (got, current = null) => html(h(HubDatasetLine, { got, current, onChoose: none }))
  const csv = new File(["a"], "d.csv")
  const xlsx = new File(["a"], "d.xlsx")
  assert.match(line({ kind: "file", file: csv }, csv), /가져왔어요\. 다른 파일로/)
  assert.match(line({ kind: "file", file: xlsx }, xlsx), /CSV 만 읽을 수 있어요/)
  assert.match(line({ kind: "choose", names: ["a.csv", "b.csv"] }), /a\.csv<\/button>.*b\.csv<\/button>/)
  assert.match(line({ kind: "no_table" }), /데이터셋이 아니에요/)
  assert.match(line({ kind: "not_utf8" }), /UTF-8 로 저장되지 않아/)
  assert.match(line({ kind: "not_extracted" }), /AASX 안에서 찾지 못했어요/)
  assert.match(line({ kind: "failed" }), /가져오지 못했어요/)
  assert.equal(line({ kind: "none" }), "")
  for (const got of [{ kind: "file", file: csv }, { kind: "choose", names: ["a.csv"] }, { kind: "no_table" }, { kind: "failed" }]) assert.equal(line(got, new File(["b"], "mine.csv")), "")
})

const readOf = (file, over) => ({ of: file, steps: [], items: null, refInput: null, failNote: null, done: true, facts: null, ...over })
const autoCheck = (read) => html(h(ModelAutoCheck, { scope: 1, read, facts, head: null, headPending: false, target: "", chosenProblem: "" }))

test("모델 파일 자동 확인: AAS 와 다른 값이 있으면 알림 줄이 보이고 대조 표가 펼쳐져 있다. 없으면 접혀 있다", () => {
  const s = autoCheck(readOf(new File(["x"], "m.pt"), { facts: { kind: "tool-only", ext: ".pt", tool: "PyTorch" } }))
  assert.match(s, /data-match-table="warn"/)
  assert.match(s, /AAS 는 CatBoost/)
  assert.match(s, /<details data-match-details="true" open=""/)
  const same = autoCheck(readOf(new File(["x"], "m.cbm"), { facts: { kind: "tool-only", ext: ".cbm", tool: "CatBoost" } }))
  assert.match(same, /data-match-details/)
  assert.doesNotMatch(same, /data-match-result="diff"/)
  assert.equal(opened(same), 0)
})

test("모델 파일 자동 확인: zip 이면 「올린 묶음 안 보기」 가 파일 수와 함께 접혀 있다", () => {
  const items = ["entry.py", "requirements.txt", "model/m.pkl"].map((name) => ({ name, size: 1 }))
  const has = { entry: true, model: true, requirements: true, referenceInput: false, referenceOutput: false }
  const s = autoCheck(readOf(new File(["x"], "p.zip"), { items, facts: { kind: "zip", has, requirementsUsable: true, missing: [], tool: null, modelFile: null } }))
  assert.match(s, /data-testid="package-contents"/)
  assert.match(s, /올린 묶음 안 보기 — 파일 3개/)
  assert.equal(opened(s), 0)
})

test("등록 전 확인할 것: 줄마다 「고치러 가기」 가 있고 언어 알림에는 없다. 알림이 없으면 칸도 없다", () => {
  const s = html(h(RegisterNotices, { notices: [{ id: "task", field: "model.task", text: "역할이 달라요" }, { id: "language", field: "model.file", text: "파이썬이 아니에요" }], onFix: none }))
  assert.match(s, /역할이 달라요/)
  assert.match(s, /파이썬이 아니에요/)
  assert.equal(s.match(/고치러 가기/g).length, 1)
  assert.equal(html(h(RegisterNotices, { notices: [], onFix: none })), "")
})

test("검사 줄: 붙일 것은 그 이름의 줄 바로 아래에만 온다. 없으면 줄만 있다", () => {
  const lines = ["job", "plate"].map((key) => ({ key, label: key, tone: "ok", word: "w", text: null }))
  const s = html(h(CheckLines, { groupKey: "model", lines, below: { job: h("b", null, "붙임") } }))
  assert.ok(s.indexOf("line-model-job") < s.indexOf("붙임") && s.indexOf("붙임") < s.indexOf("line-model-plate"))
  assert.equal(html(h(CheckLines, { groupKey: "model", lines })).match(/<li/g).length, 2)
})

test("이미 등록된 데이터셋이면 제목 칸이 잠긴다", () => {
  const field = (locked) => html(h(TextField, { id: "t", label: "제목", value: "이름", placeholder: "", locked, onBlur: none, onChange: none }))
  assert.match(field(true), /<input[^>]*(readonly|disabled)=""/i)
  assert.doesNotMatch(field(false), /<input[^>]*(readonly|disabled)=""/i)
})

test("4단계: 준비가 실패하면 까닭과 할 일이 보이고 단계 · 로그가 펼쳐져 있다. 다른 값 표는 접혀 있다", () => {
  const job = { job_id: 5, status: "failed", error: { code: "prep.build_failed", message: "", detail: { reasons: ["no_wheel"] } } }
  const version = { ai_model_version_id: 9, prepare: { job_id: 5, status: "failed", error: job.error }, review: null, readiness: { state: "risk", reasons: [], conflicts: { framework: { aas: "CatBoost", actual: "onnx" } } } }
  const result = { ai_model_id: 9, ai_model_version_id: 9, aas_composition_id: 1, aas_instance_id: 0, prepare: { job_id: 5, status: "failed" }, prepare_error: null, skipped: [], dataset: { ai_dataset_id: 1, aid_version_id: 1, name: "d", version: "1", reused: false, notes: [] } }
  const Probe = () => {
    const below = usePrepExtras({ result, modelTitle: "m", jobId: 5, job, version, finished: true, onReprepare: none, reprepare: { busy: false, error: null } })
    return h("div", null, below.job, below.plate)
  }
  const s = html(h(Probe))
  assert.match(s, /맞는 설치 파일\(wheel\)이 없는 것이 있어요/)
  assert.match(s, /data-testid="prep-stages" open=""/)
  assert.match(s, /data-testid="prep-logs" open=""/)
  assert.match(s, /AAS 값 비교/)
  assert.equal(opened(s), 2)
})
