import { afterEach, expect, test, vi } from "vitest"

import { getModelVersion, modelEventsUrl, predict, submitInferenceJob } from "./client"

afterEach(() => vi.unstubAllGlobals())

function stubFetch(res: Response | Error) {
  const fn = vi.fn(async () => {
    if (res instanceof Error) throw res
    return res
  })
  vi.stubGlobal("fetch", fn)
  return fn
}

test("성공은 ok 로, /api/de 만 부른다", async () => {
  const fn = stubFetch(Response.json({ result_id: 9, predictions: [1] }))
  const r = await predict(17, 3, [{ a: 1 }])
  expect(r).toEqual({ kind: "ok", status: 200, data: { result_id: 9, predictions: [1] } })
  const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
  expect(url).toBe("/api/de/model-versions/17/predict")
  expect(JSON.parse(init.body as string)).toEqual({ aas_composition_id: 3, rows: [{ a: 1 }] })
  expect(modelEventsUrl(17)).toBe("/api/de/model-versions/17/events")
})

test("503 은 대기: Retry-After 초, 없거나 숫자가 아니면 5초", async () => {
  const err = { error: { code: "inference.model_waking", message: "x", retryable: true } }
  stubFetch(Response.json(err, { status: 503, headers: { "Retry-After": "12" } }))
  expect(await getModelVersion(1)).toMatchObject({ kind: "wait", retryAfterSeconds: 12, code: "inference.model_waking" })
  stubFetch(Response.json(err, { status: 503, headers: { "Retry-After": "soon" } }))
  expect(await getModelVersion(1)).toMatchObject({ kind: "wait", retryAfterSeconds: 5 })
  stubFetch(Response.json(err, { status: 503 }))
  expect(await getModelVersion(1)).toMatchObject({ kind: "wait", retryAfterSeconds: 5 })
})

test("실패는 code · 한국어 문구 · retryable · 상태, 모르는 코드는 상태별 문구", async () => {
  stubFetch(Response.json({ error: { code: "model_version.not_found", message: "m", retryable: false } }, { status: 404 }))
  expect(await getModelVersion(9)).toMatchObject({
    kind: "error",
    status: 404,
    code: "model_version.not_found",
    retryable: false,
    message: expect.stringContaining("모델 버전"),
  })
  stubFetch(new Response("boom", { status: 500 }))
  expect(await getModelVersion(9)).toMatchObject({ kind: "error", status: 500, code: "http.500", message: "서버 안에서 오류가 났다." })
})

test("submitInferenceJob 은 /api/de/inference-jobs 에 칸 넷과 Idempotency-Key 를 싣는다", async () => {
  const fn = stubFetch(Response.json({ job_id: 12, kind: "inference", status: "queued" }, { status: 202 }))
  const r = await submitInferenceJob(17, 3, 88, 5000, "k-1")
  expect(r).toMatchObject({ kind: "ok", status: 202, data: { job_id: 12 } })
  const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
  expect(url).toBe("/api/de/inference-jobs")
  expect(init.method).toBe("POST")
  expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe("k-1")
  expect(JSON.parse(init.body as string)).toEqual({
    ai_model_version_id: 17,
    aas_composition_id: 3,
    input_storage_object_id: 88,
    input_row_count: 5000,
  })
})
