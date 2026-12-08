import { describe, expect, it } from "vitest"

import { CLASS_VALUES_REASON, INFERENCE_GAP_REASON, OUTPUT_NAMES_REASON } from "@/lib/aas/ai-submodel"
import { HUB_REGISTER_REASON } from "@/lib/register/hub-view"
import { modelAssetOptions } from "@/components/register/step2/form-options"
import { DATASET_FILE_REASON, datasetStepComplete, INITIAL_MODEL_ASSET_TYPE, isRegistrableAsset, NOT_HUB_REASON, registerGate, SAMPLE_REASON, toRegisterInput, ZIP_ASSET_TYPES } from "@/lib/register/old-flow"

const ok = { source: "hub" as const, hubKey: "501", assetType: "package", assetLabel: "모델 패키지", fileName: "m.zip", datasetFileName: "data.csv", title: "모델", task: "Classification", inference: { modality: "tabular", outputTarget: "label", outputNames: ["label"], problem: "classification", classValues: ["O", "P"] } }

describe("옛 등록 「등록」 켜는 조건", () => {
  it("허브 키가 있고 .zip 유형 · .zip 파일 · 제목 · Task 가 있으면 켠다", () => {
    expect(registerGate(ok)).toEqual({ ok: true })
    // 학습 데이터셋 파일은 필수(0221 · 0224): 이름이 없거나 비면 막고 까닭을 말한다
    expect(registerGate({ ...ok, datasetFileName: null })).toEqual({ ok: false, reason: DATASET_FILE_REASON })
    expect(registerGate({ ...ok, datasetFileName: "  " })).toEqual({ ok: false, reason: DATASET_FILE_REASON })
    for (const t of ZIP_ASSET_TYPES) expect(registerGate({ ...ok, assetType: t }).ok, t).toBe(true)
  })

  it("견본이면 켜지 않고 까닭을 말한다(허브 키가 있어도 같다)", () => {
    expect(SAMPLE_REASON).toBe("예시 자료는 등록할 수 없습니다 — AAS 허브에서 AAS 를 골라 주세요.")
    expect(registerGate({ ...ok, source: "sample" })).toEqual({ ok: false, reason: SAMPLE_REASON })
  })

  it("허브가 아닌 길은 켜지 않고 Hub 목록에서 고르라고 말한다", () => {
    expect(NOT_HUB_REASON).toBe("AAS 허브에서 AAS 를 골라야 등록할 수 있습니다.")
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
    expect(INFERENCE_GAP_REASON).toBe("추론에 필요한 칸(모달리티 · 타깃 열 · 출력 이름 · 문제 유형, 분류면 라벨)을 채워야 등록할 수 있습니다.")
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
    expect(CLASS_VALUES_REASON).toBe("분류 값은 ; 로 나눈 값이어야 합니다(값마다 64자 이하 · 서로 다르게).")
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
    expect(body).not.toHaveProperty("slots")
    const titled = toRegisterInput({ hubInstanceKey: "501", title: "이름", task: "Classification", pythonVersion: "3.12", bundle, inferenceFields, slots: { datasetTitle: "2단계 제목" } })
    expect(titled.slots?.datasetTitle).toBe("2단계 제목")
  })
})

describe("2 단계 두 칸의 처음 모양", () => {
  it("모델 자산 유형의 처음 값은 등록할 수 있는 유형이라 처음부터 「등록」 이 유형 때문에 막히지 않는다", () => {
    expect((ZIP_ASSET_TYPES as readonly string[]).includes(INITIAL_MODEL_ASSET_TYPE)).toBe(true)
    expect(registerGate({ ...ok, assetType: INITIAL_MODEL_ASSET_TYPE })).toEqual({ ok: true })
  })

  it("고르기 목록이 끄는 유형은 등록 문이 막는 유형과 같다(목록 여덟 중 셋만 켜짐)", () => {
    expect(modelAssetOptions.filter((o) => isRegistrableAsset(o.value)).map((o) => o.value)).toEqual(["adapter", "graph", "package"])
    for (const o of modelAssetOptions) expect(registerGate({ ...ok, assetType: o.value }).ok, o.value).toBe(isRegistrableAsset(o.value))
  })

  const filled = { title: "제목", detailType: "공정 데이터", task: "Classification", visibility: "공개", summary: "개요", keywords: "e2e" }

  it("데이터셋 파일이 없어도(선택 · 참고용) 나머지 칸이 차면 「다음」 이 열린다", () => {
    expect(datasetStepComplete(filled)).toBe(true)
  })

  it("파일이 아닌 칸이 하나라도 비면 여전히 닫힌다", () => {
    for (const key of Object.keys(filled) as (keyof typeof filled)[]) expect(datasetStepComplete({ ...filled, [key]: "" }), key).toBe(false)
  })
})

describe("등록 문: 학습 데이터셋 파일 필수(0221)", () => {
  // 0224 가 datasetFileName 을 필수 형(string | null)으로 좁혀, 칸을 넘기지 않은(undefined) 옛 부름은 타입에서 막힌다
  it("파일 이름이 null · 빈 글 · 공백이면 막고 까닭을 말하며, 이름이 있으면 막지 않는다", () => {
    expect(DATASET_FILE_REASON).toBe("학습 데이터셋 파일을 올려야 등록할 수 있습니다.")
    for (const none of [null, "", "  "]) expect(registerGate({ ...ok, datasetFileName: none })).toEqual({ ok: false, reason: DATASET_FILE_REASON })
    expect(registerGate({ ...ok, datasetFileName: "진동.csv" })).toEqual({ ok: true })
    expect(registerGate(ok)).toEqual({ ok: true })
  })
})
