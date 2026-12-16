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

test("데이터셋 이름 — 적은 제목이 앞, 저장된 이름은 곁. 제목이 없거나 빈 자리 글이면 곁 줄 없음", async () => {
  const { datasetNameFields } = await load("lib/works/dataset-name.ts")
  assert.deepEqual(datasetNameFields("urn:sample:ds:1", " 지어낸 제목 "), { name: "지어낸 제목", aasName: "urn:sample:ds:1" })
  assert.deepEqual(datasetNameFields("같은 이름", "같은 이름"), { name: "같은 이름" })
  assert.deepEqual(datasetNameFields("urn:sample:ds:1"), { name: "urn:sample:ds:1" })
  assert.deepEqual(datasetNameFields("Null", "지어낸 제목"), { name: "지어낸 제목" })
  assert.deepEqual(datasetNameFields("Null"), { name: "이름 없음(AAS 값 Null)" })
  assert.deepEqual(datasetNameFields(null), { name: "이름 없음" })
})

test("이름이 같은 두 줄은 출처 줄로 갈린다. 출처 칸이 없으면 줄을 만들지 않는다", async () => {
  const { datasetSubLines } = await load("lib/works/dataset-name.ts")
  const run = (runId, modelName) => ({ runId, modelEntryId: `m${runId}`, modelName })
  const trained = (runs) => ({ kind: "trained", runs, sourceDatasetId: null })
  assert.deepEqual(datasetSubLines({ origin: { kind: "uploaded" } }), ["올린 데이터 (Uploaded)"])
  assert.deepEqual(datasetSubLines({ aasName: "urn:x", origin: trained([run(3, "지어낸 모델")]) }), ["urn:x", "학습 데이터 (Trained) · 학습 3 · 지어낸 모델"])
  assert.deepEqual(datasetSubLines({ origin: trained([run(3, null)]) }), ["학습 데이터 (Trained) · 학습 3 · 지운 모델"])
  assert.deepEqual(datasetSubLines({ origin: trained([run(3, "a"), run(4, "b"), run(5, "c"), run(6, "d")]) }), ["학습 데이터 (Trained) · 학습 3 · 4 · 5 외 1 · 모델 4개"])
  assert.deepEqual(datasetSubLines({}), [])
})

test("계약의 고정값은 값이 아니다 — 그림 \"\" · 분할 [0,0,0] · 라벨 0 · 건수 「—」 · 산업 「기타」(실제 출처)", async () => {
  const r = await load("lib/works/catalog-rules.ts")
  assert.equal(r.imageSrc(""), null)
  assert.equal(r.imageSrc("/images/a.png"), "/images/a.png")
  assert.deepEqual(r.splitView({ splitRatio: [0, 0, 0] }), { ratio: null, sizes: null })
  assert.deepEqual(r.splitView({ splitRatio: [0, 0, 0], splitSizes: [7, 1, 2] }), { ratio: null, sizes: [7, 1, 2] })
  assert.deepEqual(r.splitView({ splitRatio: [70, 10, 20] }), { ratio: [70, 10, 20], sizes: null })
  assert.equal(r.labelCount({ distribution: [], classCount: 0 }), null)
  assert.equal(r.labelCount({ distribution: [], classCount: 3 }), 3)
  assert.equal(r.labelCount({ distribution: [{ value: 5 }, { value: 0 }], classCount: 9 }), 1)
  assert.equal(r.samplesText("—"), "—")
  assert.equal(r.samplesText("12,480"), "12,480건")
  assert.deepEqual(r.facetsFor("models", { industry: false }).map((f) => f.key), ["task", "dataType", "inference"])
  assert.deepEqual(r.facetsFor("datasets", { industry: true }).map((f) => f.key), ["task", "dataType", "industry"])
})

test("건수순 — 많은 것부터, 건수를 모르는 줄은 맨 뒤", async () => {
  const { buildRows, sortRows } = await load("lib/works/catalog-rules.ts")
  const dataset = (id, totalSamples) => ({ id, name: id, description: "", tags: [], task: "Regression", dataType: "정형 데이터", industry: "기타", totalSamples })
  const datasets = [dataset("small", "2,140"), dataset("unknown", "—"), dataset("big", "12,480")]
  const rows = buildRows("datasets", { models: [], datasets, pairs: [], inference: {} })
  assert.deepEqual(sortRows(rows, "count").map((r) => r.id), ["big", "small", "unknown"])
  assert.deepEqual(sortRows(rows, "default").map((r) => r.id), ["small", "unknown", "big"])
})

test("탭 제목 — 있으면 이름 · 끝말, 없으면 「찾을 수 없음 (Not Found)」 · 끝말", async () => {
  const { entryTitle } = await load("lib/works/entry-title.ts")
  assert.equal(entryTitle("model", "지어낸 모델"), "지어낸 모델 · Model")
  assert.equal(entryTitle("dataset", null), "찾을 수 없음 (Not Found) · Dataset")
  assert.equal(entryTitle("pair", null), "찾을 수 없음 (Not Found) · AI Asset Pair")
  assert.equal(entryTitle("model-aas", "지어낸 모델"), "지어낸 모델 · AAS 모델 수정")
  assert.equal(entryTitle("dataset-aas", "지어낸 데이터"), "지어낸 데이터 · AAS 데이터셋 수정")
})

test("승인 · 거절 — 검토 대기인 모델 줄만, 거절은 까닭이 있어야, 길이 없는 출처는 켜지 않음", async () => {
  const { sample } = await load("lib/data-source/sample.ts")
  const { real } = await load("lib/data-source/real.ts")
  assert.equal(real.reviewModel, undefined)

  const rows = async () => (await sample.admin()).data.rows
  const before = await rows()
  const [first, second] = before.filter((r) => r.type === "model" && r.status === "pending")
  const dataset = before.find((r) => r.type === "dataset")
  assert.equal((await sample.reviewModel(dataset.id, { kind: "approve" })).ok, false)
  assert.equal((await sample.reviewModel("없는 줄", { kind: "approve" })).ok, false)
  assert.equal((await sample.reviewModel(first.id, { kind: "erase" })).ok, false)
  assert.deepEqual(await sample.reviewModel(first.id, { kind: "reject", reason: "  " }), { ok: false, message: "거절하는 까닭을 적어 주세요." })
  assert.deepEqual(await rows(), before)

  assert.deepEqual(await sample.reviewModel(first.id, { kind: "approve" }), { ok: true })
  assert.equal((await rows()).find((r) => r.id === first.id).status, "passed")
  assert.equal((await sample.reviewModel(first.id, { kind: "approve" })).ok, false)
  assert.deepEqual(await sample.reviewModel(second.id, { kind: "reject", reason: "지어낸 까닭" }), { ok: true })
  const rejected = (await rows()).find((r) => r.id === second.id)
  assert.deepEqual([rejected.status, rejected.statusSource], ["failed", "관리 화면에서 거절 — 지어낸 까닭"])
})
