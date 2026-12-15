// 엔진 중계 — 학습 출력 줄 api 를 통과시키고 질의(after · limit · log · log_after)를 그대로 넘긴다(registry 0275).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { GET, POST } from "@/app/api/deploy-engine/[...path]/route"
import { getTrainRunLogs, trainRunLogEventsUrl } from "@/lib/deploy-engine/client"

const relay = (handler: typeof GET, method: string, url: string) => {
  const path = new URL(url, "http://screen").pathname.replace("/api/deploy-engine/", "").split("/")
  return handler(new Request(new URL(url, "http://screen"), { method }), { params: Promise.resolve({ path }) })
}

// 중계가 엔진에 보낸 주소를 모은다.
function engine() {
  const sent: string[] = []
  vi.stubGlobal("fetch", async (url: string) => {
    sent.push(String(url))
    return Response.json({})
  })
  return sent
}

beforeEach(() => {
  vi.stubEnv("DEPLOY_ENGINE_URL", "http://engine")
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe("학습 출력 줄 중계", () => {
  it("줄 api 를 질의째 엔진에 넘긴다", async () => {
    const sent = engine()
    const r = await relay(GET, "GET", "/api/deploy-engine/train-runs/5/logs?after=12&limit=2000")
    expect(r.status).toBe(200)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toBe("http://engine/train-runs/5/logs?after=12&limit=2000")
  })

  it("줄 흐름(events 의 log · log_after)도 질의째 넘긴다", async () => {
    const sent = engine()
    await relay(GET, "GET", trainRunLogEventsUrl(5, 12))
    expect(sent[0]).toBe("http://engine/train-runs/5/events?log=true&log_after=12")
  })

  it("화면이 부르는 주소가 허용 목록 안이다", async () => {
    const asked: string[] = []
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(String(url))
      return Response.json({ lines: [] })
    })
    await getTrainRunLogs(5, 0)
    expect(asked).toEqual(["/api/deploy-engine/train-runs/5/logs?after=0&limit=2000"])
    const sent = engine()
    expect((await relay(GET, "GET", asked[0])).status).toBe(200)
    expect(sent).toHaveLength(1)
  })

  it("엔진에 없는 길과 다른 방식은 막는다", async () => {
    const sent = engine()
    expect((await relay(GET, "GET", "/api/deploy-engine/jobs/5/logs")).status).toBe(404)
    expect((await relay(POST, "POST", "/api/deploy-engine/train-runs/5/logs")).status).toBe(404)
    expect(sent).toEqual([])
  })
})
