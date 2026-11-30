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

  it("2단계 데이터셋 제목은 UTF-8 퍼센트 인코딩한 X-Dataset-Title 로 · 비었으면 머리글이 없다(0172 ①)", async () => {
    const calls = stubFetch()
    await registerModel({ ...rest, hubInstanceKey: "501", datasetTitle: "  베어링 진동 데이터 " })
    const raw = calls[0].headers["X-Dataset-Title"]
    expect(raw).toMatch(/^[ -~]+$/)
    expect(decodeURIComponent(raw)).toBe("베어링 진동 데이터")
    await registerModel({ ...rest, hubInstanceKey: "501", datasetTitle: "   " })
    await registerModel({ ...rest, hubInstanceKey: "501" })
    expect(calls[1].headers).not.toHaveProperty("X-Dataset-Title")
    expect(calls[2].headers).not.toHaveProperty("X-Dataset-Title")
  })
})

describe("registerModel 오류 몸통", () => {
  it("서비스가 준 코드 · 글 · 밑 까닭(reason)을 그대로 넘긴다 — 화면은 글과 코드만 보인다", async () => {
    vi.stubGlobal("fetch", async () =>
      new Response(
        JSON.stringify({ error: { code: "registration.hub_attachments_failed", message: "Hub 에서 첨부 파일을 받지 못했습니다 · 잠시 뒤 다시 해 주세요", retryable: false, reason: "hub_login_failed" } }),
        { status: 502 },
      ),
    )
    const r = await registerModel({ ...rest, hubInstanceKey: "501" })
    expect(r).toEqual({
      ok: false,
      error: { status: 502, code: "registration.hub_attachments_failed", message: "Hub 에서 첨부 파일을 받지 못했습니다 · 잠시 뒤 다시 해 주세요", reason: "hub_login_failed" },
    })
  })

  it("reason 이 없는 오류는 옛 꼴 그대로(reason 칸 없음)", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: { code: "registration.too_large", message: "너무 크다" } }), { status: 413 }))
    const r = await registerModel({ ...rest, hubInstanceKey: "501" })
    expect(r).toEqual({ ok: false, error: { status: 413, code: "registration.too_large", message: "너무 크다" } })
  })
})
