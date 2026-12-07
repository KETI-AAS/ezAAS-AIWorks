import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { POST } from "./route"

const fetchMock = vi.fn()

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock)
  vi.stubEnv("REGISTRY_MODEL_REGISTRY_URL", "http://registry.test:8102")
  vi.stubEnv("DE_DEV_ACTOR_USER_ID", "42")
})
afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

test("데이터셋 올리기 중계: content-type · x-file-name 만 넘기고 행위자는 서버값, 본문은 그대로 흘리고 서비스 응답을 돌려준다", async () => {
  fetchMock.mockResolvedValue(Response.json({ sha256: "ab".repeat(32), size_bytes: 3 }, { status: 201 }))
  const res = await POST(
    new Request("http://x/api/dataset-uploads", {
      method: "POST",
      headers: { "Content-Type": "text/csv", "X-File-Name": "%EC%A7%84%EB%8F%99.csv", "X-Actor-User-Id": "999", "X-Dataset-Sha256": "no", Cookie: "s=1" },
      body: "a,b",
    }),
  )
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe("http://registry.test:8102/dataset-uploads")
  const h = init.headers as Headers
  expect(h.get("content-type")).toBe("text/csv")
  expect(h.get("x-file-name")).toBe("%EC%A7%84%EB%8F%99.csv")
  expect(h.get("x-actor-user-id")).toBe("42")
  expect(h.get("x-dataset-sha256")).toBeNull()
  expect(h.get("cookie")).toBeNull()
  expect(init.duplex).toBe("half")
  expect(res.status).toBe(201)
  expect((await res.json()).size_bytes).toBe(3)
})
