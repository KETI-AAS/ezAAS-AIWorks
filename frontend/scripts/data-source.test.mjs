// 자료 입구의 구조 시험. 의존 없음:  node --test scripts/data-source.test.mjs
import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, relative, resolve, sep } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const rel = (f) => relative(root, f).split(sep).join("/")
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]))

function resolveSpec(from, spec) {
  let base
  if (spec.startsWith("@/")) base = join(root, spec.slice(2))
  else if (spec.startsWith(".")) base = resolve(dirname(from), spec)
  else return null
  for (const c of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx"), base])
    if (existsSync(c) && statSync(c).isFile()) return c
  return null
}

function importsOf(file) {
  const src = readFileSync(file, "utf8")
  const out = []
  const add = (spec, typeOnly) => {
    const to = resolveSpec(file, spec)
    if (to) out.push({ to, typeOnly })
  }
  for (const m of src.matchAll(/(?:import|export)\s+(type\s+)?[^'"]*?\s+from\s+["']([^"']+)["']/g)) add(m[2], Boolean(m[1]))
  for (const m of src.matchAll(/^import\s+["']([^"']+)["']/gm)) add(m[1], false)
  for (const m of src.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)) add(m[1], false)
  return out
}

function reachableFrom(entries, stopAt = () => false) {
  const seen = new Set()
  const queue = [...entries]
  while (queue.length) {
    const f = queue.pop()
    if (seen.has(f)) continue
    seen.add(f)
    if (stopAt(f)) continue
    for (const d of importsOf(f)) if (!d.typeOnly) queue.push(d.to)
  }
  return [...seen]
}

const routeFiles = walk(join(root, "app")).filter((f) => /(page|layout)\.tsx$/.test(f))
const screens = reachableFrom(routeFiles).filter((f) => /^(app|components)\/.*\.tsx?$/.test(rel(f)))

const SAMPLE_MODULES = new Set([
  "lib/data-source/sample-registry-data.ts", // 12-18 합침: 목업이 lib/registry-data.ts(동료 쪽은 이제 타입 · 고정 목록뿐)에서 여기로 옮겨 옴
  "lib/training-data.ts",
  "lib/works/hub-instances.ts",
  "lib/aas/mock-aas.ts",
  "lib/concept-sample.ts",
  "lib/data-source/sample-catalog-rows.ts",
  "lib/data-source/sample-inference.ts",
  "lib/data-source/sample-hub-tabular.ts",
  "lib/data-source/sample-training.ts",
  "lib/data-source/sample-registrations.ts",
])
const ENTRANCE = "lib/data-source/index.ts"
const ADAPTERS = new Set(["lib/data-source/sample.ts", "lib/data-source/real.ts"])

test("화면(경로에서 닿는 app · components)은 견본 모듈을 직접 import 하지 않는다 — 값 · 타입 모두", () => {
  assert.ok(screens.length > 30, `닿는 파일이 ${screens.length}개뿐 — 그래프를 못 읽었다`)
  const bad = screens.flatMap((f) =>
    importsOf(f).filter((d) => SAMPLE_MODULES.has(rel(d.to))).map((d) => `${rel(f)} -> ${rel(d.to)}`),
  )
  assert.deepEqual(bad, [])
})

test("입구는 page.tsx 만 부르고, 어댑터는 입구만 부른다", () => {
  const all = ["app", "components", "hooks", "lib"].flatMap((d) => walk(join(root, d))).filter((f) => /\.tsx?$/.test(f))
  const bad = []
  for (const f of all)
    for (const d of importsOf(f)) {
      const to = rel(d.to)
      if (to === ENTRANCE && !/^app\/(.*\/)?page\.tsx$/.test(rel(f))) bad.push(`${rel(f)} -> ${to}`)
      if (ADAPTERS.has(to) && rel(f) !== ENTRANCE && !d.typeOnly) bad.push(`${rel(f)} -> ${to}`)
    }
  assert.deepEqual(bad, [])
})

test("실제 경로는 값을 지어내는 코드에 닿지 않는다", () => {
  const realGraph = reachableFrom([join(root, "lib/data-source/real.ts")]).map(rel)
  const forbidden = ["lib/data-source/sample.ts", "lib/data-source/sample-registry-data.ts", "lib/training-data.ts", "lib/aas/mock-aas.ts", "lib/concept-sample.ts", "lib/data-source/sample-catalog-rows.ts", "lib/data-source/sample-inference.ts", "lib/data-source/sample-hub-tabular.ts", "lib/data-source/sample-training.ts", "lib/data-source/sample-registrations.ts"]
  assert.deepEqual(realGraph.filter((f) => forbidden.includes(f)), [])
  const names = /\b(getPairPerformanceMetrics|primaryMetric\(|adminRows|trainingScores|buildModelAasEnv|buildDatasetAasEnv)|i % 3 ===/
  const users = [...screens, join(root, "lib/data-source/real.ts"), join(root, "lib/data-source/view.ts")]
    .filter((f) => names.test(readFileSync(f, "utf8")))
    .map(rel)
  assert.deepEqual(users, [])
})

test("브라우저로 가는 코드(\"use client\" 에서 값 import 로 닿는 것)에 견본 모듈이 없다", () => {
  const clientRoots = reachableFrom(routeFiles).filter((f) => /\.tsx?$/.test(f) && /^\s*["']use client["']/.test(readFileSync(f, "utf8")))
  assert.ok(clientRoots.length > 10, `"use client" 파일이 ${clientRoots.length}개뿐 — 그래프를 못 읽었다`)
  const bundled = reachableFrom(clientRoots)
  const bad = bundled.flatMap((f) =>
    importsOf(f).filter((d) => !d.typeOnly && SAMPLE_MODULES.has(rel(d.to))).map((d) => `${rel(f)} -> ${rel(d.to)}`),
  )
  assert.deepEqual(bad.sort(), [])
})
