// 못 보는 것: 가짜 fetch 라 중계 · 엔진 쪽 응답은 보지 않는다. 여기서는 부르는 주소 모양만 본다(중계 허용은 route.test.ts).
import { afterEach, expect, test, vi } from "vitest"

import { getInferenceJobLogs, getTrainRunLogs, inferenceJobLogEventsUrl, trainRunLogEventsUrl } from "./client"

afterEach(() => vi.unstubAllGlobals())

test("추론 잡 기록 줄은 학습과 같은 꼴의 주소를 부른다", async () => {
  const fn = vi.fn(async () => Response.json({ lines: [], scope: "request_tagged" }))
  vi.stubGlobal("fetch", fn)
  const r = await getInferenceJobLogs(12, 40)
  expect(r).toMatchObject({ kind: "ok", data: { scope: "request_tagged" } })
  expect((fn.mock.calls[0] as unknown as [string])[0]).toBe("/api/de/inference-jobs/12/logs?after=40&limit=2000")
  expect(inferenceJobLogEventsUrl(12, 40)).toBe("/api/de/inference-jobs/12/events?log=true&log_after=40")
  // 학습 쪽 주소는 그대로.
  expect(trainRunLogEventsUrl(9, 3)).toBe("/api/de/train-runs/9/events?log=true&log_after=3")
  await getTrainRunLogs(9, 0)
  expect((fn.mock.calls[1] as unknown as [string])[0]).toBe("/api/de/train-runs/9/logs?after=0&limit=2000")
})
