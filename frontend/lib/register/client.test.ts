import { afterEach, describe, expect, it, vi } from "vitest"

import { registerModel, saveDatasetCard, uploadDataset } from "@/lib/register/client"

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
    await registerModel({ ...rest, hubInstanceKey: "501", slots: { datasetTitle: "  베어링 진동 데이터 " } })
    const raw = calls[0].headers["X-Dataset-Title"]
    expect(raw).toMatch(/^[ -~]+$/)
    expect(decodeURIComponent(raw)).toBe("베어링 진동 데이터")
    await registerModel({ ...rest, hubInstanceKey: "501", slots: { datasetTitle: "   " } })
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

describe("saveDatasetCard 데이터셋 글 따로 저장", () => {
  it("같은 출처의 중계로 JSON 몸통만 보내고, 등록 요청(머리글 · 몸통)은 건드리지 않는다", async () => {
    const sent: { url: string; headers: Record<string, string>; body: unknown }[] = []
    vi.stubGlobal("fetch", async (url: string, init: { headers: Record<string, string>; body: unknown }) => {
      sent.push({ url, headers: init.headers, body: init.body })
      return new Response(JSON.stringify({ ai_model_version_id: 17, ai_dataset_id: 9, status: "written" }), { status: 200 })
    })
    const body = { summary: "개요", keywords: ["제조"], visibility: "private" as const }
    const r = await saveDatasetCard(17, body)
    expect(r).toMatchObject({ ok: true, data: { status: "written" } })
    expect(sent[0].url).toBe("/api/model-registrations/17/dataset-card")
    expect(sent[0].headers).toEqual({ "Content-Type": "application/json" })
    expect(JSON.parse(sent[0].body as string)).toEqual(body)

    // 등록 요청의 머리글 이름은 데이터셋 글이 생겨도 그대로다(데이터셋은 제목 하나만 싣는다)
    await registerModel({ hubInstanceKey: "501", modelName: "이름", taskType: "Regression", pythonVersion: "", bundle: new File(["x"], "m.zip"), inferenceFields, slots: { datasetTitle: "제목" } })
    expect(Object.keys(sent[1].headers).sort()).toEqual(["Content-Type", "X-Dataset-Title", "X-File-Name", "X-Hub-Instance-Key", "X-Inference-Fields", "X-Model-Name", "X-Task-Type"])

    // 묶음 파일 이름: 한글을 _ 로 바꾸지 않고 UTF-8 퍼센트 인코딩(0244 바퀴 — 「모델-CatBoost_best.zip」 이 「__-CatBoost_best.zip」 으로 저장되던 것)
    await registerModel({ hubInstanceKey: "501", modelName: "이름", taskType: "Regression", pythonVersion: "", bundle: new File(["x"], "모델-CatBoost_best.zip"), inferenceFields })
    expect(sent[2].headers["X-File-Name"]).toMatch(/^[ -~]+$/)
    expect(decodeURIComponent(sent[2].headers["X-File-Name"])).toBe("모델-CatBoost_best.zip")
  })
})

describe("학습 데이터셋 파일 올리기 · 등록 머리글 셋(0221)", () => {
  it("uploadDataset: 파일 그대로를 /api/dataset-uploads 로 · 이름은 퍼센트 인코딩 · 응답은 화면 꼴로", async () => {
    const sent: { url: string; headers: Record<string, string>; body: unknown }[] = []
    vi.stubGlobal("fetch", async (url: string, init: { headers: Record<string, string>; body: unknown }) => {
      sent.push({ url, headers: init.headers, body: init.body })
      return new Response(JSON.stringify({ sha256: "ab".repeat(32), size_bytes: 3, file_name: "진동.csv", format: "csv", storage_object_id: 7 }), { status: 201 })
    })
    const file = new File(["a,b"], "진동 데이터.csv", { type: "text/csv" })
    const r = await uploadDataset(file)
    expect(sent[0].url).toBe("/api/dataset-uploads")
    expect(sent[0].body).toBe(file)
    expect(Object.keys(sent[0].headers).sort()).toEqual(["Content-Type", "X-File-Name"])
    expect(sent[0].headers["Content-Type"]).toBe("text/csv")
    expect(sent[0].headers["X-File-Name"]).toMatch(/^[ -~]+$/)
    expect(decodeURIComponent(sent[0].headers["X-File-Name"])).toBe("진동 데이터.csv")
    expect(r).toEqual({ ok: true, data: { sha256: "ab".repeat(32), sizeBytes: 3, fileName: "진동.csv", format: "csv", storageObjectId: 7 } })
    // 꼴을 모르는 파일은 octet-stream
    await uploadDataset(new File(["x"], "d.bin"))
    expect(sent[1].headers["Content-Type"]).toBe("application/octet-stream")
  })

  it("uploadDataset: 서비스 오류는 코드 · 글 그대로 돌려준다", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: { code: "dataset.too_large", message: "너무 크다" } }), { status: 413 }))
    expect(await uploadDataset(new File(["x"], "d.csv"))).toEqual({ ok: false, error: { status: 413, code: "dataset.too_large", message: "너무 크다" } })
  })

  it("registerModel: 지문은 그대로 · 세부 유형 · 태스크는 퍼센트 인코딩 · 없으면 머리글 셋이 모두 없다(파일 이름은 싣지 않는다)", async () => {
    const calls = stubFetch()
    await registerModel({ ...rest, hubInstanceKey: "501", datasetSha256: "cd".repeat(32), slots: { datasetDetailType: "시계열 표", datasetTask: " 이상 탐지 " } })
    const h = calls[0].headers
    expect(h["X-Dataset-Sha256"]).toBe("cd".repeat(32))
    expect(decodeURIComponent(h["X-Dataset-Detail-Type"])).toBe("시계열 표")
    expect(decodeURIComponent(h["X-Dataset-Task"])).toBe("이상 탐지")
    expect(h["X-Dataset-Detail-Type"]).toMatch(/^[ -~]+$/)
    expect(h).not.toHaveProperty("X-Dataset-File-Name")
    await registerModel({ ...rest, hubInstanceKey: "501" })
    for (const name of ["X-Dataset-Sha256", "X-Dataset-Detail-Type", "X-Dataset-Task"]) expect(calls[1].headers).not.toHaveProperty(name)
  })
})
