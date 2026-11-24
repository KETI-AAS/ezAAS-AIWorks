import { describe, expect, it } from "vitest"

import { CLASS_VALUES_REASON, INFERENCE_GAP_REASON, OUTPUT_NAMES_REASON } from "@/lib/aas/ai-submodel"
import { HUB_REGISTER_REASON } from "@/lib/register/hub-view"
import { NOT_HUB_REASON, registerGate, SAMPLE_REASON, toRegisterInput, ZIP_ASSET_TYPES } from "@/lib/register/old-flow"

const ok = { source: "hub" as const, hubKey: "501", assetType: "package", assetLabel: "모델 패키지", fileName: "m.zip", title: "모델", task: "Classification", inference: { modality: "tabular", outputTarget: "label", outputNames: ["label"], problem: "classification", classValues: ["O", "P"] } }

describe("옛 등록 「등록」 켜는 조건", () => {
  it("허브 키가 있고 .zip 유형 · .zip 파일 · 제목 · Task 가 있으면 켠다", () => {
    expect(registerGate(ok)).toEqual({ ok: true })
    for (const t of ZIP_ASSET_TYPES) expect(registerGate({ ...ok, assetType: t }).ok, t).toBe(true)
  })

  it("견본이면 켜지 않고 까닭을 말한다(허브 키가 있어도 같다)", () => {
    expect(SAMPLE_REASON).toBe("견본은 등록할 수 없음 — Hub 목록에서 AAS 를 고르세요.")
    expect(registerGate({ ...ok, source: "sample" })).toEqual({ ok: false, reason: SAMPLE_REASON })
  })

  it("허브가 아닌 길은 켜지 않고 Hub 목록에서 고르라고 말한다", () => {
    expect(NOT_HUB_REASON).toBe("Hub 목록에서 AAS 를 골라야 등록할 수 있습니다.")
    expect(registerGate({ ...ok, source: null })).toEqual({ ok: false, reason: NOT_HUB_REASON })
  })

  it("허브인데 키가 없거나 비면 같은 글로 막고, 503 전용 글(HUB_REGISTER_REASON)은 쓰지 않는다", () => {
    expect(registerGate({ ...ok, hubKey: null })).toEqual({ ok: false, reason: NOT_HUB_REASON })
    expect(registerGate({ ...ok, hubKey: "" })).toEqual({ ok: false, reason: NOT_HUB_REASON })
    expect(registerGate({ ...ok, hubKey: undefined })).toEqual({ ok: false, reason: NOT_HUB_REASON })
    expect(NOT_HUB_REASON).not.toBe(HUB_REGISTER_REASON)
  })

  it(".zip 을 못 받는 유형은 켜지 않고 유형 이름을 까닭에 적는다", () => {
    const g = registerGate({ ...ok, assetType: "weights", assetLabel: "가중치" })
    expect(g.ok).toBe(false)
    expect(g.ok === false && g.reason).toContain("가중치")
  })

  it(".zip 이 아닌 파일 · 빈 제목 · 빈 Task 는 켜지 않는다", () => {
    expect(registerGate({ ...ok, fileName: null }).ok).toBe(false)
    expect(registerGate({ ...ok, fileName: "m.tar" }).ok).toBe(false)
    expect(registerGate({ ...ok, title: "  " }).ok).toBe(false)
    expect(registerGate({ ...ok, task: "" }).ok).toBe(false)
  })

  it("추론 세 칸 중 하나라도 비면 켜지지 않고 같은 까닭을 말한다(앞선 검사 뒤에 본다)", () => {
    expect(INFERENCE_GAP_REASON).toBe("추론에 필요한 칸(입력 종류 · 출력 대상 · 출력 이름 · 문제 종류, 분류면 클래스 값)을 채워야 등록할 수 있습니다.")
    const empty = ok.inference
    for (const inference of [{ ...empty, modality: "" }, { ...empty, outputTarget: "  " }, { ...empty, outputNames: [] }, { ...empty, problem: "" }, { ...empty, classValues: [] }]) {
      expect(registerGate({ ...ok, inference })).toEqual({ ok: false, reason: INFERENCE_GAP_REASON })
    }
    expect(registerGate({ ...ok, inference: { ...ok.inference, modality: "", outputTarget: "", outputNames: [] }, title: "" })).toMatchObject({ ok: false, reason: expect.stringContaining("모델 제목") })
  })

  it("출력 이름이 서비스 규칙을 어기면(쌍점 · 겹침) 같은 문으로 막는다", () => {
    const base = ok.inference
    expect(registerGate({ ...ok, inference: { ...base, outputNames: ["a:b"] } })).toEqual({ ok: false, reason: OUTPUT_NAMES_REASON })
    expect(registerGate({ ...ok, inference: { ...base, outputNames: ["a", "a"] } })).toEqual({ ok: false, reason: OUTPUT_NAMES_REASON })
  })

  it("회귀는 클래스 값 없이 켜지고, 분류의 클래스 값이 규칙을 어기면 막는다", () => {
    expect(CLASS_VALUES_REASON).toBe("클래스 값은 ; 로 나눈 값이어야 합니다(값마다 64자 이하 · 겹치지 않게).")
    expect(registerGate({ ...ok, inference: { ...ok.inference, problem: "regression", classValues: [] } })).toEqual({ ok: true })
    expect(registerGate({ ...ok, inference: { ...ok.inference, classValues: ["O", "O"] } })).toEqual({ ok: false, reason: CLASS_VALUES_REASON })
  })

  it("허브 인스턴스 키 · 추론 세 칸이 요청 몸통에 간다(AASX sha256 은 없다)", () => {
    const bundle = new File(["x"], "m.zip")
    const inferenceFields = {
      modality: { value: "tabular", source: "aas" as const },
      output_target: { value: "label", source: "screen" as const },
      output_dimensions: { value: ["label", "prob_P"], source: "screen" as const },
      problem: { value: "classification", source: "aas" as const },
      class_values: { value: ["O", "P"], source: "screen" as const },
    }
    const body = toRegisterInput({ hubInstanceKey: "501", title: "이름", task: "Classification", pythonVersion: "3.12", bundle, inferenceFields })
    expect(body).toEqual({ hubInstanceKey: "501", modelName: "이름", taskType: "Classification", pythonVersion: "3.12", bundle, inferenceFields })
    expect(body).not.toHaveProperty("aasxSha256")
  })
})
