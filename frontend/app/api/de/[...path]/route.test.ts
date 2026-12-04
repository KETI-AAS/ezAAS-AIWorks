import { afterEach, beforeEach, expect, test, vi } from "vitest"

import { GET, POST } from "./route"

const fetchMock = vi.fn()

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock)
  vi.stubEnv("DE_API_URL", "http://de.test:8000")
  vi.stubEnv("DE_DEV_ACTOR_USER_ID", "42")
})
afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const ctx = (p: string) => ({ params: Promise.resolve({ path: p.split("/") }) })

test("허용 밖 경로 · 메서드는 relay.not_allowed 404 이고 DE 를 부르지 않는다", async () => {
  for (const [fn, p, m] of [
    [GET, "inference-jobs/abc", "GET"],
    [GET, "inference-jobs/1/cancel", "GET"],
    [GET, "inference-jobs", "GET"],
    [POST, "inference-results/1", "POST"],
    [POST, "model-versions/1/input-contract", "POST"],
    [GET, "model-versions/abc", "GET"],
    [GET, "model-versions/1/predict", "GET"],
    [POST, "model-versions/1/prepare", "POST"],
    [POST, "prep-jobs/5", "POST"],
    [GET, "prep-jobs/x", "GET"],
    [GET, "train-runs/9/artifacts/other", "GET"],
    [POST, "train-runs/9/artifacts/bundle", "POST"],
  ] as const) {
    const res = await fn(new Request(`http://x/api/de/${p}`, { method: m }), ctx(p))
    expect(res.status).toBe(404)
    expect((await res.json()).error).toMatchObject({ code: "relay.not_allowed", retryable: false })
  }
  expect(fetchMock).not.toHaveBeenCalled()
})

test("브라우저의 X-Actor-User-Id 를 버리고 서버값을 붙이며, 허용 머리글만 넘긴다", async () => {
  fetchMock.mockResolvedValue(Response.json({ result_id: 1, predictions: [] }))
  const req = new Request("http://x/api/de/model-versions/1/predict", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Actor-User-Id": "999",
      "X-Trace-Id": "t-1",
      Cookie: "secret=1",
    },
    body: '{"rows":[]}',
  })
  const res = await POST(req, ctx("model-versions/1/predict"))
  expect(res.status).toBe(200)
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe("http://de.test:8000/model-versions/1/predict")
  const h = init.headers as Headers
  expect(h.get("x-actor-user-id")).toBe("42")
  expect(h.get("x-trace-id")).toBeNull() // 옛 이름은 넘기지 않는다. 대신 검사한 X-Request-ID 가 붙는다
  expect(h.get("x-request-id")).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
  expect(h.get("content-type")).toBe("application/json")
  expect(h.get("cookie")).toBeNull()
})

// 가짜 fetch 라 중계가 몸통 바이트와 머리글을 그대로 넘기는 것만 본다(실제 엔진 응답은 끝 시험이 본다).
test("결과 파일 내려받기는 허용되고 몸통 바이트와 해시 · 길이 · 파일 이름 머리글이 그대로 넘어온다", async () => {
  const bytes = new TextEncoder().encode('[{"가":1},2]')
  const headers = {
    "Content-Type": "application/json",
    "Content-Length": String(bytes.length),
    "X-Content-SHA256": "ab".repeat(32),
    "Content-Disposition": 'attachment; filename="inference-result-5.json"',
    "Cache-Control": "no-store",
  }
  fetchMock.mockResolvedValue(new Response(bytes, { status: 200, headers }))
  const res = await GET(new Request("http://x/api/de/inference-results/5/file"), ctx("inference-results/5/file"))
  expect(fetchMock.mock.calls[0][0]).toBe("http://de.test:8000/inference-results/5/file")
  expect(res.status).toBe(200)
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes)
  for (const [k, v] of Object.entries(headers)) expect(res.headers.get(k), k).toBe(v)
})

test("서버값이 없으면 브라우저 값도 붙이지 않는다", async () => {
  vi.stubEnv("DE_DEV_ACTOR_USER_ID", "")
  fetchMock.mockResolvedValue(Response.json({}))
  await GET(new Request("http://x/api/de/healthz", { headers: { "X-Actor-User-Id": "999" } }), ctx("healthz"))
  expect((fetchMock.mock.calls[0][1].headers as Headers).has("x-actor-user-id")).toBe(false)
})

test("SSE 는 본문 스트림 그대로, 상태 · Retry-After 를 넘기고 버퍼 방지 머리글을 붙인다", async () => {
  const body = new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode("event: state\n\n")) })
  fetchMock.mockResolvedValue(
    new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "Retry-After": "3" } }),
  )
  const ac = new AbortController()
  const res = await GET(
    new Request("http://x/api/de/model-versions/1/events", { headers: { "Last-Event-ID": "40" }, signal: ac.signal }),
    ctx("model-versions/1/events"),
  )
  expect(res.body).toBe(body)
  expect(res.headers.get("Cache-Control")).toBe("no-cache, no-transform")
  expect(res.headers.get("X-Accel-Buffering")).toBe("no")
  expect(res.headers.get("Retry-After")).toBe("3")
  const init = fetchMock.mock.calls[0][1]
  expect((init.headers as Headers).get("last-event-id")).toBe("40")
  ac.abort()
  expect((init.signal as AbortSignal).aborted).toBe(true)
})

test("DE 에 닿지 못하면 503 + Retry-After 5 + relay.de_unreachable", async () => {
  fetchMock.mockRejectedValue(new TypeError("fetch failed"))
  const res = await GET(new Request("http://x/api/de/healthz"), ctx("healthz"))
  expect(res.status).toBe(503)
  expect(res.headers.get("Retry-After")).toBe("5")
  expect((await res.json()).error).toMatchObject({ code: "relay.de_unreachable", retryable: true })
})

test("큰 추론 · 이력 경로를 열고, 질의문과 Idempotency-Key 를 DE 로 넘긴다", async () => {
  fetchMock.mockImplementation(async () => Response.json({}))
  for (const [fn, p, m] of [
    [GET, "inference-jobs/1", "GET"],
    [GET, "inference-jobs/1/events", "GET"],
    [GET, "inference-jobs/1/result", "GET"],
    [POST, "inference-jobs/1/cancel", "POST"],
    [POST, "inference-jobs", "POST"],
    [GET, "inference-results/9", "GET"],
    [GET, "model-versions/1/input-contract", "GET"],
    [GET, "prep-jobs/5", "GET"],
    [GET, "prep-jobs/5/events", "GET"],
    [GET, "train-runs/9/artifacts/bundle", "GET"],
    [GET, "train-runs/9/artifacts/aasx", "GET"],
  ] as const) {
    const res = await fn(new Request(`http://x/api/de/${p}`, { method: m }), ctx(p))
    expect(res.status).toBe(200)
  }
  fetchMock.mockClear()
  await GET(
    new Request("http://x/api/de/model-versions/1/inference-results?limit=20&before=71"),
    ctx("model-versions/1/inference-results"),
  )
  expect(fetchMock.mock.calls[0][0]).toBe("http://de.test:8000/model-versions/1/inference-results?limit=20&before=71")
  await POST(
    new Request("http://x/api/de/model-versions/1/predict", { method: "POST", headers: { "Idempotency-Key": "k-1" }, body: "{}" }),
    ctx("model-versions/1/predict"),
  )
  expect((fetchMock.mock.calls[1][1].headers as Headers).get("idempotency-key")).toBe("k-1")
})

const MB = 1024 * 1024

test("Content-Length 가 상한(26 MB)을 넘으면 본문을 읽지 않고 413 request.too_large 로 거절한다", async () => {
  const arrayBuffer = vi.fn(async () => new ArrayBuffer(0))
  const getReader = vi.fn()
  const fake = {
    method: "POST",
    url: "http://x/api/de/model-versions/1/predict",
    headers: new Headers({ "content-length": String(27 * MB) }),
    body: { getReader },
    arrayBuffer,
    signal: new AbortController().signal,
  } as unknown as Request
  const res = await POST(fake, ctx("model-versions/1/predict"))
  expect(res.status).toBe(413)
  expect((await res.json()).error).toMatchObject({ code: "request.too_large", retryable: false })
  expect(getReader).not.toHaveBeenCalled()
  expect(arrayBuffer).not.toHaveBeenCalled()
  expect(fetchMock).not.toHaveBeenCalled()
})

test("Content-Length 가 없어도 읽는 동안 세어 상한을 넘으면 거기서 멈추고 DE 를 부르지 않는다", async () => {
  let pulled = 0
  const chunk = new Uint8Array(MB)
  const stream = new ReadableStream<Uint8Array>({
    pull(c) {
      if (pulled >= 40) return c.close()
      pulled += 1
      c.enqueue(chunk)
    },
  })
  const req = new Request("http://x/api/de/model-versions/1/predict", {
    method: "POST",
    body: stream,
    duplex: "half",
  } as RequestInit)
  expect(req.headers.get("content-length")).toBeNull()
  const res = await POST(req, ctx("model-versions/1/predict"))
  expect(res.status).toBe(413)
  expect((await res.json()).error.code).toBe("request.too_large")
  expect(pulled).toBeLessThan(40)
  expect(fetchMock).not.toHaveBeenCalled()
})

test("상한 안의 본문은 그대로 DE 로 넘어간다", async () => {
  fetchMock.mockResolvedValue(Response.json({}))
  const payload = JSON.stringify({ rows: [{ a: 1 }] })
  const res = await POST(
    new Request("http://x/api/de/model-versions/1/predict", { method: "POST", body: payload }),
    ctx("model-versions/1/predict"),
  )
  expect(res.status).toBe(200)
  const sent = fetchMock.mock.calls[0][1].body as Uint8Array
  expect(new TextDecoder().decode(sent)).toBe(payload)
})

test("학습 일곱 경로는 DE 로 그대로 넘어가고(쿼리 · 본문 · 요청 키 보존), 그 밖의 짝은 막는다", async () => {
  // 못 보는 것: 실제 엔진의 응답 모양(끝 시험이 본다).
  fetchMock.mockImplementation(async () => Response.json({}))
  const pass: [typeof GET, string, string, string?][] = [
    [GET, "train-algorithms", "GET"],
    [GET, "ai-ready-datasets?limit=200", "GET"],
    [GET, "train-runs/9", "GET"],
    [GET, "train-runs/9/events", "GET"],
    [POST, "train-runs", "POST", '{"algorithm":"catboost"}'],
    [GET, "model-versions/17/train-contract", "GET"],
    [GET, "ai-ready-datasets?limit=200&ai_model_version_id=7", "GET"],
  ]
  for (const [fn, p, m, body] of pass) {
    const res = await fn(
      new Request(`http://x/api/de/${p}`, { method: m, body, headers: { "Idempotency-Key": "k-1" } }),
      ctx(p.split("?")[0]),
    )
    expect(res.status).toBe(200)
  }
  expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
    "http://de.test:8000/train-algorithms",
    "http://de.test:8000/ai-ready-datasets?limit=200",
    "http://de.test:8000/train-runs/9",
    "http://de.test:8000/train-runs/9/events",
    "http://de.test:8000/train-runs",
    "http://de.test:8000/model-versions/17/train-contract",
    "http://de.test:8000/ai-ready-datasets?limit=200&ai_model_version_id=7",
  ])
  const last = fetchMock.mock.calls[4][1]
  expect((last.headers as Headers).get("idempotency-key")).toBe("k-1")
  expect(new TextDecoder().decode(last.body)).toBe('{"algorithm":"catboost"}')
  fetchMock.mockClear()
  for (const [fn, p, m] of [
    [POST, "train-algorithms", "POST"],
    [GET, "train-runs", "GET"],
    [POST, "ai-ready-datasets", "POST"],
    [GET, "train-runs/x", "GET"],
  ] as const) {
    const res = await fn(new Request(`http://x/api/de/${p}`, { method: m }), ctx(p))
    expect((await res.json()).error.code).toBe("relay.not_allowed")
  }
  expect(fetchMock).not.toHaveBeenCalled()
})

test("학습 결과 · 내려받기 경로를 넘기고 내려받기 머리글을 그대로 돌려준다", async () => {
  // 못 보는 것: 실제 엔진이 보내는 머리글 · 큰 파일 흘림(끝 시험과 엔진 쪽이 본다).
  const bytes = new Uint8Array([0, 1, 2, 250, 251, 252])
  fetchMock.mockImplementation(async () =>
    new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": "attachment; filename*=UTF-8''%EB%AA%A8%EB%8D%B8.cbm",
        "Content-Length": String(bytes.length),
        "X-Content-Sha256": "ab".repeat(32),
        "X-Train-Validation-Verdict": "below_threshold",
        "X-Produced-Model-Version-Id": "none",
        "X-Model-File-Found-By": "key_rule",
        "Cache-Control": "no-store",
      },
    }),
  )
  const report = await GET(new Request("http://x/api/de/train-runs/9/report"), ctx("train-runs/9/report"))
  expect(report.status).toBe(200)
  const res = await GET(new Request("http://x/api/de/train-runs/9/model-file"), ctx("train-runs/9/model-file"))
  expect(res.status).toBe(200)
  expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
    "http://de.test:8000/train-runs/9/report",
    "http://de.test:8000/train-runs/9/model-file",
  ])
  expect(res.headers.get("content-disposition")).toContain("filename*=UTF-8''")
  expect(res.headers.get("x-content-sha256")).toBe("ab".repeat(32))
  expect(res.headers.get("x-train-validation-verdict")).toBe("below_threshold")
  expect(res.headers.get("x-produced-model-version-id")).toBe("none")
  expect(res.headers.get("x-model-file-found-by")).toBe("key_rule")
  expect(Array.from(new Uint8Array(await res.arrayBuffer()))).toEqual(Array.from(bytes))
})

test("확인 필요 판 승인 · 거절은 POST 로만 허용되고 행위자 머리글을 서버값으로 붙여 본문 그대로 넘긴다", async () => {
  fetchMock.mockImplementation(async () => Response.json({ ai_model_version_id: 17, review: { decision: "approved", by: 42, at: "t", reason: null } }))
  const ok = await POST(
    new Request("http://x/api/de/model-versions/17/review/approve", { method: "POST", headers: { "X-Actor-User-Id": "999" } }),
    ctx("model-versions/17/review/approve"),
  )
  expect(ok.status).toBe(200)
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe("http://de.test:8000/model-versions/17/review/approve")
  expect((init.headers as Headers).get("x-actor-user-id")).toBe("42")

  const rej = await POST(
    new Request("http://x/api/de/model-versions/17/review/reject", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "못 믿는다" }),
    }),
    ctx("model-versions/17/review/reject"),
  )
  expect(rej.status).toBe(200)
  const [rurl, rinit] = fetchMock.mock.calls[1]
  expect(rurl).toBe("http://de.test:8000/model-versions/17/review/reject")
  expect(new TextDecoder().decode(rinit.body as Uint8Array)).toBe('{"reason":"못 믿는다"}')
})

test("승인 · 거절 경로의 GET · 다른 낱말 · 숫자가 아닌 번호는 허용하지 않는다", async () => {
  fetchMock.mockClear()
  for (const [fn, p, m] of [
    [GET, "model-versions/17/review/approve", "GET"],
    [GET, "model-versions/17/review/reject", "GET"],
    [POST, "model-versions/17/review/undo", "POST"],
    [POST, "model-versions/x/review/approve", "POST"],
    [POST, "model-versions/17/review", "POST"],
  ] as const) {
    const res = await fn(new Request(`http://x/api/de/${p}`, { method: m }), ctx(p))
    expect(res.status).toBe(404)
    expect((await res.json()).error.code).toBe("relay.not_allowed")
  }
  expect(fetchMock).not.toHaveBeenCalled()
})

test("질의는 경로마다 화면이 싣는 이름만 · 이름마다 첫 값만 넘기고 그 밖은 버린다", async () => {
  // 근거: 보안 첫 바퀴 Registry 굳히기 — 질의 문자열을 그대로 DE 에 넘겼다.
  fetchMock.mockImplementation(async () => Response.json({}))
  for (const [p, path] of [
    ["model-versions/1/inference-results?limit=20&before=71&user_id=9", "model-versions/1/inference-results"],
    ["ai-ready-datasets?ai_model_version_id=7&limit=200&limit=1&before=x&all=1", "ai-ready-datasets"],
    ["inference-jobs/5?user_id=9", "inference-jobs/5"],
    ["model-versions/1/predict?token=t", "model-versions/1/predict"],
  ] as const) {
    const m = path.endsWith("predict") ? "POST" : "GET"
    await (m === "POST" ? POST : GET)(new Request(`http://x/api/de/${p}`, { method: m, body: m === "POST" ? "{}" : undefined }), ctx(path))
  }
  expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
    "http://de.test:8000/model-versions/1/inference-results?limit=20&before=71",
    "http://de.test:8000/ai-ready-datasets?limit=200&before=x&ai_model_version_id=7",
    "http://de.test:8000/inference-jobs/5",
    "http://de.test:8000/model-versions/1/predict",
  ])
})

test("모든 응답에 nosniff, 내려받기 경로는 엔진이 attachment 를 빠뜨려도 attachment 로 준다", async () => {
  // 근거: 보안 첫 바퀴 Registry 굳히기 — 같은 출처로 내려주는 파일에 nosniff · attachment 가 없었다.
  const answer = (disposition?: string) =>
    new Response("<html>x</html>", {
      status: 200,
      headers: { "Content-Type": "text/html", ...(disposition ? { "Content-Disposition": disposition } : {}) },
    })
  const cases = [
    ["inference-results/3/file", undefined, "attachment"],
    ["train-runs/9/model-file", "inline", "attachment"],
    ["train-runs/9/artifacts/aasx", 'attachment; filename="m.aasx"', 'attachment; filename="m.aasx"'],
    ["train-runs/9/report", undefined, null],
  ] as const
  for (const [p, sent, expected] of cases) {
    fetchMock.mockResolvedValueOnce(answer(sent))
    const res = await GET(new Request(`http://x/api/de/${p}`), ctx(p))
    expect([p, res.headers.get("x-content-type-options"), res.headers.get("content-disposition")]).toEqual([
      p,
      "nosniff",
      expected,
    ])
  }
})

test("학습 · 추론 출력 줄 api 와 줄 흐름은 정한 질의 이름만 넘긴다", async () => {
  fetchMock.mockImplementation(async () => Response.json({ lines: [] }))
  for (const [p, q, want] of [
    ["train-runs/9/logs", "?after=12&limit=2000&x=1", "train-runs/9/logs?after=12&limit=2000"],
    ["train-runs/9/events", "?log=true&log_after=12&x=1", "train-runs/9/events?log=true&log_after=12"],
    ["train-runs/9/events", "", "train-runs/9/events"],
    ["inference-jobs/1/logs", "?after=0&limit=2000&x=1", "inference-jobs/1/logs?after=0&limit=2000"],
    ["inference-jobs/1/events", "?log=true&log_after=3&x=1", "inference-jobs/1/events?log=true&log_after=3"],
    ["inference-jobs/1/events", "?x=1", "inference-jobs/1/events"],
  ] as const) {
    fetchMock.mockClear()
    const res = await GET(new Request(`http://x/api/de/${p}${q}`), ctx(p))
    expect(res.status).toBe(200)
    expect(fetchMock.mock.calls[0][0]).toBe(`http://de.test:8000/${want}`)
  }
})
