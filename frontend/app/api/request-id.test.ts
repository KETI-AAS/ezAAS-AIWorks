import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { formatLine } from "@/lib/log"
import { parseRequestId } from "@/lib/request-id"

import { GET as relayGet, POST as relayPost } from "./de/[...path]/route"
import { POST as registerPost } from "./model-registrations/route"

const fetchMock = vi.fn()
const stdout = vi.spyOn(process.stdout, "write")

const LB = String.fromCharCode(10, 0x2028, 0x85)
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const ctx = (p: string) => ({ params: Promise.resolve({ path: p.split("/") }) })
const sentHeaders = (i = 0) => fetchMock.mock.calls[i][1].headers as Headers

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock)
  vi.stubEnv("DE_API_URL", "http://de.test:8000")
  vi.stubEnv("REGISTRY_MODEL_REGISTRY_URL", "http://registry.test:8102")
  vi.stubEnv("DE_DEV_ACTOR_USER_ID", "42")
  fetchMock.mockImplementation(async () => Response.json({}))
  stdout.mockImplementation(() => true)
})
afterEach(() => {
  fetchMock.mockReset()
  stdout.mockReset()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

test("머리글이 없으면 새 UUID 를 엔진 · 등록 서비스로 보내고, 화면 응답 머리글이 같은 값이다", async () => {
  const res = await relayGet(new Request("http://x/api/de/model-versions/1"), ctx("model-versions/1"))
  const id = sentHeaders().get("x-request-id")
  expect(id).toMatch(UUID)
  expect(res.headers.get("x-request-id")).toBe(id)

  const reg = await registerPost(new Request("http://x/api/model-registrations", { method: "POST", body: "a" }))
  const regId = sentHeaders(1).get("x-request-id")
  expect(regId).toMatch(UUID)
  expect(regId).not.toBe(id)
  expect(reg.headers.get("x-request-id")).toBe(regId)
})

test("맞는 UUID 는 소문자로 그대로, 틀린 값은 버리고 새로 만들며, 브라우저의 x-trace-id 는 넘기지 않는다", async () => {
  const upper = "3F2504E0-4F89-41D3-9A0C-0305E82C3301"
  const ok = await relayPost(
    new Request("http://x/api/de/model-versions/1/wake", {
      method: "POST",
      headers: { "X-Request-ID": upper, "X-Trace-Id": "11111111-1111-4111-8111-111111111111" },
    }),
    ctx("model-versions/1/wake"),
  )
  expect(sentHeaders().get("x-request-id")).toBe(upper.toLowerCase())
  expect(ok.headers.get("x-request-id")).toBe(upper.toLowerCase())
  expect(sentHeaders().has("x-trace-id")).toBe(false)

  // 줄바꿈 든 값은 Request 머리글로는 만들 수 없어 검사 함수로 본다.
  const bad = [
    "3f2504e0-4f89-41d3-9a0c-0305e82c3301\r\nX-Evil: 1",
    "3f2504e0-4f89-41d3-9a0c-0305e82c33011", // 37자
    "3f2504e0-4f89-41d3-9a0c-0305e82c330", // 35자
    "{3f2504e0-4f89-41d3-9a0c-0305e82c3301}",
    "아무 글",
    "",
  ]
  for (const v of bad) expect(parseRequestId(v), v).toBeNull()
  expect(parseRequestId(upper)).toBe(upper.toLowerCase())

  for (const [i, v] of ["3f2504e0-4f89-41d3-9a0c-0305e82c33011", "not-a-uuid"].entries()) {
    const res = await relayGet(
      new Request("http://x/api/de/healthz", { headers: { "X-Request-ID": v } }),
      ctx("healthz"),
    )
    const sent = sentHeaders(i + 1).get("x-request-id")
    expect(sent).toMatch(UUID)
    expect(sent).not.toBe(v)
    expect(res.headers.get("x-request-id")).toBe(sent)
  }
})

test("proxy_done 은 JSON 한 줄 · 여덟 키 순서이고 질의 문자열 · 몸의 표식 값 · 경로의 번호가 없다", async () => {
  const marker = "SECRET-MARKER-7731"
  await relayPost(
    new Request(`http://x/api/de/model-versions/17/predict?token=${marker}`, {
      method: "POST",
      headers: { "X-File-Name": `${marker}.csv`, "Content-Type": "application/json" },
      body: JSON.stringify({ rows: [{ a: marker }] }),
    }),
    ctx("model-versions/17/predict"),
  )
  const lines = stdout.mock.calls.map((c) => String(c[0]))
  expect(lines).toHaveLength(1)
  const raw = lines[0]
  expect(raw.endsWith("\n")).toBe(true)
  expect(raw.slice(0, -1)).not.toContain("\n")
  const rec = JSON.parse(raw)
  expect(Object.keys(rec)).toEqual(["ts", "level", "service", "logger", "trace_id", "job", "event", "msg"])
  expect(rec).toMatchObject({ level: "INFO", service: "screen", job: "-", event: "proxy_done" })
  expect(rec.ts).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
  expect(rec.trace_id).toMatch(UUID)
  expect(rec.msg).toMatch(/^proxy_done route=\/api\/de\/model-versions\/:id\/predict status=200 ms=\d+$/)
  for (const leaked of [marker, "token", "rows", ".csv"]) expect(raw, leaked).not.toContain(leaked)

  // 메시지의 줄바꿈 · 줄 경계 글자는 JSON 이 이스케이프해 한 줄을 지키고, 예외가 있을 때만 exc 가 맨 끝에 붙는다.
  const odd = formatLine("ERROR", { logger: "screen.x", msg: "a"+LB+"b", exc: "TypeError" })
  for (const ch of LB + String.fromCharCode(13)) expect(odd.slice(0, -1)).not.toContain(ch)
  expect(Object.keys(JSON.parse(odd)).at(-1)).toBe("exc")
})
