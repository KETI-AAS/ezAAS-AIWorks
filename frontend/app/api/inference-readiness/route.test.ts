import { beforeEach, expect, test, vi } from "vitest"

const loadContract = vi.fn()
const loadDevSeed = vi.fn()
const bindingFor = vi.fn()

vi.mock("@/lib/inference/contract-source", () => ({ loadContract: (v: number) => loadContract(v) }))
vi.mock("@/lib/inference/dev-seed-contract", () => ({ loadDevSeedContract: (id: string) => loadDevSeed(id) }))
vi.mock("@/lib/de/bindings", () => ({ bindingFor: (id: string) => bindingFor(id) }))

import { models } from "@/lib/registry-data"
import { GET } from "./route"

beforeEach(() => {
  loadContract.mockReset()
  loadDevSeed.mockReset()
  bindingFor.mockReset()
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
  expect(out[c]).toEqual({ ready: false, reason: "DE 에 연결되지 않은 모델입니다" })
  expect(out[d]).toEqual({ ready: false, reason: "엔진 서빙 명세로 추론할 수 없습니다 — 판정 degraded — 추론은 ready 만 받는다." })
  expect(Object.keys(out)).toHaveLength(models.length)
})
