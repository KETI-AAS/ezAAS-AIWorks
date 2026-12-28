// 실제 어댑터: 목록(catalog) · 모델 상세(model). 가짜 fetch, 지어낸 값.
// 의존 없음:  node --test scripts/real-catalog.test.mjs
import assert from "node:assert/strict"
import { test } from "node:test"

import { fakeFetch, load, modelDetail, modelRow, datasetRow, pairLine, readyContract, registration, setEnv, storageRow, datasetDetail } from "./real-support.mjs"

const { realCatalog, realModel } = await load("lib/data-source/real/catalog.ts")
const { inferenceEntryOf } = await load("lib/data-source/real/inference.ts")
const { storedFiles } = await load("lib/data-source/real/files.ts")
const { loadAdminLive } = await load("lib/api/admin-rows.ts")

async function withFetch(routes, run) {
  setEnv()
  const f = fakeFetch(routes)
  try {
    return await run(f)
  } finally {
    f.restore()
  }
}

const listRoutes = (models, datasets = [datasetRow()], pairs = [pairLine()]) => ({
  "/catalog/models?limit=200": { items: models },
  "/catalog/datasets?limit=200": { items: datasets },
  "/catalog/pairs?limit=200": { items: pairs },
})

test("목록: 지표 · 내려받기 · 별점이 없는 칸은 null 이고 산업 분야는 값이 아니라고 밝힌다", async () => {
  const r = await withFetch(listRoutes([modelRow()]), () => realCatalog())
  assert.equal(r.state, "ok")
  const c = r.data
  assert.equal(c.pairs.length, 1)
  assert.equal(c.pairs[0].metric, null)
  assert.equal(c.pairs[0].downloads, null)
  assert.equal(c.pairs[0].stars, null)
  assert.ok(Object.values(c.fields).every((v) => v === false))
  assert.deepEqual(c.inference, { "reg-5": { state: "no_contract", missing: 1, source: "engine", detail: "모델 파일이 없다." } })
  assert.deepEqual([c.modelCount, c.datasetCount], [1, 1])
})

test("목록: 줄 번호는 reg-판 · regd-번호 · regp-번호, 데이터셋 이름과 쓰인 수가 채워진다", async () => {
  const c = (await withFetch(listRoutes([modelRow()]), () => realCatalog())).data
  assert.equal(c.models[0].id, "reg-5")
  assert.equal(c.datasets[0].id, "regd-9")
  assert.equal(c.pairs[0].id, "regp-3")
  assert.deepEqual(c.datasetNames, { "reg-5": "시험 데이터 A" })
  assert.deepEqual(c.usedBy, { "regd-9": 1 })
})

test("목록: 서비스가 준 지표가 있으면 짝의 대표 지표는 그 값 그대로, 없으면 null", async () => {
  const withMetric = modelRow({ metrics: { accuracy: 0.9 } })
  const c = (await withFetch(listRoutes([withMetric]), () => realCatalog())).data
  assert.deepEqual(c.pairs[0].metric, { label: "Accuracy", value: "0.900" })
  assert.equal(c.pairs[0].downloads, null)
})

test("목록: 홈의 예시 모델은 created_at 이 가장 늦은 모델이고, 그 번호는 models 안에 있다", async () => {
  const old = modelRow({ ai_model_id: 1, first_version_id: 5, created_at: "2026-01-01T00:00:00+00:00" })
  const newest = modelRow({ ai_model_id: 2, first_version_id: 8, name: "시험 모델 나", created_at: "2026-03-01T00:00:00+00:00", pair: null })
  const none = modelRow({ ai_model_id: 3, first_version_id: 6, created_at: null, pair: null })
  const c = (await withFetch(listRoutes([old, newest, none]), () => realCatalog())).data
  assert.equal(c.featuredModelId, "reg-8")
  assert.ok(c.models.some((m) => m.id === c.featuredModelId))
})

test("목록: 하나라도 못 읽거나 모델이 없으면 아직 없음", async () => {
  const unavailable = { state: "unavailable" }
  assert.deepEqual(await withFetch({ ...listRoutes([modelRow()]), "/catalog/pairs?limit=200": { status: 503, body: {} } }, () => realCatalog()), unavailable)
  assert.deepEqual(await withFetch({ ...listRoutes([modelRow()]), "/catalog/models?limit=200": "throw" }, () => realCatalog()), unavailable)
  assert.deepEqual(await withFetch(listRoutes([]), () => realCatalog()), unavailable)
})

test("모델 상세: 번호 꼴이 아니면 서비스를 부르지 않고 없음(ok null)", async () => {
  await withFetch({}, async (f) => {
    for (const id of ["car-exterior", "reg-0", "regd-9", "reg-5x"]) assert.deepEqual(await realModel(id), { state: "ok", data: null }, id)
    assert.equal(f.calls.length, 0)
  })
})

test("모델 상세: 서비스에 없는 번호는 ok null, 읽지 못하면 아직 없음", async () => {
  assert.deepEqual(await withFetch({}, () => realModel("reg-77")), { state: "ok", data: null })
  assert.deepEqual(await withFetch({ "/catalog/models/5": { status: 503, body: {} } }, () => realModel("reg-5")), { state: "unavailable" })
})

const detailRoutes = (over = {}) => ({
  "/catalog/models/5": modelDetail(),
  "/catalog/datasets/9": datasetDetail(),
  "/model-registrations/5": registration(),
  "/model-versions/5/input-contract": readyContract(),
  "/storage-objects?ref_table=model_version&ref_id=5": { items: [storageRow(1), storageRow(2)] },
  ...over,
})

test("모델 상세: 출처 없는 칸은 비워 둔다(관련 모델 [] · 성능 null · AAS null) 그리고 번호들이 채워진다", async () => {
  const d = (await withFetch(detailRoutes(), () => realModel("reg-5"))).data
  assert.equal(d.model.id, "reg-5")
  assert.equal(d.dataset.id, "regd-9")
  assert.deepEqual([d.selectedVersionId, d.versionIds, d.datasetVersionIds, d.registered.versionId], [5, [5], [21], 5])
  assert.deepEqual(d.related, [])
  assert.equal(d.performance, null)
  assert.equal(d.aasEnv, null)
  assert.ok(Object.values(d.fields).every((v) => v === false))
  assert.equal(d.trainLineage, null)
  assert.deepEqual(d.inference, { state: "ready" })
})

test("모델 상세: 성능은 고른 판의 지표를 서비스 숫자 그대로 글로", async () => {
  const detail = modelDetail({ versions: [{ ai_model_version_id: 5, version: "v1", created_at: null, metrics: { f1: 0.5, rmse: 12 }, framework: null, algorithm: null }] })
  const d = (await withFetch(detailRoutes({ "/catalog/models/5": detail }), () => realModel("reg-5"))).data
  assert.deepEqual(d.performance, [{ label: "f1", value: "0.5" }, { label: "rmse", value: "12" }])
})

test("저장된 파일: 칸 이름을 바꿔 옮기고 같은 객체는 한 번만, 날짜가 없으면 「—」", async () => {
  const routes = {
    "/storage-objects?ref_table=model_version&ref_id=5": { items: [storageRow(1), storageRow(2, { created_at: null, used_by: [] })] },
    "/storage-objects?ref_table=model_version&ref_id=6": { items: [storageRow(2, { created_at: null, used_by: [] })] },
  }
  const files = await withFetch(routes, () => storedFiles("model_version", [5, 6]))
  assert.equal(files.length, 2)
  assert.deepEqual(files[0], { name: "f1.zip", bucket: "bkt", key: "k/1", sizeBytes: 1001, createdAt: "2026-01-03T00:00:00+00:00", usedBy: ["라벨"] })
  assert.deepEqual(files[1], { name: "f2.zip", bucket: "bkt", key: "k/2", sizeBytes: 1002, createdAt: "—", usedBy: [] })
})

test("저장된 파일: 한 번이라도 못 읽거나 꼴이 틀리면 null, 읽었는데 없으면 []", async () => {
  const path = "/storage-objects?ref_table=model_version&ref_id=5"
  assert.equal(await withFetch({ [path]: { status: 500, body: {} } }, () => storedFiles("model_version", [5])), null)
  assert.equal(await withFetch({ [path]: "throw" }, () => storedFiles("model_version", [5])), null)
  assert.equal(await withFetch({ [path]: { items: [{ file_name: "x" }] } }, () => storedFiles("model_version", [5])), null)
  assert.deepEqual(await withFetch({ [path]: { items: [] } }, () => storedFiles("model_version", [5])), [])
  const d = (await withFetch(detailRoutes({ [path]: { status: 500, body: {} } }), () => realModel("reg-5"))).data
  assert.equal(d.files, null)
})

test("추론 판정: 등록 행이 없으면 연결 안 됨 · 명세를 읽지 못하면 까닭과 함께 no_contract", async () => {
  assert.deepEqual(await withFetch({}, () => inferenceEntryOf(5)), { state: "no_binding" })
  const noSpec = await withFetch({ "/model-registrations/5": registration() }, () => inferenceEntryOf(5))
  assert.equal(noSpec.state, "no_contract")
  assert.equal(noSpec.source, "engine")
  assert.match(noSpec.detail, /^AI 엔진에서 입력 명세를 읽지 못했다\(응답 404\)\.$/)
  assert.doesNotMatch(noSpec.detail, /not_found|코드/, "엔진 코드는 글에 없다")
  const down = await withFetch({ "/model-registrations/5": registration(), "/model-versions/5/input-contract": "throw" }, () => inferenceEntryOf(5))
  assert.match(down.detail, /연결하지 못함/)
})

test("추론 판정: 명세가 준비 안 됐으면 판 상태에서 까닭을, 입력 칸이 없으면 no_contract", async () => {
  const base = { "/model-registrations/5": registration() }
  const notPrepared = { ...readyContract(), prepared: false, features: null }
  const running = await withFetch({ ...base, "/model-versions/5/input-contract": notPrepared, "/model-versions/5": { prepare: { status: "running" } } }, () => inferenceEntryOf(5))
  assert.equal(running.detail, "모델 올리기가 진행 중이다.")
  const never = await withFetch({ ...base, "/model-versions/5/input-contract": notPrepared, "/model-versions/5": { prepare: null, readiness: null } }, () => inferenceEntryOf(5))
  assert.equal(never.detail, "모델 올리기를 하지 않은 버전입니다.")
  const noFeatures = await withFetch({ ...base, "/model-versions/5/input-contract": { ...readyContract(), features: [] } }, () => inferenceEntryOf(5))
  assert.equal(noFeatures.detail, "AI 엔진 명세에 입력 칸이 없다.")
  const unknown = await withFetch({ ...base, "/model-versions/5/input-contract": { ...readyContract(), modality: "video" } }, () => inferenceEntryOf(5))
  assert.equal(unknown.detail, "아직 지원하지 않는 입력 종류다.")
  assert.deepEqual(await withFetch({ ...base, "/model-versions/5/input-contract": { ...readyContract(), modality: "image", features: null } }, () => inferenceEntryOf(5)), { state: "ready" })
})

// ---- 목록의 추론 가능 판정과 대표 지표 ----
const file = { bucket: "bkt", key: "k/m.zip", file_name: "m.zip", size_bytes: 10 }
const listed = (over = {}) => modelRow({ model_file: file, ...over })
const inferenceOf = async (row) => (await withFetch(listRoutes([row]), () => realCatalog())).data.inference["reg-5"]

test("목록 추론 판정: 짝 · 서빙 ready · 모델 파일 · 입력 칸이 모두 있으면 ready, 상세와 같은 판정", async () => {
  assert.deepEqual(await inferenceOf(listed()), { state: "ready" })
  const detailRoute = detailRoutes({ "/catalog/models/5": modelDetail({ model_file: file }) })
  const d = (await withFetch(detailRoute, () => realModel("reg-5"))).data
  assert.deepEqual(d.inference, await inferenceOf(listed()))
})

test("목록 추론 판정: 서빙 판정이 ready 가 아니면 까닭과 함께 no_contract", async () => {
  const e = await inferenceOf(listed({ serving: { readiness_state: "pending", modality: "tabular", problem_type: null } }))
  assert.deepEqual(e, { state: "no_contract", missing: 1, source: "engine", detail: "AI 엔진이 아직 이 모델의 추론 준비가 끝났다고 알려 주지 않았다." })
  assert.doesNotMatch(e.detail, /pending|ready/, "엔진 판정 낱말은 글에 없다")
  const none = await inferenceOf(listed({ serving: null }))
  assert.equal(none.state, "no_contract")
})

test("목록 추론 판정: 모델 파일이 없으면 ready 서빙이어도 준비 안 됨", async () => {
  const e = await inferenceOf(modelRow({ model_file: null }))
  assert.equal(e.state, "no_contract")
  assert.equal(e.detail, "모델 파일이 없다.")
})

test("목록 추론 판정: 등록된 짝이 없으면 연결 안 됨 — 상세의 등록 행 없음과 같다", async () => {
  assert.deepEqual(await inferenceOf(listed({ pair: null })), { state: "no_binding" })
  const noReg = await withFetch(detailRoutes({ "/catalog/models/5": modelDetail({ pair: null }), "/model-registrations/5": { status: 404, body: {} } }), () => realModel("reg-5"))
  assert.deepEqual(noReg.data.inference, { state: "no_binding" })
})

test("목록 추론 판정: 입력 종류로 가른다 — 정형은 입력 칸이 있어야, 이미지 · 소리는 ready, 모르는 종류는 no_contract", async () => {
  const tabular = (over) => listed({ serving: { readiness_state: "ready", modality: "tabular", problem_type: null }, ...over })
  assert.equal((await inferenceOf(tabular({ input_features: [], input_fields: [] }))).detail, "AI 엔진 명세에 입력 칸이 없다.")
  assert.deepEqual(await inferenceOf(tabular({ input_features: [], input_fields: [{ name: "a", description: null, size: null }] })), { state: "ready" })
  assert.deepEqual(await inferenceOf(listed({ serving: { readiness_state: "ready", modality: "image", problem_type: null }, input_features: [] })), { state: "ready" })
  assert.equal((await inferenceOf(listed({ serving: { readiness_state: "ready", modality: "video", problem_type: null } }))).detail, "아직 지원하지 않는 입력 종류다.")
})

test("목록 추론 판정: 모델마다 서비스를 다시 부르지 않고 줄 번호별로 채운다", async () => {
  const a = listed()
  const b = listed({ ai_model_id: 2, first_version_id: 8, pair: null })
  await withFetch(listRoutes([a, b]), async (f) => {
    const c = (await realCatalog()).data
    assert.deepEqual(c.inference, { "reg-5": { state: "ready" }, "reg-8": { state: "no_binding" } })
    assert.deepEqual(f.calls.map((x) => x.url.replace("http://registry.test", "")).sort(), ["/catalog/datasets?limit=200", "/catalog/models?limit=200", "/catalog/pairs?limit=200"])
  })
})

test("목록 지표: 서비스 지표가 있으면 짝 대표 지표 · 모델 지표에 그 값이 실리고, 없으면 null · 측정 안 됨", async () => {
  const some = (await withFetch(listRoutes([listed({ metrics: { mae: 1.5, r2: 0.25, rmse: 2 } })]), () => realCatalog())).data
  assert.deepEqual(some.pairs[0].metric, { label: "R²", value: "0.250" })
  assert.equal(some.models[0].metricsMeasured, true)
  assert.deepEqual(some.models[0].metrics.map((m) => [m.name, m.value]), [["mae", 1.5], ["r2", 0.25], ["rmse", 2]])
  const none = (await withFetch(listRoutes([listed({ metrics: {} })]), () => realCatalog())).data
  assert.equal(none.pairs[0].metric, null)
  assert.equal(none.models[0].metricsMeasured, false)
})

test("관리 요약: 준비에 실패한 모델과 그 조합은 「검토 대기」 가 아니라 「검증 실패」 로 센다", async () => {
  const models = [
    modelRow({ ai_model_id: 1, serving: null, prep_failed: true }),
    modelRow({ ai_model_id: 2, serving: null }), // 옛 응답 · 아직 준비 중
    modelRow({ ai_model_id: 3, prep_failed: true }), // 쓸 수 있는 명세가 있으면 그것이 먼저
  ]
  const pairs = [1, 2, 3].map((n) => pairLine({ aas_composition_id: n, ai_model_id: n }))
  const routes = { ...listRoutes(models, [], pairs), "/model-registrations": { items: [] } }
  const { rows, error } = await withFetch(routes, () => loadAdminLive())
  assert.equal(error, undefined)
  const expected = ["Validation Failed", "Pending", "Approved"]
  assert.deepEqual(rows.filter((r) => r.type === "AI Model").map((r) => r.status), expected)
  assert.deepEqual(rows.filter((r) => r.type === "AI Asset Pair").map((r) => r.status), expected)
})
