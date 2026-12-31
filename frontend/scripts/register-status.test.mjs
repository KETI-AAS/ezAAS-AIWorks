// 등록 2단계 오른쪽 「작성 현황」 판의 줄(lib/register/status-items). 의존 없음:  node --test scripts/register-status.test.mjs
import assert from "node:assert/strict"
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")

// node 24 는 .ts 를 그대로 읽는다. 더하는 것은 「@/」 · 확장자 없는 경로, 그리고 이미 있는 typescript 로 .tsx 풀기다.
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
const miss = (...keys) => keys.map((key) => ({ key, message: `${key} 비었음` }))
const ALL = ["model.path", "dataset.file", "model.inference", "model.title", "model.task", "model.summary", "model.keywords", "dataset.title", "dataset.category", "dataset.task", "dataset.summary", "dataset.keywords", "pair.visibility"]

test("빈 초안 — 늘 보이는 줄 열셋이 모두 안 됨 · 다음 불가", async () => {
  const { statusOf } = await load("lib/register/status-items.ts")
  const s = statusOf({ path: null }, { missing: miss(...ALL), passThrough: false })
  assert.deepEqual(s.groups.map((g) => [g.group, g.total, g.done]), [["model", 6, 0], ["dataset", 6, 0], ["pair", 1, 0]])
  assert.deepEqual([s.done, s.total, s.ready], [0, 13, false])
  const file = s.groups[0].items[0]
  assert.deepEqual([file.label, file.jump[0], file.message], ["모델 파일", "model.path", "model.path 비었음"])
})

test("모델 파일 하나씩 — 기준 입력 줄이 생기고, 채운 줄은 체크 · 기준 답은 걸릴 때만 · 데이터셋 파일은 늘(필수)", async () => {
  const { statusOf } = await load("lib/register/status-items.ts")
  const s = statusOf({ path: "files" }, { missing: miss("model.input", "model.answer", "dataset.file", "pair.visibility"), passThrough: false })
  const model = s.groups[0].items.map((i) => [i.label, i.done])
  assert.deepEqual(model, [["모델 파일", true], ["기준 입력", false], ["기준 답", false], ["추론 정보", true], ["제목", true], ["태스크", true], ["개요", true], ["키워드", true]])
  assert.deepEqual(s.groups[1].items[0], { jump: ["dataset.file"], label: "데이터셋 파일", done: false, message: "dataset.file 비었음" })
  assert.equal(s.groups[0].items[0].jump[0], "model.file", "된 파일 줄은 파일 칸으로 간다")
  assert.deepEqual([s.done, s.total, s.ready], [11, 15, false])
})

test("zip 을 그대로 보냄 — 기준 입력 줄이 없고, 다 채우면 다음으로 갈 수 있다", async () => {
  const { statusOf } = await load("lib/register/status-items.ts")
  const s = statusOf({ path: "files" }, { missing: [], passThrough: true })
  assert.equal(s.groups[0].items.some((i) => i.label === "기준 입력"), false)
  assert.deepEqual([s.done, s.total, s.ready], [13, 13, true])
})
