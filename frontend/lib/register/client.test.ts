import { afterEach, describe, expect, it, vi } from "vitest"

import { registerModel } from "@/lib/register/client"

// 가짜로 본 것: fetch 를 가로채 보내는 머리글만 본다. 서비스 · Hub 는 부르지 않는다.
function stubFetch() {
  const calls: { url: string; headers: Record<string, string> }[] = []
  vi.stubGlobal("fetch", async (url: string, init: { headers: Record<string, string> }) => {
    calls.push({ url, headers: init.headers })
    return new Response("{}", { status: 201 })
  })
  return calls
}

afterEach(() => vi.unstubAllGlobals())

const bundle = new File(["x"], "m.zip")
const inferenceFields = {
  modality: { value: "tabular", source: "aas" as const },
  output_target: { value: "라벨", source: "screen" as const },
  output_dimensions: { value: ["label", "prob_P"], source: "screen" as const },
  problem: { value: "classification", source: "aas" as const },
  class_values: { value: ["O", "P"], source: "screen" as const },
}
const rest = { modelName: "이름", taskType: "Classification", pythonVersion: "", bundle, inferenceFields }

describe("registerModel AASX 출처 머리글", () => {
  it("허브 인스턴스는 X-Hub-Instance-Key 만 보낸다", async () => {
    const calls = stubFetch()
    await registerModel({ ...rest, hubInstanceKey: "501" })
    expect(calls[0].url).toBe("/api/model-registrations")
    expect(calls[0].headers["X-Hub-Instance-Key"]).toBe("501")
    expect(calls[0].headers).not.toHaveProperty("X-Aasx-Sha256")
  })

  it("추론 세 칸은 JSON 을 URL 인코딩한 X-Inference-Fields 한 줄로 간다(한글도 머리글에 안전)", async () => {
    const calls = stubFetch()
    await registerModel({ ...rest, hubInstanceKey: "501" })
    const raw = calls[0].headers["X-Inference-Fields"]
    expect(raw).toMatch(/^[ -~]+$/)
    expect(JSON.parse(decodeURIComponent(raw))).toEqual(inferenceFields)
  })
})
