import { beforeEach, expect, test, vi } from "vitest"

const loadContract = vi.fn()
const bindingFor = vi.fn()

vi.mock("@/lib/inference/contract-source", () => ({ loadContract: (id: string) => loadContract(id) }))
vi.mock("@/lib/de/bindings", () => ({ bindingFor: (id: string) => bindingFor(id) }))

import { models } from "@/lib/registry-data"
import { GET } from "./route"

beforeEach(() => {
  loadContract.mockReset()
  bindingFor.mockReset()
})

test("계약이 읽히고 연결이 있어야 ready, 아니면 까닭을 준다", async () => {
  const [a, b, c] = models.map((x) => x.id)
  loadContract.mockImplementation(async (id: string) =>
    id === b ? { ok: false, problems: [{}, {}] } : { ok: true },
  )
  bindingFor.mockImplementation((id: string) => (id === a ? { versionId: 1, compositionId: 1 } : null))
  const res = await GET()
  expect(res.headers.get("cache-control")).toBe("no-store")
  const { models: out } = await res.json()
  expect(out[a]).toEqual({ ready: true, reason: null })
  expect(out[b]).toEqual({ ready: false, reason: "AAS 에 추론 입력 정보가 없습니다 (빠진 항목 2개)" })
  expect(out[c]).toEqual({ ready: false, reason: "DE 에 연결되지 않은 모델입니다" })
  expect(Object.keys(out)).toHaveLength(models.length)
})
