import { expect, test } from "vitest"

import { fittedName, modelSize } from "./image-fit"

test("크기는 양의 정수 둘일 때만 — 없음 · 동적(-1 · null) · 개수가 다르면 null", () => {
  expect(modelSize([224, 320])).toEqual({ height: 224, width: 320 })
  for (const bad of [undefined, null, [], [224], [3, 224, 224], [-1, -1], [null, 224], ["224", "224"], [224.5, 224]]) {
    expect(modelSize(bad)).toBeNull()
  }
})

test("맞춘 파일 이름은 크기를 달고 png 다", () => {
  expect(fittedName("car.front.jpg", { height: 224, width: 320 })).toBe("car.front_224x320.png")
  expect(fittedName("noext", { height: 2, width: 3 })).toBe("noext_2x3.png")
})
