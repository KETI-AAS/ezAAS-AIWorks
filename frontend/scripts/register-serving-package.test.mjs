// 2단계 맨 아래 「서빙 묶음」: 파일 나무 · 줄마다 어디서 왔나 · 상태, 위 칸을 바꾸면 바뀜, 필수 판정에는 안 들어감. 합성 입력만 쓴다.  node --test scripts/register-serving-package.test.mjs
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
const { aasFactsOf, checkDraft, newDraft, readFiles } = await load("lib/register/draft.ts")
const { AssetInputView } = await load("components/works/register-form.tsx")
const { sample } = await load("lib/data-source/sample.ts")
const { statusOf } = await load("lib/register/status-items.ts")
const S = await load("lib/register/step-sections.ts")
const P = await load("lib/register/serving-package.ts")
const R = await load("lib/register/model-review.ts")
const { storeZip } = await load("lib/register/bundle/store-zip.ts")
const { PYTORCH_NEEDS_BUNDLE, PYTORCH_NEEDS_REQUIREMENTS, PYTORCH_BUNDLE_NOTE } = await load("lib/register/bundle/tools.ts")
const { ServingPackage } = await load("components/works/register-input/serving-package.tsx")

const query = (q) => ({ q, includeDeleted: false, limit: 50, offset: 0 })
const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
const count = (html, re) => (html.match(re) ?? []).length
const [item] = (await sample.hubItems(query("sample-tabular-molding"))).data.items
const environment = (await sample.hubEnvironment(item.instance_key)).data.environment
const facts = aasFactsOf(environment)
const scope = item.instance_key
const csv = (rows, name = "train.csv") => new File([rows.join("\n") + "\n"], name)
const dataset = () => csv(["a,b,target", "1,2,3", "4,5,6"])

async function viewOf(change = {}, read = null) {
  const draft = { ...newDraft(facts), ...change }
  const reads = await readFiles({ dataset: draft.datasetFile, input: draft.inputFile, answer: draft.answerFile }, facts)
  const check = checkDraft(draft, environment, facts, reads)
  return { draft, check, reads, view: P.packageView(draft, check, read) }
}
const rowOf = (view, path) => view.rows.find((r) => r.path === path)
const brief = (view) => view.rows.filter((r) => !r.dir).map((r) => `${r.path}:${r.status}`)

test("모델 파일을 올리기 전에는 아무것도 만들어지지 않았다 — 줄마다 어느 단계를 채우면 생기는지 말한다", async () => {
  const { view } = await viewOf()
  assert.equal(view.kind, "none")
  assert.deepEqual(brief(view), ["entry.py:waiting", "requirements.txt:waiting", "meta.json:waiting", "model/(모델 파일):waiting", "reference/input.json:waiting", "reference/output.json:none"])
  assert.equal(rowOf(view, "entry.py").note, "② 모델 파일을 올리면 생겨요")
  assert.equal(rowOf(view, "reference/input.json").note, "① 데이터셋을 올리면 생겨요")
  assert.equal(P.packageHeadline(view), "모델 파일을 올리면 AI 엔진이 받을 묶음이 여기에 만들어져요.")
})

test("모델 파일 하나 + 데이터셋: 실행 코드 · 패키지 목록 · 설명은 자동 생성, 모델 파일은 ② 에서, 기준 입력은 ① 데이터셋 앞 줄에서 와 모두 준비됨", async () => {
  const { view } = await viewOf({ path: "files", modelFile: new File(["x"], "m.cbm"), datasetFile: dataset() })
  assert.equal(view.kind, "built")
  assert.deepEqual(brief(view), ["entry.py:ready", "requirements.txt:ready", "meta.json:ready", "model/model.cbm:ready", "reference/input.json:ready", "reference/output.json:none"])
  assert.equal(rowOf(view, "entry.py").origin, "자동 생성(우리 실행 코드)")
  assert.equal(rowOf(view, "model/model.cbm").origin, "② 모델 파일(m.cbm)")
  assert.equal(rowOf(view, "reference/input.json").origin, "① 데이터셋 앞 1줄 · 입력 열 2개")
  assert.equal(P.packageHeadline(view), "등록할 때 만드는 묶음 — 파일 5개 중 준비됨 5")
})

test("위 칸을 바꾸면 바로 바뀐다: 데이터셋을 빼면 기준 입력이 기다림, 직접 올리면 직접 올림, 기준 답을 올리면 기준 답 줄이 생김", async () => {
  const model = new File(["x"], "m.cbm")
  const noData = (await viewOf({ path: "files", modelFile: model })).view
  assert.equal(rowOf(noData, "reference/input.json").status, "waiting")
  assert.equal(rowOf(noData, "reference/input.json").note, "① 데이터셋을 올리면 생겨요")
  assert.equal(rowOf(noData, "entry.py").status, "waiting", "기준 입력이 없으면 묶음을 지을 수 없어 실행 코드도 아직")
  const own = (await viewOf({ path: "files", modelFile: model, datasetFile: dataset(), inputFile: new File(["a,b\n1,2\n"], "mine.csv") })).view
  assert.equal(rowOf(own, "reference/input.json").origin, "직접 올림(mine.csv)")
  assert.equal(rowOf(own, "reference/input.json").status, "ready")
  const answered = (await viewOf({ path: "files", modelFile: model, datasetFile: dataset(), answerFile: new File(["target\n3\n"], "answer.csv") })).view
  assert.deepEqual([rowOf(answered, "reference/output.json").status, rowOf(answered, "reference/output.json").origin], ["ready", "직접 올림(answer.csv)"])
  assert.equal(answered.files, 6)
})

test("문제가 있으면 무엇이 틀렸는지 그 줄에 적는다: 실행 환경이 없는 모델 · 읽지 못한 데이터셋 · 모양이 다른 기준 답", async () => {
  const torch = (await viewOf({ path: "files", modelFile: new File(["x"], "w.pt"), datasetFile: dataset() })).view
  assert.equal(rowOf(torch, "model/w.pt").status, "problem")
  assert.equal(rowOf(torch, "model/w.pt").note, PYTORCH_NEEDS_BUNDLE)
  const pth = (await viewOf({ path: "files", modelFile: new File(["x"], "w.pth"), datasetFile: dataset() })).view
  assert.equal(rowOf(pth, "model/w.pth").note, PYTORCH_NEEDS_BUNDLE, ".pth 도 확장자 안내가 아니라 PyTorch 라고 말한다")
  assert.equal(rowOf(torch, "entry.py").status, "problem", "모델 파일이 막히면 자동 생성도 문제로 같이 보인다")
  const notCsv = (await viewOf({ path: "files", modelFile: new File(["x"], "m.cbm"), datasetFile: new File(["x"], "train.parquet") })).view
  assert.equal(rowOf(notCsv, "reference/input.json").status, "problem")
  assert.match(rowOf(notCsv, "reference/input.json").note, /CSV/)
  assert.match(P.packageHeadline(notCsv), /문제 1/)
})

test("zip 을 올린 길 · PyTorch: requirements 가 있으면 알림을 달고, 없거나 주석만이면 문제로 requirements 를 함께 올리라고 한다", async () => {
  const rows = async (entries) => {
    const { file, read } = await zipRead(entries)
    return (await viewOf({ path: "zip", modelFile: file }, read)).view
  }
  const ok = await rows([["entry.py", "x"], ["requirements.txt", "torch==2.5.1\n"], ["model/w.pt", "m"]])
  assert.deepEqual([rowOf(ok, "requirements.txt").status, rowOf(ok, "requirements.txt").note], ["ready", PYTORCH_BUNDLE_NOTE])
  for (const body of [null, "", "# 주석만\n\n  # 둘째\n"]) {
    const view = await rows([["entry.py", "x"], ...(body === null ? [] : [["requirements.txt", body]]), ["model/w.pth", "m"]])
    assert.deepEqual([rowOf(view, "requirements.txt").status, rowOf(view, "requirements.txt").note], ["problem", PYTORCH_NEEDS_REQUIREMENTS], JSON.stringify(body))
  }
  // 표 도구 묶음은 requirements 가 없어도 돼요 그대로, 주석만이어도 문제 아님
  const cbm = await rows([["entry.py", "x"], ["model/m.cbm", "m"]])
  assert.deepEqual([rowOf(cbm, "requirements.txt").status, rowOf(cbm, "requirements.txt").note], ["none", "없어도 돼요 — 없으면 도구의 기본 환경을 써요"])
  const cbmComment = await rows([["entry.py", "x"], ["requirements.txt", "# base image\n"], ["model/m.cbm", "m"]])
  assert.equal(rowOf(cbmComment, "requirements.txt").status, "ready")
})

async function zipRead(entries, name = "pack.zip") {
  const file = new File([await storeZip(entries.map(([n, c]) => ({ name: n, data: new Blob([c]) })))], name)
  const review = await R.reviewModelFile(file, () => {})
  return { file, read: { of: file, done: true, facts: review.facts, items: review.items, failNote: review.steps.find((s) => s.state === "fail")?.note ?? null } }
}

test("zip 을 올린 길: 묶음 안에 든 것을 그대로 — 실행 코드가 없으면 문제, 없어도 되는 것은 없어도 돼요, 읽는 중이면 기다림", async () => {
  const { file, read } = await zipRead([["entry.py", "x"], ["requirements.txt", "numpy"], ["model/m.cbm", "m"], ["reference/input.json", "[]"]])
  const ok = (await viewOf({ path: "zip", modelFile: file }, read)).view
  assert.equal(ok.kind, "zip")
  assert.deepEqual(brief(ok), ["entry.py:ready", "requirements.txt:ready", "meta.json:none", "model/m.cbm:ready", "reference/input.json:ready", "reference/output.*:none"])
  assert.equal(rowOf(ok, "entry.py").origin, "올린 묶음 안")
  const bad = await zipRead([["model/m.cbm", "m"]])
  const noEntry = (await viewOf({ path: "zip", modelFile: bad.file }, bad.read)).view
  assert.equal(rowOf(noEntry, "entry.py").status, "problem")
  assert.match(rowOf(noEntry, "entry.py").note, /실행 코드\(entry\.py\)가 없어요/)
  const noModel = await zipRead([["entry.py", "x"]])
  assert.equal(rowOf((await viewOf({ path: "zip", modelFile: noModel.file }, noModel.read)).view, "model/…").status, "problem")
  const reading = (await viewOf({ path: "zip", modelFile: file }, { ...read, done: false })).view
  assert.ok(reading.rows.filter((r) => !r.dir).every((r) => r.status === "waiting"))
  const broken = new File(["zip 이 아님"], "x.zip")
  const unreadable = await R.reviewModelFile(broken, () => {})
  const none = (await viewOf({ path: "zip", modelFile: broken }, { of: broken, done: true, facts: unreadable.facts, items: null, failNote: unreadable.steps.find((s) => s.state === "fail")?.note })).view
  assert.deepEqual(brief(none), ["묶음(zip):problem"])
  assert.match(rowOf(none, "묶음(zip)").note, /zip 으로 읽히지 않아요/)
})

test("화면: 맨 아래 한 칸(단계가 아님) — 파일 줄 · 어디서 왔나 · 상태가 그려지고, 필수 판정(단계 · 남은 입력 항목)에는 들어가지 않는다", async () => {
  const draft = { ...newDraft(facts), path: "files", modelFile: new File(["x"], "m.cbm"), datasetFile: dataset() }
  const reads = await readFiles({ dataset: draft.datasetFile, input: null, answer: null }, facts)
  const check = checkDraft(draft, environment, facts, reads)
  const html = renderToStaticMarkup(React.createElement(AssetInputView, { scope, draft, facts, check, reads, showError: () => false, onTouch: () => {}, onChange: () => {}, onNext: () => {} }))
  assert.ok(html.indexOf("data-serving-package") > html.lastIndexOf("data-step-section="), "다섯 단계 뒤에 온다")
  assert.equal([...html.matchAll(/data-step-section="/g)].length, 5)
  assert.match(html, /data-package-row="entry\.py" data-package-status="ready"/, "제목 · 개요가 비어 있어도(필수가 안 끝나도) 묶음 줄은 위 칸으로만 정해진다")
  assert.match(text(html), /서빙 묶음 \(Serving package\)/)
  assert.deepEqual(S.SECTIONS.map((s) => s.key), ["dataset", "model", "inference", "info", "visibility"], "서빙 묶음은 단계가 아니다")
  const status = statusOf(draft, check)
  assert.ok(!status.groups.some((g) => g.items.some((i) => /서빙|묶음/.test(i.label))))
  assert.ok(!S.remainingRows(status).some((r) => /서빙|묶음/.test(r.label)))
  // 단독으로 그리면 줄마다 상태 낱말이 보인다
  const alone = text(renderToStaticMarkup(React.createElement(ServingPackage, { scope, draft, check, read: null })))
  for (const w of ["entry.py", "requirements.txt", "meta.json", "model/model.cbm", "reference/input.json", "reference/output.json", "자동 생성(우리 실행 코드)", "준비됨", "없어도 돼요", "① 데이터셋 앞 1줄 · 입력 열 2개"]) assert.ok(alone.includes(w), w)
})

test("잘못 올린 모델 파일(꼴이 다름 · 읽지 못함)은 칸의 오류와 같은 말이 묶음 줄에도 문제로 적힌다 — 칸은 ✓ 인데 묶음은 준비됨인 어긋남이 없다", async () => {
  const model = new File(["그냥 글"], "m.cbm")
  const review = await R.reviewModelFile(model, () => {})
  const failNote = review.steps.find((s) => s.state === "fail").note
  assert.equal(failNote, R.NOT_CBM)
  const read = { of: model, done: true, facts: review.facts, items: null, failNote }
  const { view } = await viewOf({ path: "files", modelFile: model, datasetFile: dataset() }, read)
  assert.deepEqual(brief(view), ["entry.py:problem", "requirements.txt:problem", "meta.json:problem", "model/model.cbm:problem", "reference/input.json:ready", "reference/output.json:none"])
  assert.equal(rowOf(view, "model/model.cbm").note, R.NOT_CBM)
  assert.equal(rowOf(view, "entry.py").note, R.NOT_CBM)
  // 읽기가 끝나기 전이거나 다른 파일의 결과면 기다림이 아니라 지금 값 그대로
  const other = (await viewOf({ path: "files", modelFile: model, datasetFile: dataset() }, { ...read, of: new File(["x"], "z.cbm") })).view
  assert.equal(rowOf(other, "model/model.cbm").status, "ready")
})

test("꼴(12-23 사람 「트리 + 키 · 값」): 왼쪽 파일 나무에 점 하나 + 낱말, 오른쪽은 파일마다 상세가 있고 고른 하나만 보인다 — 처음엔 문제 줄을 고른다", async () => {
  const render = (draft, check, read = null) => renderToStaticMarkup(React.createElement(ServingPackage, { scope, draft, check, read }))
  const torch = await viewOf({ path: "files", modelFile: new File(["x"], "w.pt"), datasetFile: dataset() })
  const html = render(torch.draft, torch.check)
  assert.match(html, /role="tree"/)
  assert.doesNotMatch(html, /basis-56/, "줄마다 세 칸이 줄바꿈되는 목록은 없다")
  const details = [...html.matchAll(/<div id="[^"]*" role="group"( hidden="")? aria-label="[^"]*" data-package-detail="([^"]+)"/g)]
  assert.deepEqual(details.map((m) => m[2]), torch.view.rows.filter((r) => !r.dir).map((r) => r.path), "파일마다 상세 하나")
  assert.deepEqual(details.filter((m) => !m[1]).map((m) => m[2]), ["entry.py"], "보이는 상세는 하나 — 첫 문제 줄")
  assert.equal(count(html, /data-dot="problem"/g), 4, "문제 줄마다 빨간 점")
  assert.match(text(html), /고칠 것 · /, "문제면 할 일을 붙인다")
  assert.match(text(html), /경로 \(Path\) entry\.py 출처 \(Source\) 자동 생성\(우리 실행 코드\) 상태 \(Status\) 문제/)
  assert.match(text(html), /등록할 때 만들어요/, "파일 하나 길은 아직 없는 파일의 글을 지어내지 않는다")
  assert.doesNotMatch(html, /data-code-pane/)
  // 다 준비되면 첫 파일을 고른다
  const ok = await viewOf({ path: "files", modelFile: new File(["x"], "m.cbm"), datasetFile: dataset() })
  const okHtml = render(ok.draft, ok.check)
  assert.deepEqual([...okHtml.matchAll(/<div id="[^"]*" role="group" aria-label="[^"]*" data-package-detail="([^"]+)"/g)].map((m) => m[1]), ["entry.py"])
  assert.match(text(okHtml), /model\.cbm 준비됨/, "나무에서 model/ 아래는 파일 이름만, 상태 낱말은 sr-only 로 함께")
})

test("꼴: zip 길도 같은 틀 — 판정 줄 + 줄이 다루지 않는 파일은 판정 없이 덧붙이고, 패키지 구성 칸을 따로 두지 않으며, 글 미리보기는 고른 파일에만", async () => {
  const { file, read } = await zipRead([["entry.py", "print(1)\n"], ["meta.json", "{}"], ["model/m.cbm", "m"], ["reference/input.json", "[]"], ["reference/notes.txt", "n"], ["utils/helper.py", "x"], ["__MACOSX/._entry.py", "x"]])
  const { draft, check } = await viewOf({ path: "zip", modelFile: file }, read)
  const html = renderToStaticMarkup(React.createElement(ServingPackage, { scope, draft, check, read }))
  assert.doesNotMatch(html, /data-package-panel/, "트리가 둘로 보이지 않는다")
  assert.deepEqual([...html.matchAll(/data-package-extra="([^"]+)"/g)].map((m) => m[1]).sort(), ["reference/notes.txt"], "reference/ 의 그 밖의 파일은 그 폴더에, 맨 위 그 밖의 파일 폴더는 처음에 접혀 있다")
  assert.match(html, /data-package-dir="그 밖의 파일 \(Other files\)"/)
  assert.doesNotMatch(html, /__MACOSX/)
  assert.match(text(html), /묶음에 함께 든 파일이에요/)
  assert.equal(count(html, /data-code-pane/g), 1, "미리보기는 고른 파일 하나에만")
  assert.match(html, /data-package-row="entry\.py" data-package-status="ready"/)
})

test("꼴: 상세 id 는 파일 차례로 짓고(빈칸 · 괄호가 든 이름이 있다) 나무 줄의 aria-controls 가 그 id 를 가리킨다", async () => {
  const { draft, check } = await viewOf()
  const html = renderToStaticMarkup(React.createElement(ServingPackage, { scope, draft, check, read: null }))
  const ids = [...html.matchAll(/<div id="([^"]+)" role="group"/g)].map((m) => m[1])
  assert.ok(ids.length > 0 && ids.every((id) => /^[\w-]+$/.test(id)), ids.join(","))
  for (const c of [...html.matchAll(/aria-controls="([^"]+)"/g)].map((m) => m[1])) assert.ok(ids.includes(c), c)
})

test("열고 닫기(12-23 사람): 서빙 묶음은 문제가 없으면 접혀 있고 머리 한 줄(파일 n개 중 준비됨)은 접힌 채로 보인다 — 문제가 있으면 처음부터 열려 있다", async () => {
  const fine = await viewOf()
  const closed = renderToStaticMarkup(React.createElement(ServingPackage, { scope, draft: fine.draft, check: fine.check, read: null }))
  assert.match(closed, /<details[^>]*data-serving-package/)
  assert.doesNotMatch(closed.match(/<details[^>]*>/)[0], /\sopen=""/)
  assert.match(closed, /<summary[^>]*data-package-summary[\s\S]*data-package-headline[\s\S]*<\/summary>/, "머리 줄은 summary 안")

  const model = new File(["그냥 글"], "m.cbm")
  const review = await R.reviewModelFile(model, () => {})
  const read = { of: model, done: true, facts: review.facts, items: null, failNote: review.steps.find((s) => s.state === "fail").note }
  const bad = await viewOf({ path: "files", modelFile: model, datasetFile: dataset() }, read)
  const opened = renderToStaticMarkup(React.createElement(ServingPackage, { scope, draft: bad.draft, check: bad.check, read }))
  assert.match(opened.match(/<details[^>]*data-serving-package[^>]*>/)[0], /\sopen=""/)
})
