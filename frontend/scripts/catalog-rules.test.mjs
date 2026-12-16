// 찾아보기 · 상세 · 관리 화면이 쓰는 규칙(lib/works). 의존 없음:  node --test scripts/catalog-rules.test.mjs
import assert from "node:assert/strict"
import { existsSync, statSync } from "node:fs"
import { registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")

registerHooks({
  resolve(spec, context, next) {
    let base = null
    if (spec.startsWith("@/")) base = join(root, spec.slice(2))
    else if (spec.startsWith(".") && context.parentURL?.startsWith("file:")) base = resolve(dirname(fileURLToPath(context.parentURL)), spec)
    if (base)
      for (const c of [`${base}.ts`, join(base, "index.ts")])
        if (existsSync(c) && statSync(c).isFile()) return { url: pathToFileURL(c).href, shortCircuit: true }
    return next(spec, context)
  },
})

const load = (path) => import(pathToFileURL(join(root, path)).href)

test("추론 판정 세 갈래와 「아직 모름」 — 배지 글 · 단추 켬 · 까닭", async () => {
  const { inferenceView } = await load("lib/works/inference-entry.ts")
  assert.deepEqual(inferenceView({ state: "ready" }), { ready: true, label: "추론 가능", reason: null })
  assert.deepEqual(inferenceView({ state: "no_binding" }), { ready: false, label: "추론 준비 안 됨", reason: "AI 엔진에 연결되지 않은 모델이에요." })
  assert.deepEqual(inferenceView({ state: "no_contract", missing: 2, source: "aas" }), {
    ready: false,
    label: "추론 준비 안 됨",
    reason: "AAS에 추론 입력 정보가 없어요 (빠진 항목 2개).",
  })
  assert.equal(inferenceView({ state: "no_contract", missing: 0, source: "engine" }).reason, "AI 엔진 서빙 명세로 추론할 수 없어요.")
  assert.equal(inferenceView(undefined), null)
  assert.equal(inferenceView(null), null)
})

test("거르기 「추론 가능」 은 판정이 ready 인 모델과 그 모델의 짝만 남긴다", async () => {
  const { buildRows, matchesSelection, FACETS } = await load("lib/works/catalog-rules.ts")
  const model = (id) => ({ id, name: id, purpose: "", description: "", tags: [], task: "Regression", dataType: "정형 데이터", industry: "기타", datasetId: "d" })
  const models = [model("a"), model("b"), model("c")]
  const datasets = [{ id: "d", name: "d", description: "", tags: [], task: "Regression", dataType: "정형 데이터", industry: "기타" }]
  const pairs = models.map((m) => ({ id: `${m.id}--d`, task: m.task, description: "", model: m, dataset: datasets[0] }))
  const data = { models, datasets, pairs, inference: { a: { state: "ready" }, b: { state: "no_binding" } } }
  const only = { inference: ["추론 가능"] }
  assert.deepEqual(buildRows("models", data).filter((r) => matchesSelection(r, only)).map((r) => r.id), ["a"])
  assert.deepEqual(buildRows("pairs", data).filter((r) => matchesSelection(r, only)).map((r) => r.id), ["a--d"])
  assert.deepEqual(FACETS.find((f) => f.key === "inference").modes, ["models", "pairs"])
})
