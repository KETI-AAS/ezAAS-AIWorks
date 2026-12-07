import { describe, expect, it } from "vitest"

import { applyIntensity, countLabel, countUnit, countParam, intensityOf } from "./intensity"
import { EMPTY_FORM } from "./form-defaults"
import { paramFields } from "./params"

// 반복 칸 되돌리기만 본다. 못 보는 것: 화면 타일이 이 함수를 부르는 흐름(화면 시험이 본다).
const CAT = paramFields([
  { name: "iterations", type: "int", default: 500, minimum: 1, maximum: 10000 },
  { name: "depth", type: "int", default: 6, minimum: 1, maximum: 16 },
])
const form = (params: Record<string, string>) => ({ ...EMPTY_FORM, params })

describe("학습 강도", () => {
  it("반복 칸 이름과 글자는 학습 방법을 따른다", () => {
    expect(countParam("catboost")).toBe("iterations")
    for (const a of ["xgboost", "lightgbm", "random_forest"]) expect(countParam(a)).toBe("n_estimators")
    expect(countLabel("catboost")).toBe("반복 횟수 (Iterations)")
    expect(countLabel("xgboost")).toBe("트리 개수 (Estimators)")
    expect([countUnit("catboost"), countUnit("lightgbm")]).toEqual(["회", "개"])
  })

  it("빠른은 반복 칸만 기본값으로 되돌리고 정밀은 그대로 둔다", () => {
    const f = form({ iterations: "2000", depth: "9" })
    expect(applyIntensity(f, "quick", CAT, "catboost").params).toEqual({ iterations: "500", depth: "9" })
    expect(applyIntensity(f, "precise", CAT, "catboost")).toBe(f)
    expect(f.params.iterations).toBe("2000")
    expect(applyIntensity(f, "quick", CAT, "xgboost")).toBe(f)
  })

  it("모두 기본값이면 빠른, 하나라도 다르면 정밀", () => {
    expect(intensityOf(form({ iterations: "500", depth: "6" }), CAT, "catboost")).toBe("quick")
    expect(intensityOf(form({ iterations: "500.0", depth: "6" }), CAT, "catboost")).toBe("quick")
    expect(intensityOf(form({ iterations: "800", depth: "6" }), CAT, "catboost")).toBe("precise")
    expect(intensityOf(form({ iterations: "500", depth: "8" }), CAT, "catboost")).toBe("precise")
    expect(intensityOf(form({}), CAT, "catboost")).toBe("quick")
    expect(intensityOf(form({ iterations: "abc", depth: "6" }), CAT, "catboost")).toBe("precise")
  })
})
