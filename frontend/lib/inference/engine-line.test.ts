// 못 보는 것: 화면에 어디 · 어떻게 그려지는지(e2e 가 본다). 여기서는 글 만들기만 맞댄다.
import { expect, test } from "vitest"

import { engineLineOf } from "./engine-line"

test("프레임워크 · 알고리즘이 둘 다 있으면 한 줄로 잇는다", () => {
  expect(engineLineOf("CatBoost", "CatBoostClassifier")).toBe("프레임워크 CatBoost · 알고리즘 CatBoostClassifier")
})

test("하나만 있으면 그것만 보인다(비었거나 「—」 는 없는 값)", () => {
  expect(engineLineOf("scikit-learn", null)).toBe("프레임워크 scikit-learn")
  expect(engineLineOf("—", "RandomForestRegressor")).toBe("알고리즘 RandomForestRegressor")
  expect(engineLineOf("  ", "RandomForestRegressor")).toBe("알고리즘 RandomForestRegressor")
})

test("둘 다 없으면 줄을 만들지 않는다", () => {
  expect(engineLineOf(null, null)).toBeNull()
  expect(engineLineOf("—", "")).toBeNull()
})
