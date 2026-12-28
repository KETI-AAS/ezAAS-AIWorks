// 파일 올리는 칸 공통: 끌어다 놓기 + 칸 통째로 누르기. 의존 없음:  node --test scripts/file-drop.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")
const stub = (source) => `data:text/javascript,${encodeURIComponent(source)}`

registerHooks({
  resolve(spec, context, next) {
    if (spec === "next/navigation") return { url: stub("export const useRouter = () => ({ push() {} }), usePathname = () => '/', useSearchParams = () => new URLSearchParams()"), shortCircuit: true }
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
const count = (html, re) => (html.match(re) ?? []).length
const boxes = (html) => count(html, /data-file-drop[ =>]/g)
const sampleData = async (id) => {
  const { sample } = await load("lib/data-source/sample.ts")
  return (await sample.inference(id)).data
}
const f = (name, type = "") => new File(["x"], name, { type })

// ---- 순수 규칙

test("accept 검사: 확장자 · 정확한 mime · 와일드카드 · 빈 type 의 확장자 · accept 없음", async () => {
  const { acceptsFile } = await load("lib/works/file-drop.ts")
  assert.equal(acceptsFile(f("a.CSV", "application/vnd.ms-excel"), ".csv,text/csv"), true, "Windows 는 csv 를 excel mime 으로 준다")
  assert.equal(acceptsFile(f("a.txt", "text/csv"), ".csv,text/csv"), true, "mime 만 맞아도 받는다")
  assert.equal(acceptsFile(f("a.xlsx", "application/vnd.ms-excel"), ".csv,text/csv"), false)
  assert.equal(acceptsFile(f("m.cbm", ""), ".cbm"), true, "type 이 비어도 확장자로")
  assert.equal(acceptsFile(f("p.png", "image/png"), "image/*"), true)
  assert.equal(acceptsFile(f("p.gif", "image/gif"), "image/png,image/jpeg"), false)
  assert.equal(acceptsFile(f("any.bin"), undefined), true)
  assert.equal(acceptsFile(f("any.bin"), ""), true)
})

test("multiple 이 아니면 받은 것 중 첫 하나만, 맞는 것과 아닌 것은 가른다", async () => {
  const { pickFiles } = await load("lib/works/file-drop.ts")
  const three = [f("a.csv"), f("b.csv"), f("c.txt")]
  const one = pickFiles(three, { accept: ".csv" })
  assert.deepEqual(one.accepted.map((x) => x.name), ["a.csv"])
  assert.deepEqual(one.rejected.map((x) => x.name), ["c.txt"])
  assert.deepEqual(pickFiles(three, { accept: ".csv", multiple: true }).accepted.map((x) => x.name), ["a.csv", "b.csv"])
  assert.deepEqual(pickFiles(null, {}), { accepted: [], rejected: [] })
})

test("놓은 파일은 고른 파일과 같은 길 — 받으면 onFiles 로 그대로 넘어간다", async () => {
  const { takeFiles } = await load("lib/works/file-drop.ts")
  const got = []
  const notes = []
  const n = takeFiles([f("data.csv", "text/csv"), f("other.csv")], { accept: ".csv,text/csv", onFiles: (x) => got.push(x), onMessage: (m) => notes.push(m) })
  assert.equal(n, 1)
  assert.deepEqual(got.map((x) => x.map((y) => y.name)), [["data.csv"]])
  assert.deepEqual(notes, [null], "받으면 이전 안내를 지운다")
})

test("받지 못하는 형식은 조용히 버리지 않는다 — 화면의 오류 길이 있으면 그리로, 없으면 칸 안내", async () => {
  const { takeFiles, rejectMessage } = await load("lib/works/file-drop.ts")
  assert.equal(rejectMessage(".csv,text/csv"), "이 형식은 올릴 수 없어요 — CSV 파일만 올릴 수 있어요")
  assert.equal(rejectMessage(".png,.jpg,image/*"), "이 형식은 올릴 수 없어요 — PNG · JPG · 그림 파일만 올릴 수 있어요")
  assert.equal(rejectMessage("application/json"), "이 형식은 올릴 수 없어요")
  assert.equal(rejectMessage(undefined), "이 형식은 올릴 수 없어요")
  let called = 0
  const channel = []
  takeFiles([f("a.zip")], { accept: ".csv", onFiles: () => called++, onReject: (files, m) => channel.push([files[0].name, m]) })
  assert.deepEqual(channel, [["a.zip", "이 형식은 올릴 수 없어요 — CSV 파일만 올릴 수 있어요"]])
  const notes = []
  takeFiles([f("a.zip")], { accept: ".csv", onFiles: () => called++, onMessage: (m) => notes.push(m) })
  assert.deepEqual(notes, ["이 형식은 올릴 수 없어요 — CSV 파일만 올릴 수 있어요"])
  assert.equal(called, 0)
})

test("올리는 중(disabled)에는 고르기도 놓기도 아무 일이 없다", async () => {
  const { takeFiles } = await load("lib/works/file-drop.ts")
  let touched = 0
  const n = takeFiles([f("a.csv")], { accept: ".csv", disabled: true, onFiles: () => touched++, onReject: () => touched++, onMessage: () => touched++ })
  assert.equal(n, 0)
  assert.equal(touched, 0)
})

test("칸 밖에 떨어진 파일: 창 보호는 칸 수와 상관없이 한 번만 걸고 마지막에 푼다 · 파일일 때만 막고 칸 밖에서는 놓을 수 없다고 보인다", async () => {
  const { guardStrayDrops, strayGuardCount, hasFiles } = await load("lib/works/file-drop.ts")
  const listeners = new Map()
  const target = {
    addEventListener: (t, fn) => listeners.set(t, [...(listeners.get(t) ?? []), fn]),
    removeEventListener: (t, fn) => listeners.set(t, (listeners.get(t) ?? []).filter((x) => x !== fn)),
  }
  const offA = guardStrayDrops(target)
  const offB = guardStrayDrops(target)
  assert.equal(strayGuardCount(), 2)
  assert.equal(listeners.get("dragover").length, 1, "두 칸이어도 걸리는 것은 하나")
  assert.equal(listeners.get("drop").length, 1)
  const event = (type, types, inside) => {
    const e = { type, dataTransfer: { types, dropEffect: "copy" }, target: { closest: () => (inside ? {} : null) }, prevented: false, preventDefault() { this.prevented = true } }
    listeners.get(type)[0](e)
    return e
  }
  assert.equal(event("drop", ["Files"], false).prevented, true, "칸 밖에 놓은 파일은 브라우저가 열지 못한다")
  assert.equal(event("drop", ["text/plain"], false).prevented, false, "글을 끌어 놓는 것은 건드리지 않는다")
  assert.equal(event("dragover", ["Files"], false).dataTransfer.dropEffect, "none")
  assert.equal(event("dragover", ["Files"], true).dataTransfer.dropEffect, "copy")
  assert.equal(hasFiles({ types: ["Files"] }), true)
  assert.equal(hasFiles(null), false)
  offA()
  offA()
  assert.equal(listeners.get("dragover").length, 1, "한 칸이 사라져도 다른 칸이 있으면 유지, 같은 칸을 두 번 거둬도 한 번만 센다")
  offB()
  assert.equal(strayGuardCount(), 0)
  assert.equal(listeners.get("dragover").length, 0)
  assert.equal(listeners.get("drop").length, 0)
})

// ---- 칸 그리기

test("칸은 통째로 label 이고, 안에 화면에서만 숨긴 input 이 accept 와 함께 있고, 한 줄 안내가 있다", async () => {
  const { FileDrop } = await load("components/works/file-drop.tsx")
  const html = render(FileDrop, { accept: ".csv,text/csv", onFiles() {}, inputProps: { "aria-label": "CSV 파일" }, children: "안쪽" })
  assert.match(html, /^<label for="([^"]+)" data-file-drop="true"/)
  const id = html.match(/^<label for="([^"]+)"/)[1]
  assert.match(html, new RegExp(`<input[^>]*id="${id}"[^>]*type="file"[^>]*accept="\\.csv,text/csv"[^>]*class="sr-only"`))
  assert.match(html, /aria-label="CSV 파일"/)
  assert.match(html, /끌어다 놓거나 눌러서 고르기/)
  assert.doesNotMatch(html, /여기에 놓으세요/, "끌지 않을 때는 놓으라는 글이 없다")
  assert.match(html, /has-\[:focus-visible\]:ring-2/, "초점이 오면 고리")
  assert.doesNotMatch(render(FileDrop, { onFiles() {}, hint: null, children: "x" }), /눌러서 고르기/)
})

test("올리는 중에는 input 이 막히고 칸이 흐려진다", async () => {
  const { FileDrop } = await load("components/works/file-drop.tsx")
  const html = render(FileDrop, { onFiles() {}, disabled: true, children: "x" })
  assert.match(html, /data-disabled="true"/)
  assert.match(html, /aria-disabled="true"/)
  assert.match(html, /<input[^>]*disabled=""/)
  assert.match(html, /cursor-not-allowed opacity-60/)
})

// ---- 올리는 곳마다 공통 칸을 쓴다

test("등록 1단계 파일 칸(모델 · 데이터셋)은 공통 칸이고, 차 있어도 칸 id 는 한 곳에만 있다", async () => {
  const { FileSlot } = await load("components/works/register-input/fields.tsx")
  const base = { id: "register-1-model-file", label: "모델 파일", why: "왜", state: { kind: "empty" }, onChange() {} }
  const empty = render(FileSlot, { ...base, file: null })
  assert.equal(boxes(empty), 1)
  assert.equal(count(empty, /id="register-1-model-file"/g), 1, "빈 칸은 input 이 id 를 갖는다")
  assert.match(empty, /data-file-state="empty"/)
  assert.match(empty, /끌어다 놓거나 눌러서 고르기/)
  const full = render(FileSlot, { ...base, file: f("m.cbm"), state: { kind: "ok" } })
  assert.equal(boxes(full), 1, "차 있어도 칸 통째로 다시 고를 수 있다")
  assert.equal(count(full, /id="register-1-model-file"/g), 1, "차 있으면 「바꾸기」 단추가 id 를 갖는다")
  assert.match(full, /<button id="register-1-model-file"/)
})

test("학습 2단계 데이터 칸은 공통 칸이다 — 파일을 받은 뒤에는 없다", async () => {
  const { DataStep } = await load("components/works/training-steps/data-step.tsx")
  const noop = () => {}
  const empty = render(DataStep, { lane: "table", file: null, read: null, onPick: noop, onClear: noop, onNext: noop })
  assert.equal(boxes(empty), 1)
  assert.match(empty, /aria-label="학습 데이터 선택"/)
  assert.equal(boxes(render(DataStep, { lane: "table", file: { name: "a.csv", size: 10 }, read: null, onPick: noop, onClear: noop, onNext: noop })), 0)
})

test("표 추론 CSV 칸은 공통 칸이고 CSV 만 받는다 · 단추 순서는 그대로", async () => {
  const { TableInputCard } = await load("components/works/inference-table/input-tabs.tsx")
  const fl = await load("lib/works/table-infer/fields.ts")
  const { table } = await sampleData("table-sample-full")
  const fields = table.spec.features
  const state = { tab: "csv", rows: [], jsonText: "[]", csv: null }
  const html = render(TableInputCard, { fields, state, prepared: fl.prepareInput(fields, null, state), attempted: false, baseline: null, sampleCsv: { name: "s.csv", text: "" }, answerColumn: null, templateName: "t.csv", disabled: false, onChange() {} })
  assert.equal(boxes(html), 1)
  assert.match(html, /<input[^>]*accept="\.csv,text\/csv"/)
  assert.match(html, /CSV 고르기[^]*CSV 양식 받기[^]*견본 CSV로 채우기[^]*눌러서 고르기/)
  assert.equal(boxes(render(TableInputCard, { fields, state: { ...state, tab: "json" }, prepared: fl.prepareInput(fields, null, { ...state, tab: "json" }), attempted: false, baseline: null, sampleCsv: null, answerColumn: null, templateName: "t.csv", disabled: false, onChange() {} })), 0, "CSV 탭이 아니면 칸이 없다")
  const off = render(TableInputCard, { fields, state, prepared: fl.prepareInput(fields, null, state), attempted: false, baseline: null, sampleCsv: null, answerColumn: null, templateName: "t.csv", disabled: true, onChange() {} })
  assert.match(off, /data-disabled="true"/, "추론 중에는 칸이 막힌다")
})

test("사진 추론 칸과 센서 CSV 칸도 공통 칸이다", async () => {
  const { Inference } = await load("components/works/inference.tsx")
  const image = render(Inference, await sampleData("yolov8-car-inspection"))
  assert.equal(boxes(image), 1)
  assert.match(image, /<input[^>]*accept="image\//)
  assert.match(image, /이미지를 여기로 끌어 놓으세요/)
  const series = render(Inference, await sampleData("predictive-maintenance"))
  assert.equal(boxes(series), 1)
  assert.match(series, /<input[^>]*accept="\.csv,text\/csv"[^>]*aria-label="CSV 파일 선택"|<input[^>]*aria-label="CSV 파일 선택"[^>]*accept="\.csv,text\/csv"/)
})

test("올리는 화면 다섯 곳에는 따로 만든 type=file 이 없다 — 모두 공통 칸을 지난다", () => {
  for (const file of ["components/works/register-input/fields.tsx", "components/works/training-steps/data-step.tsx", "components/works/inference-table/input-tabs.tsx", "components/works/inference-image.tsx", "components/works/inference-series.tsx"]) {
    const src = readFileSync(join(root, file), "utf8")
    assert.doesNotMatch(src, /type="file"/, file)
    assert.match(src, /<FileDrop|FileDrop\b/, file)
  }
})
