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
const rest = { modelName: "이름", taskType: "Classification", pythonVersion: "", bundle }

describe("registerModel AASX 출처 머리글", () => {
  it("올린 AASX 는 X-Aasx-Sha256 만 보낸다", async () => {
    const calls = stubFetch()
    await registerModel({ ...rest, aasxSha256: "ab".repeat(32) })
    expect(calls[0].headers["X-Aasx-Sha256"]).toBe("ab".repeat(32))
    expect(calls[0].headers).not.toHaveProperty("X-Hub-Instance-Key")
  })

  it("허브 인스턴스는 X-Hub-Instance-Key 만 보낸다", async () => {
    const calls = stubFetch()
    await registerModel({ ...rest, hubInstanceKey: "501" })
    expect(calls[0].url).toBe("/api/model-registrations")
    expect(calls[0].headers["X-Hub-Instance-Key"]).toBe("501")
    expect(calls[0].headers).not.toHaveProperty("X-Aasx-Sha256")
  })
})
