// 가짜 fetch 로 본 것: 중계가 허용한 쿼리만 넘기고 서버 행위자 값을 붙이는지. 못 보는 것: 진짜 등록 서비스 응답(서비스 시험 · 끝 시험이 본다).
import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { GET as getEnvironment } from "./[instanceKey]/environment/route"
import { GET } from "./route"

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

test("목록: 허용한 쿼리만 넘기고 서버 행위자를 붙이며 브라우저 머리글은 버린다", async () => {
  fetchMock.mockResolvedValue(Response.json({ items: [], total: 0 }))
  const req = new Request("http://x/api/hub-instances?q=robot&limit=5&offset=10&include_deleted=true&evil=1", {
    headers: { "X-Actor-User-Id": "999", Cookie: "s=1" },
  })
  const res = await GET(req)
  expect(res.status).toBe(200)
  const [url, init] = fetchMock.mock.calls[0]
  const u = new URL(url as string)
  expect(u.origin + u.pathname).toBe("http://registry.test:8102/hub-instances")
  expect(Object.fromEntries(u.searchParams)).toEqual({ q: "robot", limit: "5", offset: "10", include_deleted: "true" })
  expect(init.method).toBe("GET")
  const h = init.headers as Headers
  expect(h.get("x-actor-user-id")).toBe("42")
  expect(h.get("cookie")).toBeNull()
})

test("목록: 서비스에 닿지 못하면 503 과 Retry-After", async () => {
  fetchMock.mockRejectedValue(new TypeError("fetch failed"))
  const res = await GET(new Request("http://x/api/hub-instances"))
  expect(res.status).toBe(503)
  expect(res.headers.get("retry-after")).toBe("5")
  expect((await res.json()).error.code).toBe("registration.service_unreachable")
})

test("구조: 키를 서비스 경로에 붙이고 상태 · 본문을 그대로 돌려준다", async () => {
  fetchMock.mockResolvedValue(
    Response.json({ error: { code: "registration.hub_instance_not_found", message: "m", retryable: false } }, { status: 404 }),
  )
  const res = await getEnvironment(new Request("http://x/api/hub-instances/188/environment?q=x"), {
    params: Promise.resolve({ instanceKey: "188" }),
  })
  expect(fetchMock.mock.calls[0][0]).toBe("http://registry.test:8102/hub-instances/188/environment")
  expect(res.status).toBe(404)
  expect((await res.json()).error.code).toBe("registration.hub_instance_not_found")
})

test("구조: 양의 정수가 아닌 키는 서비스를 부르지 않고 400", async () => {
  for (const bad of ["0", "abc", "-1", "1/../2", "01"]) {
    const res = await getEnvironment(new Request("http://x/api/hub-instances/x/environment"), {
      params: Promise.resolve({ instanceKey: bad }),
    })
    expect(res.status).toBe(400)
  }
  expect(fetchMock).not.toHaveBeenCalled()
})

test("구조: include_deleted 만 넘기고 다른 쿼리는 버린다", async () => {
  fetchMock.mockResolvedValue(Response.json({ instance_key: 188 }))
  await getEnvironment(new Request("http://x/api/hub-instances/188/environment?include_deleted=true&q=x"), {
    params: Promise.resolve({ instanceKey: "188" }),
  })
  const u = new URL(fetchMock.mock.calls[0][0] as string)
  expect(Object.fromEntries(u.searchParams)).toEqual({ include_deleted: "true" })
})
