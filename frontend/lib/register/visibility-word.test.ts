// registry 0302: 공개 범위 낱말 표 · 등록 요청 머리글 · 중계 통과 · 상세 읽기. 이름은 지어낸 것만 쓴다.
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/registry/relay", () => ({
  relayToRegistry: vi.fn(async () => new Response(null, { status: 201 })),
  relayGetToRegistry: vi.fn(async () => new Response(null, { status: 200 })),
}))

import { POST as relayPost } from "@/app/api/model-registrations/route"
import { registerModel } from "@/lib/register/client"
import type { InferenceFieldsBody } from "@/lib/register/inference-fields"
import { parseVisibility, VISIBILITY_UNKNOWN, visibilityForService, visibilityWord } from "@/lib/register/visibility-word"
import { relayToRegistry } from "@/lib/registry/relay"
import { parseDatasetDetail, parseModelDetail } from "@/lib/registry/catalog-parse"

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("낱말 표", () => {
  it("화면 낱말 → 서비스 낱말, 표 밖은 null", () => {
    expect(visibilityForService("공개")).toBe("public")
    expect(visibilityForService("비공개")).toBe("private")
    for (const x of ["", "Public", "public", "전체", "toString"]) expect(visibilityForService(x)).toBeNull()
  })

  it("서비스 낱말 → 화면 낱말", () => {
    expect(visibilityWord("public")).toBe("공개")
    expect(visibilityWord("private")).toBe("비공개")
  })

  it("값이 없거나 낱말 밖이면 「기록 없음」 — 처음 값 「공개」로 채우지 않는다", () => {
    expect(VISIBILITY_UNKNOWN).toBe("기록 없음")
    expect(visibilityWord(null)).toBe("기록 없음")
    expect(visibilityWord(undefined)).toBe("기록 없음")
    for (const x of [null, undefined, "internal", "Public", 1, {}]) expect(parseVisibility(x)).toBeNull()
  })
})

const fields = {} as InferenceFieldsBody

function captureFetch() {
  const calls: { url: string; headers: Record<string, string> }[] = []
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string> })
    return new Response("{}", { status: 201 })
  }))
  return calls
}

describe("등록 요청 머리글", () => {
  const base = { hubInstanceKey: "7", modelName: "시험 모델 가", taskType: "분류", pythonVersion: "", bundle: new File(["x"], "m.zip"), inferenceFields: fields }

  it("공개 범위를 X-Visibility 로 싣는다", async () => {
    const calls = captureFetch()
    await registerModel({ ...base, visibility: "private" })
    expect(calls[0].url).toBe("/api/model-registrations")
    expect(calls[0].headers["X-Visibility"]).toBe("private")
  })

  it("값이 없으면 머리글을 보내지 않는다(옛 요청과 같음)", async () => {
    const calls = captureFetch()
    await registerModel({ ...base, visibility: null })
    await registerModel(base)
    expect(calls.map((c) => "X-Visibility" in c.headers)).toEqual([false, false])
  })
})

describe("화면 중계", () => {
  it("등록 중계가 x-visibility 를 서비스로 넘긴다(빠지면 조용히 사라진다)", async () => {
    await relayPost(new Request("http://localhost/api/model-registrations", { method: "POST" }))
    const forwarded = vi.mocked(relayToRegistry).mock.calls[0][2] as string[]
    expect(forwarded).toContain("x-visibility")
  })
})

describe("상세 읽기", () => {
  const model = (visibility: unknown) => ({
    ai_model_id: 1, first_version_id: 2, name: "시험 모델 가", version_count: 1, metrics: {}, input_features: [], output_notes: [], tags: [],
    versions: [], pairs: [], visibility,
  })
  const dataset = (visibility: unknown) => ({
    ai_dataset_id: 3, name: "시험 데이터 가", version_count: 1, pair_count: 0, versions: [], pairs: [], visibility,
  })

  it("모델 상세: public · private 는 그대로, 없음 · 낱말 밖은 null", () => {
    expect(parseModelDetail(model("private"))?.visibility).toBe("private")
    expect(parseModelDetail(model(undefined))?.visibility).toBeNull()
    expect(parseModelDetail(model("internal"))?.visibility).toBeNull()
  })

  it("데이터셋 상세: public · private 는 그대로, 없음 · 낱말 밖은 null", () => {
    expect(parseDatasetDetail(dataset("public"))?.visibility).toBe("public")
    expect(parseDatasetDetail(dataset(null))?.visibility).toBeNull()
    expect(parseDatasetDetail(dataset({ value: "public" }))?.visibility).toBeNull()
  })
})
