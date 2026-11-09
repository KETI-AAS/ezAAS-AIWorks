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

test("머리글을 고르고 서버값 행위자를 붙여 본문을 흘리며, 위쪽 상태를 그대로 돌려준다", async () => {
  fetchMock.mockResolvedValue(
    Response.json({ error: { code: "registration.dataset_missing", message: "m", retryable: false } }, { status: 422 }),
  )
  const res = await POST(
    new Request("http://x/api/aasx-uploads", {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-File-Name": "a.aasx",
        "X-Actor-User-Id": "999",
        "X-Model-Name": "drop",
        Cookie: "s=1",
      },
      body: "abc",
    }),
  )
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe("http://registry.test:8102/aasx-uploads")
  const h = init.headers as Headers
  expect(h.get("x-actor-user-id")).toBe("42")
  expect(h.get("x-file-name")).toBe("a.aasx")
  expect(h.get("x-model-name")).toBeNull()
  expect(h.get("cookie")).toBeNull()
  expect(init.duplex).toBe("half")
  expect(init.body).toBeTruthy()
  expect(res.status).toBe(422)
  expect((await res.json()).error.code).toBe("registration.dataset_missing")
})

test("서비스에 닿지 못하면 503 registration.service_unreachable 과 Retry-After", async () => {
  fetchMock.mockRejectedValue(new TypeError("fetch failed"))
  const res = await POST(new Request("http://x/api/aasx-uploads", { method: "POST", body: "a" }))
  expect(res.status).toBe(503)
  expect(res.headers.get("retry-after")).toBe("5")
  expect((await res.json()).error).toMatchObject({ code: "registration.service_unreachable", retryable: true })
})
