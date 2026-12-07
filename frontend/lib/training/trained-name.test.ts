import { describe, expect, it } from "vitest"

import { modelNameOfVersion, trainedName } from "./trained-name"

describe("학습 결과 모델 이름", () => {
  it("「원래 모델 이름 · 학습 작업 번호」", () => {
    expect(trainedName("  설비 고장 예측 ", 60)).toBe("설비 고장 예측 · 학습 60")
  })

  it("학습으로 만든 모델을 다시 학습하면 꼬리를 바꿔 단다", () => {
    expect(trainedName("설비 고장 예측 · 학습 60", 61)).toBe("설비 고장 예측 · 학습 61")
  })

  it("사람이 붙인 다른 꼬리는 그대로 둔다", () => {
    expect(trainedName("야간 학습 3", 61)).toBe("야간 학습 3 · 학습 61")
  })

  it("255자를 넘으면 원래 이름 쪽을 줄이고 꼬리는 남긴다", () => {
    const name = trainedName("가".repeat(300), 60)
    expect(name).toHaveLength(255)
    expect(name.endsWith(" · 학습 60")).toBe(true)
  })

  const body = { items: [{ ai_model_version_id: 3, later_versions: [7, 9], name: "A 모델" }, { ai_model_version_id: 4, name: "B 모델" }] }

  it.each([
    [3, "A 모델"],
    [9, "A 모델"],
    [4, "B 모델"],
    [5, null],
  ])("판 %i 의 모델 이름은 %s", (version, want) => {
    expect(modelNameOfVersion(body, version)).toBe(want)
  })

  it("목록 꼴이 아니면 null", () => {
    expect(modelNameOfVersion(null, 3)).toBeNull()
    expect(modelNameOfVersion({ error: {} }, 3)).toBeNull()
  })
})
