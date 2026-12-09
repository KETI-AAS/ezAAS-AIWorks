// 가짜 fetch 로 본 것: 응답 꼴 확인(줄 하나라도 틀리면 error)과 not_found · unreachable 구분 · 머리글. 못 보는 것: 진짜 서비스 응답(서비스 시험 · 끝 시험이 본다).
import { afterEach, expect, test, vi } from "vitest"

import { getCatalogCounts, getCatalogDataset, getCatalogModel, getCatalogPair, listCatalogDatasets, listCatalogModels, listCatalogPairs } from "./catalog"
import { datasetItem, modelItem, pairLine } from "./catalog-fixtures"

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

test("목록 셋: ok · 닿지 못함 · 응답 오류 · 꼴 틀림을 가르고 머리글 · no-store 를 쓴다", async () => {
  vi.stubEnv("REGISTRY_MODEL_REGISTRY_URL", "http://reg.test")
  vi.stubEnv("DE_DEV_ACTOR_USER_ID", "42")
  const f = vi.fn()
  vi.stubGlobal("fetch", f)

  f.mockReturnValueOnce(json(200, { items: [modelItem()] }))
  const ok = await listCatalogModels()
  expect(ok.kind === "ok" && ok.data[0].first_version_id).toBe(55)
  const [url, init] = f.mock.calls[0]
  expect(url).toBe("http://reg.test/catalog/models?limit=200")
  expect(init.cache).toBe("no-store")
  expect(init.headers["x-actor-user-id"]).toBe("42")

  f.mockReturnValueOnce(json(200, { items: [datasetItem()] }))
  expect(await listCatalogDatasets()).toMatchObject({ kind: "ok" })
  f.mockReturnValueOnce(json(200, { items: [pairLine()] }))
  expect(await listCatalogPairs()).toMatchObject({ kind: "ok" })

  f.mockRejectedValueOnce(new Error("ECONNREFUSED"))
  expect(await listCatalogModels()).toEqual({ kind: "unreachable" })
  f.mockReturnValueOnce(json(503, { error: { code: "registration.db_unavailable", message: "x" } }))
  expect(await listCatalogModels()).toMatchObject({ kind: "error", code: "registration.db_unavailable" })
  f.mockReturnValueOnce(json(200, { items: [{ ...modelItem(), first_version_id: "x" }] }))
  expect(await listCatalogModels()).toMatchObject({ kind: "error", code: "catalog.bad_shape" })
  f.mockReturnValueOnce(json(200, { nope: 1 }))
  expect(await listCatalogDatasets()).toMatchObject({ kind: "error", code: "catalog.bad_shape" })
})

test("찾는 글은 q 로 그대로 서비스에 보내고, 줄 수는 세 수가 모두 있어야 받는다", async () => {
  vi.stubEnv("REGISTRY_MODEL_REGISTRY_URL", "http://reg.test")
  const f = vi.fn()
  vi.stubGlobal("fetch", f)

  f.mockReturnValueOnce(json(200, { items: [] }))
  await listCatalogModels("진동 & 50%")
  expect(f.mock.calls[0][0]).toBe(`http://reg.test/catalog/models?limit=200&q=${encodeURIComponent("진동 & 50%")}`)
  f.mockReturnValueOnce(json(200, { items: [] }))
  await listCatalogDatasets("spindle")
  expect(f.mock.calls[1][0]).toBe("http://reg.test/catalog/datasets?limit=200&q=spindle")

  f.mockReturnValueOnce(json(200, { models: 3, datasets: 2, pairs: 0 }))
  expect(await getCatalogCounts()).toEqual({ kind: "ok", data: { models: 3, datasets: 2, pairs: 0 } })
  expect(f.mock.calls[2][0]).toBe("http://reg.test/catalog/counts")
  f.mockReturnValueOnce(json(200, { models: 3, datasets: 2 }))
  expect(await getCatalogCounts()).toMatchObject({ kind: "error", code: "catalog.bad_shape" })
})

test("상세 셋: 번호를 경로에 붙이고 404 는 not_found, 판 · 짝 목록이 없으면 꼴 틀림", async () => {
  vi.stubEnv("REGISTRY_MODEL_REGISTRY_URL", "http://reg.test")
  const f = vi.fn()
  vi.stubGlobal("fetch", f)

  const detail = { ...modelItem(), environment: { submodels: [] }, versions: [], pairs: [pairLine()] }
  f.mockReturnValueOnce(json(200, detail))
  const m = await getCatalogModel(55)
  expect(f.mock.calls[0][0]).toBe("http://reg.test/catalog/models/55")
  expect(m.kind === "ok" && m.data.pairs[0].aas_composition_id).toBe(49)

  f.mockReturnValueOnce(json(404, { error: { code: "registration.not_found" } }))
  expect(await getCatalogDataset(9)).toEqual({ kind: "not_found" })
  f.mockReturnValueOnce(json(200, { ...datasetItem(), environment: null, versions: [{ aid_version_id: 3, version: "1.0", created_at: null, records: 10, columns: 2 }], pairs: [] }))
  expect(await getCatalogDataset(4)).toMatchObject({ kind: "ok" })
  f.mockReturnValueOnce(json(200, { ...pairLine(), environment: null, model: null, dataset: null }))
  expect(await getCatalogPair(49)).toMatchObject({ kind: "ok", data: { model: null, dataset: null } })
  f.mockReturnValueOnce(json(200, { ...modelItem() })) // versions · pairs 없음
  expect(await getCatalogModel(55)).toMatchObject({ kind: "error", code: "catalog.bad_shape" })
  f.mockReturnValueOnce(json(200, { ...pairLine(), environment: null, model: { nope: 1 }, dataset: null }))
  expect(await getCatalogPair(49)).toMatchObject({ kind: "error", code: "catalog.bad_shape" })
})
