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

const call = (versionId: string, body: string, headers: Record<string, string> = {}) =>
  POST(new Request("http://x/api/model-registrations/x/dataset-card", { method: "POST", body, headers }), {
    params: Promise.resolve({ versionId }),
  })

test("번호가 양의 정수가 아니면 400 이고 서비스를 부르지 않으며, 맞으면 본문 그대로 서버값 사용자로 넘기고 상태 · 본문을 그대로 준다", async () => {
  for (const bad of ["0", "abc", "-1"]) expect((await call(bad, "{}")).status).toBe(400)
  expect(fetchMock).not.toHaveBeenCalled()

  const body = JSON.stringify({ summary: "개요", keywords: ["제조"], visibility: "private" })
  fetchMock.mockResolvedValue(Response.json({ error: { code: "registration.not_owner" } }, { status: 403 }))
  const r = await call("17", body, { "X-Actor-User-Id": "999" })
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe("http://registry.test:8102/model-registrations/17/dataset-card")
  expect(init.body).toBe(body)
  expect(new Headers(init.headers).get("x-actor-user-id")).toBe("42") // 요청이 준 사용자는 쓰지 않는다
  expect(r.status).toBe(403)
  expect((await r.json()).error.code).toBe("registration.not_owner")

  fetchMock.mockRejectedValue(new TypeError("fetch failed"))
  const down = await call("17", body)
  expect(down.status).toBe(503)
  expect((await down.json()).error).toMatchObject({ code: "registration.service_unreachable", retryable: true })
})
