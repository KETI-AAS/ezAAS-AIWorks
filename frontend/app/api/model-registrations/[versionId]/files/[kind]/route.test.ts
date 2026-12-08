import { afterEach, beforeEach, expect, test, vi } from "vitest"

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

const call = (versionId: string, kind: string) =>
  GET(new Request(`http://x/api/model-registrations/${versionId}/files/${kind}`), { params: Promise.resolve({ versionId, kind }) })

test("판 번호가 양의 정수가 아니거나 종류가 model · dataset · annotation 이 아니면 400 이고 서비스를 부르지 않는다", async () => {
  for (const [id, kind] of [["0", "model"], ["abc", "model"], ["-1", "dataset"], ["1.5", "model"], ["17", "input"], ["17", ""], ["17", "model/../x"]]) {
    const r = await call(id, kind)
    expect(r.status, `${id}/${kind}`).toBe(400)
    expect((await r.json()).error).toMatchObject({ code: "registration.bad_request", retryable: false })
  }
  expect(fetchMock).not.toHaveBeenCalled()
})

test("맞는 번호 · 종류는 서비스의 같은 경로로 넘기고 파일 머리글 · 오류 몸통을 그대로 돌려준다", async () => {
  fetchMock.mockResolvedValueOnce(new Response("x", { status: 200, headers: { "content-type": "text/csv", "x-content-sha256": "ab".repeat(32) } }))
  const ok = await call("17", "dataset")
  expect(fetchMock.mock.calls[0][0]).toBe("http://registry.test:8102/model-registrations/17/files/dataset")
  expect(ok.status).toBe(200)
  expect(ok.headers.get("x-content-sha256")).toBe("ab".repeat(32))

  fetchMock.mockResolvedValueOnce(Response.json({ error: { code: "registration.not_owner", message: "m", retryable: false } }, { status: 403 }))
  const denied = await call("17", "model")
  expect(fetchMock.mock.calls[1][0]).toBe("http://registry.test:8102/model-registrations/17/files/model")
  expect(denied.status).toBe(403)
  expect((await denied.json()).error.code).toBe("registration.not_owner")
})

test("주석 파일(0258)은 files/annotation 으로 넘기고 형식 · nosniff 머리글을 그대로 돌려준다", async () => {
  fetchMock.mockResolvedValueOnce(
    new Response("x", { status: 200, headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "x-content-type-options": "nosniff" } }),
  )
  const ok = await call("17", "annotation")
  expect(fetchMock.mock.calls[0][0]).toBe("http://registry.test:8102/model-registrations/17/files/annotation")
  expect(ok.status).toBe(200)
  expect(ok.headers.get("content-type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
  expect(ok.headers.get("x-content-type-options")).toBe("nosniff")
})
