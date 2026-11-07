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

const call = (versionId: string, headers: Record<string, string> = {}) =>
  POST(new Request("http://x/api/model-registrations/x/prepare", { method: "POST", headers }), {
    params: Promise.resolve({ versionId }),
  })

test("번호가 양의 정수가 아니면 400 이고 서비스를 부르지 않으며, 맞으면 서버값 사용자로 넘기고 상태 · 본문 · Retry-After 를 그대로 준다", async () => {
  for (const bad of ["0", "abc", "-1", "1.5"]) {
    const r = await call(bad)
    expect(r.status).toBe(400)
    expect((await r.json()).error.code).toBe("registration.bad_request")
  }
  expect(fetchMock).not.toHaveBeenCalled()

  fetchMock.mockResolvedValue(
    Response.json({ error: { code: "registration.de_unreachable" } }, { status: 503, headers: { "Retry-After": "5" } }),
  )
  const r = await call("17", { "X-Actor-User-Id": "999" })
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe("http://registry.test:8102/model-registrations/17/prepare")
  expect(new Headers(init.headers).get("x-actor-user-id")).toBe("42")
  expect(r.status).toBe(503)
  expect(r.headers.get("retry-after")).toBe("5")
  expect((await r.json()).error.code).toBe("registration.de_unreachable")
})

test("등록 서비스에 닿지 못하면 503 service_unreachable 이고 다시 시도할 수 있다", async () => {
  fetchMock.mockRejectedValue(new TypeError("fetch failed"))
  const r = await call("17")
  expect(r.status).toBe(503)
  expect(r.headers.get("retry-after")).toBe("5")
  const body = await r.json()
  expect(body.error).toMatchObject({ code: "registration.service_unreachable", retryable: true })
})
