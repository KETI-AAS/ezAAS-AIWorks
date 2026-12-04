import { beforeEach, expect, test, vi } from "vitest"

const loadContract = vi.fn()
const loadDevSeed = vi.fn()
const bindingFor = vi.fn()

vi.mock("@/lib/inference/contract-source", () => ({ loadContract: (v: number) => loadContract(v) }))
vi.mock("@/lib/inference/dev-seed-contract", () => ({ loadDevSeedContract: (id: string) => loadDevSeed(id) }))
vi.mock("@/lib/de/bindings", () => ({ bindingFor: (id: string) => bindingFor(id) }))
// 진짜 모델(등록 서비스 읽기 길) · 등록 행: 사람 스택이 같은 PC 에서 돌 수 있어 진짜 호출로 새지 않게 막는다
const listCatalogModels = vi.fn()
const getRegistration = vi.fn()
const getCatalogModel = vi.fn()
vi.mock("@/lib/registry/catalog", () => ({ listCatalogModels: () => listCatalogModels(), getCatalogModel: (v: number) => getCatalogModel(v) }))
vi.mock("@/lib/registry/registrations", () => ({ getRegistration: (v: number) => getRegistration(v) }))

import { models } from "@/lib/registry-data"
import { GET } from "./route"

beforeEach(() => {
  loadContract.mockReset()
  loadDevSeed.mockReset()
  bindingFor.mockReset()
  listCatalogModels.mockReset().mockResolvedValue({ kind: "unreachable" })
  getRegistration.mockReset()
  getCatalogModel.mockReset().mockResolvedValue({ kind: "not_found" })
})

test("계약이 읽히고 연결이 있어야 ready, 아니면 까닭을 준다", async () => {
  const [a, b, c, d] = models.map((x) => x.id)
  loadContract.mockImplementation(async (versionId: number) =>
    versionId === 4
      ? { ok: false, source: "engine", problems: [{ path: "readiness", message: "판정 degraded — 추론은 ready 만 받는다." }] }
      : { ok: true },
  )
  loadDevSeed.mockImplementation(async (id: string) =>
    id === b ? { ok: false, source: "aas", problems: [{}, {}] } : { ok: true },
  )
  bindingFor.mockImplementation((id: string) =>
    id === a ? { versionId: 1, compositionId: 1 } : id === d ? { versionId: 4, compositionId: 1 } : null,
  )
  const res = await GET(new Request("http://x/api/inference-readiness"))
  expect(res.headers.get("cache-control")).toBe("no-store")
  const { models: out } = await res.json()
  expect(out[a]).toEqual({ ready: true, reason: null })
  expect(out[b]).toEqual({ ready: false, reason: "AAS 에 추론 입력 정보가 없습니다 (빠진 항목 2개)" })
  expect(out[c]).toEqual({ ready: false, reason: "AI 엔진에 연결되지 않은 모델입니다" })
  expect(out[d]).toEqual({ ready: false, reason: "AI 엔진 서빙 명세로 추론할 수 없습니다 — 판정 degraded — 추론은 ready 만 받는다." })
  expect(Object.keys(out)).toHaveLength(models.length)
})

test("진짜 모델: 짝이 있으면 등록 행의 판으로 계약을 묻고, 짝이 없으면 묻지 않고 연결 안 됨이다", async () => {
  const real = (first: number, pair: object | null) => ({ first_version_id: first, pair })
  listCatalogModels.mockResolvedValue({ kind: "ok", data: [real(55, { aas_composition_id: 49 }), real(66, { aas_composition_id: 50 }), real(3, null)] })
  getRegistration.mockImplementation(async (v: number) =>
    v === 55 ? { kind: "ok", item: { ai_model_version_id: 55 } } : { kind: "not_found" },
  )
  bindingFor.mockReturnValue(null)
  loadDevSeed.mockResolvedValue({ ok: true })
  loadContract.mockResolvedValue({ ok: true })
  const { models: out } = await (await GET(new Request("http://x/api/inference-readiness"))).json()
  expect(out["reg-55"]).toEqual({ ready: true, reason: null })
  expect(loadContract).toHaveBeenCalledWith(55)
  expect(out["reg-66"]).toEqual({ ready: false, reason: "AI 엔진에 연결되지 않은 모델입니다" }) // 등록 행이 없다
  expect(out["reg-3"]).toEqual({ ready: false, reason: "AI 엔진에 연결되지 않은 모델입니다" })
  expect(getRegistration).not.toHaveBeenCalledWith(3) // 짝 없는 모델은 등록 서비스를 부르지 않는다
  expect(Object.keys(out)).toHaveLength(models.length + 3)
})

test("등록 행 없는 이미지 판은 목록에 짝이 있으면 계약을 묻고 ready", async () => {
  listCatalogModels.mockResolvedValue({ kind: "ok", data: [{ first_version_id: 41, pair: { aas_composition_id: 39 } }] })
  getRegistration.mockResolvedValue({ kind: "not_found" })
  getCatalogModel.mockResolvedValue({ kind: "ok", data: { name: "n", pair: { aas_composition_id: 39 }, serving: { modality: "image" } } })
  bindingFor.mockReturnValue(null)
  loadDevSeed.mockResolvedValue({ ok: true })
  loadContract.mockResolvedValue({ ok: true })
  const { models: out } = await (await GET(new Request("http://x/api/inference-readiness"))).json()
  expect(out["reg-41"]).toEqual({ ready: true, reason: null })
  expect(loadContract).toHaveBeenCalledWith(41)
})

test("등록 서비스에 닿지 못해도 견본 모델의 답은 그대로 온다", async () => {
  bindingFor.mockReturnValue(null)
  loadDevSeed.mockResolvedValue({ ok: true })
  const { models: out } = await (await GET(new Request("http://x/api/inference-readiness"))).json()
  expect(Object.keys(out)).toHaveLength(models.length)
})
