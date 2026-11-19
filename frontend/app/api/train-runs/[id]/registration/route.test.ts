// 이 시험이 못 보는 것: 실제 등록 서비스의 응답 몸통 · 엔진 연결(끝 시험이 본다).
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

const call = (id: string, headers: Record<string, string> = {}) =>
  POST(new Request("http://x/api/train-runs/x/registration", { method: "POST", headers }), {
    params: Promise.resolve({ id }),
  })

test("잘못된 번호는 400 · 이름 · 종류만 넘기고 행위자는 서버값 · 상태 · 몸통 · Retry-After 는 그대로 · 닿지 못하면 503", async () => {
  for (const bad of ["0", "abc", "-1", "1.5"]) {
    const r = await call(bad)
    expect(r.status).toBe(400)
    expect((await r.json()).error.code).toBe("registration.bad_request")
  }
  expect(fetchMock).not.toHaveBeenCalled()

  fetchMock.mockResolvedValue(
    Response.json({ error: { code: "registration.de_unreachable" } }, { status: 503, headers: { "Retry-After": "5" } }),
  )
  const r = await call("9", {
    "X-Model-Name": encodeURIComponent("catboost 학습 9"),
    "X-Task-Type": "Classification",
    "X-Actor-User-Id": "999",
    Cookie: "secret=1",
  })
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe("http://registry.test:8102/train-runs/9/registration")
  expect(init.method).toBe("POST")
  expect(init.body).toBeUndefined()
  const h = new Headers(init.headers)
  expect(h.get("x-model-name")).toBe(encodeURIComponent("catboost 학습 9"))
  expect(h.get("x-task-type")).toBe("Classification")
  expect(h.get("x-actor-user-id")).toBe("42")
  expect(h.get("cookie")).toBeNull()
  expect(r.status).toBe(503)
  expect(r.headers.get("retry-after")).toBe("5")
  expect((await r.json()).error.code).toBe("registration.de_unreachable")

  fetchMock.mockRejectedValue(new TypeError("fetch failed"))
  const down = await call("9")
  expect(down.status).toBe(503)
  expect(down.headers.get("retry-after")).toBe("5")
  expect((await down.json()).error).toMatchObject({ code: "registration.service_unreachable", retryable: true })
})
