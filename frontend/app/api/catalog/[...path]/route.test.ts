// 가짜 fetch 로 본 것: 허용한 경로 · 쿼리만 넘기고 서버 행위자를 붙이며, 읽기(GET) 말고는 길이 없다. 못 보는 것: 진짜 등록 서비스 응답(서비스 시험 · 끝 시험이 본다).
import { afterEach, beforeEach, expect, test, vi } from "vitest"

import * as route from "./route"

const fetchMock = vi.fn()
const ctx = (...path: string[]) => ({ params: Promise.resolve({ path }) })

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

test("목록 셋과 번호 하나를 서비스 경로에 붙이고 limit 만 넘기며 서버 행위자를 붙인다", async () => {
  fetchMock.mockResolvedValue(Response.json({ items: [] }))
  for (const [path, want] of [
    [["models"], "/catalog/models"],
    [["datasets"], "/catalog/datasets"],
    [["pairs"], "/catalog/pairs"],
    [["models", "55"], "/catalog/models/55"],
  ] as const) {
    const res = await route.GET(new Request("http://x/api/catalog/y?limit=5&evil=1", { headers: { "X-Actor-User-Id": "999" } }), ctx(...path))
    expect(res.status).toBe(200)
    const [url, init] = fetchMock.mock.calls.at(-1)!
    const u = new URL(url as string)
    expect(u.origin + u.pathname).toBe(`http://registry.test:8102${want}`)
    expect(Object.fromEntries(u.searchParams)).toEqual({ limit: "5" })
    expect(init.method).toBe("GET")
    expect((init.headers as Headers).get("x-actor-user-id")).toBe("42")
  }
})

test("허용하지 않은 경로 · 번호는 서비스를 부르지 않고 404", async () => {
  for (const bad of [["x"], ["models", "0"], ["models", "abc"], ["models", "1", "2"], ["models", "01"], ["hub-instances"], []]) {
    expect((await route.GET(new Request("http://x/api/catalog"), ctx(...bad))).status).toBe(404)
  }
  expect(fetchMock).not.toHaveBeenCalled()
})

test("읽기 말고는 길이 없다", () => {
  expect(Object.keys(route).filter((k) => ["POST", "PUT", "PATCH", "DELETE"].includes(k))).toEqual([])
})

test("서비스에 닿지 못하면 503 과 Retry-After", async () => {
  fetchMock.mockRejectedValue(new TypeError("fetch failed"))
  const res = await route.GET(new Request("http://x/api/catalog/models"), ctx("models"))
  expect(res.status).toBe(503)
  expect(res.headers.get("retry-after")).toBe("5")
})
