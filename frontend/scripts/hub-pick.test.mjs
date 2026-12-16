// 등록 첫 단계(Hub 목록 → AAS 트리 → 고르기). 의존 없음:  node --test scripts/hub-pick.test.mjs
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
const query = (q) => ({ q, includeDeleted: false, limit: 50, offset: 0 })

test("견본 AAS 는 트리 부품이 읽는 꼴이다 — 줄마다 하위 모델 둘이 셸 아래에 나온다", async () => {
  const { sample } = await load("lib/data-source/sample.ts")
  const { parseAasTree } = await load("lib/aas/parse-aas-tree.ts")
  const { items } = (await sample.hubItems(query(""))).data
  assert.equal(items.length, 6)
  for (const item of items) {
    const { environment } = (await sample.hubEnvironment(item.instance_key)).data
    const [shell, ...rest] = parseAasTree(environment).children
    assert.deepEqual(rest, [], item.name)
    assert.deepEqual(shell.children.map((node) => [node.type, node.label]), [["Submodel", "SampleImported"], ["Submodel", "SampleMeta"]], item.name)
    assert.ok(shell.children.every((node) => node.children.length > 0), item.name)
  }
})

test("견본 찾기는 서비스와 같은 넷(이름 · AAS 번호 · idShort · 항목 번호)으로 걸리고, 시연 낱말만 다른 답을 낸다", async () => {
  const { sample } = await load("lib/data-source/sample.ts")
  const keys = async (q) => (await sample.hubItems(query(q))).data.items.map((item) => item.instance_key)
  assert.deepEqual(await keys(""), [1, 2, 3, 4, 5, 6])
  assert.deepEqual(await keys("세그멘테이션"), [2])
  assert.deepEqual(await keys("URN:AAS:surface-seg:v3"), [2])
  assert.deepEqual(await keys("motor-lstm"), [4])
  assert.ok((await keys("5")).includes(5))
  assert.deepEqual(await keys("zzz"), [])

  const failed = await sample.hubItems(query("오류"))
  assert.equal(failed.state, "error")
  assert.ok(failed.error.message)

  const only = async (q) => {
    const { items } = (await sample.hubItems(query(q))).data
    assert.equal(items.length, 1, q)
    return { item: items[0], answer: await sample.hubEnvironment(items[0].instance_key) }
  }
  assert.equal((await only("트리 오류")).answer.state, "error")
  assert.equal((await only("너무 큼")).answer.data.environment_omitted, "too_large")
  assert.deepEqual((await only("빈 트리")).answer.data.environment.submodels, [])
  assert.equal((await only("주소 없음")).item.product_uri_missing, true)
})
