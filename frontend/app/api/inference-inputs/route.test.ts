import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { POST } from "./route"

const fetchMock = vi.fn()

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock)
  vi.stubEnv("REGISTRY_INPUTS_URL", "http://inputs.test:8101")
  vi.stubEnv("DE_DEV_ACTOR_USER_ID", "42")
})
afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

test("브라우저의 X-Actor-User-Id 를 버리고 서버값을 붙이며 허용 머리글만 넘긴다", async () => {
  fetchMock.mockResolvedValue(Response.json({ storage_object_id: 5 }, { status: 201 }))
  const req = new Request("http://x/api/inference-inputs", {
    method: "POST",
    headers: { "Content-Type": "image/png", "X-File-Name": "a.png", "X-Actor-User-Id": "999", Cookie: "s=1" },
    body: "abc",
  })
  const res = await POST(req)
  expect(res.status).toBe(201)
  expect(await res.json()).toEqual({ storage_object_id: 5 })
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe("http://inputs.test:8101/inference-inputs")
  const h = init.headers as Headers
  expect(h.get("x-actor-user-id")).toBe("42")
  expect(h.get("content-type")).toBe("image/png")
  expect(h.get("x-file-name")).toBe("a.png")
  expect(h.get("cookie")).toBeNull()
})

test("본문을 읽지 않고 스트림 그대로 duplex half 로 넘긴다", async () => {
  fetchMock.mockResolvedValue(Response.json({ storage_object_id: 5 }, { status: 201 }))
  const req = new Request("http://x/api/inference-inputs", { method: "POST", body: "abc" })
  await POST(req)
  const init = fetchMock.mock.calls[0][1]
  expect(init.duplex).toBe("half")
  expect(init.body).toBeInstanceOf(ReadableStream)
  expect(init.body).toBe(req.body)
})

test("서비스에 닿지 못하면 503 input.service_unreachable 과 Retry-After", async () => {
  fetchMock.mockRejectedValue(new TypeError("fetch failed"))
  const res = await POST(new Request("http://x/api/inference-inputs", { method: "POST", body: "a" }))
  expect(res.status).toBe(503)
  expect(res.headers.get("retry-after")).toBe("5")
  expect((await res.json()).error).toMatchObject({ code: "input.service_unreachable", retryable: true })
})

test("서비스의 오류 응답은 상태와 본문을 그대로 돌려준다", async () => {
  fetchMock.mockResolvedValue(
    Response.json({ error: { code: "input.too_large", message: "m", retryable: false } }, { status: 413 }),
  )
  const res = await POST(new Request("http://x/api/inference-inputs", { method: "POST", body: "a" }))
  expect(res.status).toBe(413)
  expect((await res.json()).error.code).toBe("input.too_large")
})
