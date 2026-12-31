// 실제 어댑터: 데이터셋 상세 · 짝 상세 · AAS 읽기. 가짜 fetch, 지어낸 값.
// 의존 없음:  node --test scripts/real-detail.test.mjs
import assert from "node:assert/strict"
import { test } from "node:test"

import { datasetDetail, datasetRow, fakeFetch, load, modelDetail, modelRow, pairLine, readyContract, registration, setEnv, storageRow } from "./real-support.mjs"

const { realAasEdit, realDataset, realPair } = await load("lib/data-source/real/detail.ts")

async function withFetch(routes, run) {
  setEnv()
  const f = fakeFetch(routes)
  try {
    return await run(f)
  } finally {
    f.restore()
  }
}

const env = { assetAdministrationShells: [], submodels: [], conceptDescriptions: [] }
const unavailable = { state: "unavailable" }
const absent = { state: "ok", data: null }

test("데이터셋 상세: 번호 꼴이 아니면 서비스를 부르지 않고, 서비스에 없으면 ok null, 못 읽으면 아직 없음", async () => {
  await withFetch({}, async (f) => {
    for (const id of ["car-exterior", "reg-9", "regd-0"]) assert.deepEqual(await realDataset(id), absent, id)
    assert.equal(f.calls.length, 0)
    assert.deepEqual(await realDataset("regd-404"), absent)
  })
  assert.deepEqual(await withFetch({ "/catalog/datasets/9": { status: 500, body: {} } }, () => realDataset("regd-9")), unavailable)
})

const datasetRoutes = (over = {}) => ({
  "/catalog/datasets/9": datasetDetail(),
  "/catalog/models?limit=200": { items: [modelRow(), modelRow({ ai_model_id: 2, first_version_id: 8 })] },
  "/model-registrations/5": registration(),
  "/model-versions/5/input-contract": readyContract(),
  "/storage-objects?ref_table=dataset_version&ref_id=21": { items: [storageRow(4)] },
  ...over,
})

test("데이터셋 상세: 이 데이터셋과 짝인 모델만 잇고, 모델마다 추론 가능 판정과 파일을 단다", async () => {
  const d = (await withFetch(datasetRoutes(), () => realDataset("regd-9"))).data
  assert.equal(d.dataset.id, "regd-9")
  assert.deepEqual(d.linkedModels.map((m) => m.id), ["reg-5"]) // 짝 줄에 있는 모델 번호 1 만
  assert.deepEqual(d.inference, { "reg-5": { state: "ready" } })
  assert.deepEqual(d.versionIds, [21])
  assert.equal(d.aasEnv, null)
  assert.deepEqual(d.files.map((f) => f.name), ["f4.zip"])
})

test("데이터셋 상세: 파일을 못 읽으면 null, 연결된 모델이 없으면 모델 읽기를 건너뛴다", async () => {
  const bad = { "/storage-objects?ref_table=dataset_version&ref_id=21": { status: 500, body: {} } }
  assert.equal((await withFetch(datasetRoutes(bad), () => realDataset("regd-9"))).data.files, null)
  await withFetch(datasetRoutes({ "/catalog/datasets/9": datasetDetail({ pairs: [] }) }), async (f) => {
    const d = (await realDataset("regd-9")).data
    assert.deepEqual([d.linkedModels, d.inference], [[], {}])
    assert.ok(!f.calls.some((c) => c.url.includes("/catalog/models")))
  })
})

const pairRoutes = (over = {}) => ({
  "/catalog/pairs/3": { ...pairLine(), environment: null, model: modelDetail(), dataset: datasetDetail() },
  "/model-registrations/5": registration(),
  "/model-versions/5/input-contract": readyContract(),
  ...over,
})

test("짝 상세: 번호 · 짝 줄 · 지표 없음은 null · 내려받기 · 별점 null", async () => {
  const d = (await withFetch(pairRoutes(), () => realPair("regp-3"))).data
  assert.equal(d.pair.id, "regp-3")
  assert.equal(d.pair.model.id, "reg-5")
  assert.equal(d.pair.dataset.id, "regd-9")
  assert.equal(d.pair.metric, null)
  assert.equal(d.pair.downloads, null)
  assert.equal(d.pair.stars, null)
  assert.equal(d.performance, null)
  assert.deepEqual(d.inference, { state: "ready" })
})

test("짝 상세: 모델 지표가 있으면 성능 줄이 서비스 숫자 그대로, 데이터셋이 없으면 이름만 있는 빈 줄", async () => {
  const model = modelDetail({ metrics: { accuracy: 0.8 } })
  const d = (await withFetch(pairRoutes({ "/catalog/pairs/3": { ...pairLine(), environment: null, model, dataset: null } }), () => realPair("regp-3"))).data
  assert.deepEqual(d.performance, [{ label: "accuracy", value: "0.8" }])
  assert.deepEqual(d.pair.metric, { label: "Accuracy", value: "0.800" })
  assert.equal(d.pair.dataset.name, "시험 데이터 A")
  assert.equal(d.pair.dataset.totalSamples, "—")
})

test("짝 상세: 없는 번호 · 꼴 아닌 번호는 ok null, 못 읽거나 모델이 없는 짝은 아직 없음", async () => {
  assert.deepEqual(await withFetch({}, () => realPair("regp-404")), absent)
  assert.deepEqual(await withFetch({}, () => realPair("car--x")), absent)
  assert.deepEqual(await withFetch({ "/catalog/pairs/3": "throw" }, () => realPair("regp-3")), unavailable)
  assert.deepEqual(await withFetch(pairRoutes({ "/catalog/pairs/3": { ...pairLine(), environment: null, model: null, dataset: null } }), () => realPair("regp-3")), unavailable)
})

test("AAS 읽기: 저장된 AAS 가 있으면 이름 · 판 목록과 함께, 없는 번호는 ok null", async () => {
  const withEnv = { "/catalog/models/5": modelDetail({ environment: env }), "/catalog/datasets/9": datasetDetail({ environment: env }) }
  const m = (await withFetch(withEnv, () => realAasEdit("model", "reg-5"))).data
  assert.deepEqual([m.id, m.name, m.versions.map((v) => v.version)], ["reg-5", "시험 모델 가", ["v1"]])
  assert.deepEqual(m.env, env)
  const d = (await withFetch(withEnv, () => realAasEdit("dataset", "regd-9"))).data
  assert.deepEqual([d.id, d.name, d.versions.map((v) => v.version)], ["regd-9", "시험 데이터 A", ["v1"]])
  assert.deepEqual(await withFetch({}, () => realAasEdit("model", "reg-404")), absent)
  assert.deepEqual(await withFetch({}, () => realAasEdit("dataset", "reg-5")), absent)
})

test("AAS 읽기: AAS 가 없거나 너무 커서 생략됐으면 빈 AAS 를 그리지 않고 아직 없음", async () => {
  const none = { "/catalog/models/5": modelDetail(), "/catalog/datasets/9": datasetDetail() }
  const omitted = { "/catalog/models/5": modelDetail({ environment_omitted: "too_large" }), "/catalog/datasets/9": datasetDetail({ environment_omitted: "too_large" }) }
  for (const routes of [none, omitted]) {
    assert.deepEqual(await withFetch(routes, () => realAasEdit("model", "reg-5")), unavailable)
    assert.deepEqual(await withFetch(routes, () => realAasEdit("dataset", "regd-9")), unavailable)
  }
  // 생략 표시가 있으면 환경이 실려 있어도 믿지 않는다
  const both = { "/catalog/models/5": modelDetail({ environment: env, environment_omitted: "too_large" }) }
  assert.deepEqual(await withFetch(both, () => realAasEdit("model", "reg-5")), unavailable)
})
