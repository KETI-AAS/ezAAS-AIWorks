import { describe, expect, it } from "vitest"

import { changedOthers, countLabel, countUnit, countParam } from "./intensity"
import { EMPTY_FORM } from "./form-defaults"
import { paramFields } from "./params"

// 횟수 칸 이름과 세부 설정에서 바꾼 칸 세기를 본다. 못 보는 것: 화면에 놓이는 자리(화면 시험이 본다).
const CAT = paramFields([
  { name: "iterations", type: "int", default: 500, minimum: 1, maximum: 10000 },
  { name: "depth", type: "int", default: 6, minimum: 1, maximum: 16 },
])
const form = (params: Record<string, string>) => ({ ...EMPTY_FORM, params })

describe("하이퍼파라미터 칸", () => {
  it("반복 칸 이름과 글자는 학습 방법을 따른다", () => {
    expect(countParam("catboost")).toBe("iterations")
    for (const a of ["xgboost", "lightgbm", "random_forest"]) expect(countParam(a)).toBe("n_estimators")
    expect(countLabel("catboost")).toBe("반복 횟수 (Iterations)")
    expect(countLabel("xgboost")).toBe("트리 개수 (Estimators)")
    expect([countUnit("catboost"), countUnit("lightgbm")]).toEqual(["회", "개"])
  })

  it("세부 설정에서 바꾼 칸만 센다 — 횟수 칸은 세지 않는다", () => {
    expect(changedOthers(form({ iterations: "800", depth: "6" }), CAT, "catboost")).toBe(0)
    expect(changedOthers(form({ iterations: "500", depth: "6.0" }), CAT, "catboost")).toBe(0)
    expect(changedOthers(form({ iterations: "500", depth: "8" }), CAT, "catboost")).toBe(1)
    expect(changedOthers(form({}), CAT, "catboost")).toBe(0)
  })
})
