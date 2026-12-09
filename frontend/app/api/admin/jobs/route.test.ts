import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { GET } from "./route"
import { GET as relayGet, POST as relayPost } from "../../de/[...path]/route"

const fetchMock = vi.fn()

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock)
  vi.stubEnv("DE_API_URL", "http://de.test:8000")
  vi.stubEnv("DE_DEV_ACTOR_USER_ID", "42")
  fetchMock.mockImplementation(async () => Response.json({ items: [], next_before: null }))
})
afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const ctx = (p: string) => ({ params: Promise.resolve({ path: p.split("/") }) })

test("관리자 경로는 질의문을 그대로 넘기고 user_id 를 강제하지 않는다", async () => {
  await GET(new Request("http://x/api/admin/jobs?kind=prep&kind=train&status=queued&user_id=7&limit=20"))
  expect(fetchMock.mock.calls[0][0]).toBe("http://de.test:8000/jobs?kind=prep&kind=train&status=queued&user_id=7&limit=20")
})

test("일반 중계는 jobs 를 열지 않는다: DE 가 권한을 안 보므로 남의 작업이 보이면 안 된다", async () => {
  const res = await relayGet(new Request("http://x/api/de/jobs?user_id=999"), ctx("jobs"))
  expect(res.status).toBe(404)
  expect((await res.json()).error.code).toBe("relay.not_allowed")
  expect(fetchMock).not.toHaveBeenCalled()
})

test("일반 중계는 학습 취소를 연다", async () => {
  const res = await relayPost(new Request("http://x/api/de/train-runs/5/cancel", { method: "POST" }), ctx("train-runs/5/cancel"))
  expect(res.status).toBe(200)
  expect(fetchMock.mock.calls[0][0]).toBe("http://de.test:8000/train-runs/5/cancel")
})

test("DE 에 닿지 못하면 503 이다", async () => {
  fetchMock.mockRejectedValue(new TypeError("fetch failed"))
  const res = await GET(new Request("http://x/api/admin/jobs"))
  expect(res.status).toBe(503)
})

test("관리자 경로도 꾸민 행위자 · 서버 사이 비밀 머리글은 엔진에 가지 않고, 서버 사이 비밀은 엔진에 보내지 않는다(0279)", async () => {
  vi.stubEnv("REGISTRY_RELAY_TOKEN", "fake-relay-token-for-test")
  await GET(new Request("http://x/api/admin/jobs", { headers: { "X-Actor-User-Id": "999", "X-Aiworks-Relay-Token": "guess" } }))
  const sent = fetchMock.mock.calls[0][1].headers as Headers
  expect(sent.get("x-actor-user-id")).toBe("42")
  expect(sent.has("x-aiworks-relay-token")).toBe(false)
})
