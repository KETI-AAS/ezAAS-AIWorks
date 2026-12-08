import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { REQUEST_SLOTS } from "@/lib/register/request-slots"

import { GET, POST } from "./route"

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

test("브라우저의 X-Actor-User-Id 를 버리고 서버값을 붙이며 허용 머리글만 넘긴다", async () => {
  fetchMock.mockResolvedValue(Response.json({ ai_model_id: 1 }, { status: 201 }))
  const req = new Request("http://x/api/model-registrations", {
    method: "POST",
    headers: {
      "Content-Type": "application/zip",
      "X-File-Name": "m.zip",
      "X-Hub-Instance-Key": "inst-1",
      "X-Aasx-Sha256": "ab".repeat(32),
      "X-Model-Name": "name",
      "X-Task-Type": "classification",
      "X-Python-Version": "3.12",
      "X-Inference-Fields": "%7B%22a%22%3A1%7D",
      "X-Dataset-Title": "%EB%B2%A0%EC%96%B4%EB%A7%81",
      "X-Actor-User-Id": "999",
      Cookie: "s=1",
    },
    body: "abc",
  })
  await POST(req)
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe("http://registry.test:8102/model-registrations")
  const h = init.headers as Headers
  expect(h.get("x-actor-user-id")).toBe("42")
  expect(h.get("x-hub-instance-key")).toBe("inst-1")
  expect(h.get("x-aasx-sha256")).toBe("ab".repeat(32))
  expect(h.get("x-model-name")).toBe("name")
  expect(h.get("x-task-type")).toBe("classification")
  expect(h.get("x-python-version")).toBe("3.12")
  expect(h.get("x-inference-fields")).toBe("%7B%22a%22%3A1%7D")
  expect(h.get("x-file-name")).toBe("m.zip")
  expect(h.get("x-dataset-title")).toBe("%EB%B2%A0%EC%96%B4%EB%A7%81")
  expect(h.get("cookie")).toBeNull()
  expect(init.duplex).toBe("half")
})

test("2 단계 칸이 싣는 머리글은 요청 자리 표(request-slots)에서 나온 것 전부 서비스로 넘긴다(0225)", async () => {
  fetchMock.mockResolvedValue(Response.json({ ai_model_id: 1 }, { status: 201 }))
  const sent = Object.fromEntries(Object.values(REQUEST_SLOTS).map((s) => [s.header, "v"]))
  await POST(new Request("http://x/api/model-registrations", { method: "POST", headers: { ...sent, "X-Dataset-Sha256": "ab".repeat(32) }, body: "abc" }))
  const h = fetchMock.mock.calls[0][1].headers as Headers
  for (const s of Object.values(REQUEST_SLOTS)) expect(h.get(s.header.toLowerCase()), s.header).toBe("v")
  expect(h.get("x-dataset-sha256")).toBe("ab".repeat(32))
})

test("서비스의 상태와 본문을 그대로 돌려준다", async () => {
  fetchMock.mockResolvedValue(
    Response.json({ error: { code: "registration.nameplate_missing", message: "m", retryable: false } }, { status: 422 }),
  )
  const res = await POST(new Request("http://x/api/model-registrations", { method: "POST", body: "a" }))
  expect(res.status).toBe(422)
  expect((await res.json()).error.code).toBe("registration.nameplate_missing")
})

test("서비스에 닿지 못하면 503 registration.service_unreachable 과 Retry-After", async () => {
  fetchMock.mockRejectedValue(new TypeError("fetch failed"))
  const res = await POST(new Request("http://x/api/model-registrations", { method: "POST", body: "a" }))
  expect(res.status).toBe(503)
  expect(res.headers.get("retry-after")).toBe("5")
  expect((await res.json()).error).toMatchObject({ code: "registration.service_unreachable", retryable: true })
})

test("목록 읽기(GET): limit 만 서비스로 넘기고 서버값 사용자 머리글을 붙이며 본문을 그대로 돌려준다", async () => {
  fetchMock.mockResolvedValue(Response.json({ items: [{ ai_model_version_id: 3 }] }, { status: 200 }))
  const res = await GET(new Request("http://x/api/model-registrations?limit=200&x=1", { headers: { "X-Actor-User-Id": "999", Cookie: "s=1" } }))
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe("http://registry.test:8102/model-registrations?limit=200")
  expect(init.method).toBe("GET")
  expect((init.headers as Headers).get("x-actor-user-id")).toBe("42")
  expect((init.headers as Headers).get("cookie")).toBeNull()
  expect(res.status).toBe(200)
  expect((await res.json()).items[0].ai_model_version_id).toBe(3)
})

test("목록 읽기(GET): 서비스에 닿지 못하면 503", async () => {
  fetchMock.mockRejectedValue(new TypeError("fetch failed"))
  const res = await GET(new Request("http://x/api/model-registrations"))
  expect(res.status).toBe(503)
})

test("등록 중계는 데이터셋 지문 · 세부 유형 머리글을 더 넘기고, 적용 과제 머리글은 넘기지 않는다(0221 · 0256)", async () => {
  fetchMock.mockResolvedValue(Response.json({ ai_model_id: 1 }, { status: 201 }))
  await POST(
    new Request("http://x/api/model-registrations", {
      method: "POST",
      headers: { "X-Dataset-Sha256": "cd".repeat(32), "X-Dataset-Detail-Type": "%ED%91%9C", "X-Dataset-Task": "%EC%B6%94%EC%A0%95", "X-Dataset-File-Name": "x.csv" },
      body: "abc",
    }),
  )
  const h = fetchMock.mock.calls[0][1].headers as Headers
  expect(h.get("x-dataset-sha256")).toBe("cd".repeat(32))
  expect(h.get("x-dataset-detail-type")).toBe("%ED%91%9C")
  expect(h.get("x-dataset-task")).toBeNull()
  expect(h.get("x-dataset-file-name")).toBeNull()
})
