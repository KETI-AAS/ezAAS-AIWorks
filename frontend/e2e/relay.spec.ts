import http from "node:http"

import { expect, test } from "@playwright/test"

// 실제 DE(8000)와 개발 서버(3000)를 쓴다. wake · sleep · predict 는 부르지 않는다.
const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000"

test("healthz 가 200", async ({ request }) => {
  const res = await request.get("/api/de/healthz")
  expect(res.status()).toBe(200)
  expect(await res.json()).toEqual({ status: "ok" })
})

test("없는 모델은 DE 오류 모양 그대로 404 model_version.not_found", async ({ request }) => {
  const res = await request.get("/api/de/model-versions/999999")
  expect(res.status()).toBe(404)
  const body = await res.json()
  expect(body.error).toMatchObject({ code: "model_version.not_found", retryable: false })
})

test("허용 밖 경로는 relay.not_allowed 404", async ({ request }) => {
  const res = await request.get("/api/de/inference-jobs/abc")
  expect(res.status()).toBe(404)
  expect((await res.json()).error.code).toBe("relay.not_allowed")
})

test("허용 목록은 메서드도 본다: healthz 에 POST 는 relay.not_allowed", async ({ request }) => {
  // X-Actor-User-Id 를 버리는 것은 DE 상태를 바꾸는 호출이 있어야 실제로 볼 수 있어 단위 시험에서만 본다.
  const res = await request.post("/api/de/healthz", { headers: { "X-Actor-User-Id": "999" } })
  expect(res.status()).toBe(404)
  expect((await res.json()).error.code).toBe("relay.not_allowed")
})

test("SSE 가 모이지 않고 첫 조각이 2초 안에 온다", async () => {
  const url = new URL(`${BASE}/api/de/model-versions/1/events`)
  const started = Date.now()
  const result = await new Promise<{ firstMs: number; status: number; type: string; open: boolean; chunk: string }>(
    (resolve, reject) => {
      const req = http.get(url, (res) => {
        res.once("data", (buf: Buffer) => {
          const firstMs = Date.now() - started
          const open = !res.complete
          resolve({
            firstMs,
            status: res.statusCode ?? 0,
            type: String(res.headers["content-type"]),
            open,
            chunk: buf.toString().slice(0, 80),
          })
          req.destroy()
        })
      })
      req.on("error", (e) => {
        if ((e as NodeJS.ErrnoException).code !== "ECONNRESET") reject(e)
      })
      setTimeout(() => {
        req.destroy()
        reject(new Error("첫 조각이 2초 안에 오지 않았다"))
      }, 2000)
    },
  )
  console.log("SSE first chunk ms:", result.firstMs, JSON.stringify(result))
  expect(result.status).toBe(200)
  expect(result.type).toContain("text/event-stream")
  expect(result.open).toBe(true)
  expect(result.firstMs).toBeLessThan(2000)
})
