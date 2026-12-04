import { afterEach, expect, test, vi } from "vitest"

import { loadEstimateText } from "./use-train-estimate"

afterEach(() => vi.unstubAllGlobals())

const row = (over: Record<string, unknown>) => ({
  job_id: 1, kind: "train", status: "succeeded", processed: null, total: null, cancel_requested: false, error: null,
  created_at: null, started_at: "2026-12-01T10:00:00Z", finished_at: "2026-12-01T10:03:00Z", queue_position: null,
  user_id: null, ai_model_version_id: 7, ...over,
})

// 가짜 fetch 로 잡 목록 한 번만 본다. 못 보는 것: 실제 엔진이 주는 목록의 크기 · 순서.
test("같은 판의 지난 성공 학습이 있으면 걸린 시간 글, 요청은 학습 · 성공 · 200 줄 한 번", async () => {
  const fn = vi.fn(async () => Response.json({ items: [row({ job_id: 4 }), row({ job_id: 9, ai_model_version_id: 8 })], next_before: null }))
  vi.stubGlobal("fetch", fn)
  expect(await loadEstimateText(7)).toBe("약 3분")
  expect(fn).toHaveBeenCalledTimes(1)
  const [url] = fn.mock.calls[0] as unknown as [string]
  expect(url).toBe("/api/admin/jobs?kind=train&status=succeeded&limit=200")
})

test("목록을 못 읽거나 지난 학습이 없으면 null", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down") }))
  expect(await loadEstimateText(7)).toBeNull()
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ items: [row({ ai_model_version_id: 8 })], next_before: null })))
  expect(await loadEstimateText(7)).toBeNull()
})
