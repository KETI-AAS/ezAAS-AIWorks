import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { relayDownload } from "./relay"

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

test("relayDownload: 서버값 행위자로 GET 하고, 브라우저로는 머리글 넷만 넘기며 본문은 흘려 보낸다", async () => {
  fetchMock.mockResolvedValue(
    new Response("zipbytes", {
      status: 200,
      headers: {
        "content-type": "application/zip",
        "content-disposition": "attachment; filename*=UTF-8''%EB%AA%A8%EB%8D%B8.zip",
        "content-length": "8",
        "x-content-sha256": "ab".repeat(32),
        "set-cookie": "s=1",
        "x-internal-trace": "secret",
        etag: "abc",
      },
    }),
  )
  const res = await relayDownload(
    new Request("http://x/api/model-registrations/5/files/model", { headers: { "X-Actor-User-Id": "999", Cookie: "s=1" } }),
    "/model-registrations/5/files/model",
  )
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe("http://registry.test:8102/model-registrations/5/files/model")
  expect(init.method).toBe("GET")
  const sent = init.headers as Headers
  expect(sent.get("x-actor-user-id")).toBe("42")
  expect(sent.get("cookie")).toBeNull()

  expect(res.status).toBe(200)
  expect(res.headers.get("content-type")).toBe("application/zip")
  expect(res.headers.get("content-disposition")).toBe("attachment; filename*=UTF-8''%EB%AA%A8%EB%8D%B8.zip")
  expect(res.headers.get("content-length")).toBe("8")
  expect(res.headers.get("x-content-sha256")).toBe("ab".repeat(32))
  for (const name of ["set-cookie", "x-internal-trace", "etag"]) expect(res.headers.get(name), name).toBeNull()
  expect(await res.text()).toBe("zipbytes")
})

test("relayDownload: 서비스 오류는 상태와 오류 몸통 그대로, 닿지 못하면 503 service_unreachable", async () => {
  fetchMock.mockResolvedValue(Response.json({ error: { code: "registration.no_dataset_file", message: "m", retryable: false } }, { status: 404 }))
  const r = await relayDownload(new Request("http://x/a"), "/model-registrations/5/files/dataset")
  expect(r.status).toBe(404)
  expect((await r.json()).error.code).toBe("registration.no_dataset_file")

  fetchMock.mockRejectedValue(new TypeError("fetch failed"))
  const down = await relayDownload(new Request("http://x/a"), "/model-registrations/5/files/dataset")
  expect(down.status).toBe(503)
  expect((await down.json()).error).toMatchObject({ code: "registration.service_unreachable", retryable: true })
})
