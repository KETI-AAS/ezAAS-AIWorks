import { expect, test } from "vitest"

import { datasetNameText } from "./dataset-name"

test("빈 자리 글은 「이름 없음(AAS 값 원문)」 으로 보인다", () => {
  for (const w of ["Null", "None", "nil", "undefined", "N/A", "na", "-", "--"]) {
    expect(datasetNameText(w)).toBe(`이름 없음(AAS 값 ${w})`)
  }
})

test("대소문자 · 앞뒤 공백이 달라도 같다(괄호 안은 공백을 뺀 원문)", () => {
  expect(datasetNameText("NULL")).toBe("이름 없음(AAS 값 NULL)")
  expect(datasetNameText("  null ")).toBe("이름 없음(AAS 값 null)")
  expect(datasetNameText("\tNone\n")).toBe("이름 없음(AAS 값 None)")
  expect(datasetNameText("N/a")).toBe("이름 없음(AAS 값 N/a)")
})

test("비었거나 공백뿐이거나 값이 없으면 「이름 없음」", () => {
  expect(datasetNameText("")).toBe("이름 없음")
  expect(datasetNameText("   ")).toBe("이름 없음")
  expect(datasetNameText(null)).toBe("이름 없음")
  expect(datasetNameText(undefined)).toBe("이름 없음")
})

test("보통 이름 · 빈 자리 글을 품었을 뿐인 이름은 그대로", () => {
  expect(datasetNameText("AI4I 2020")).toBe("AI4I 2020")
  expect(datasetNameText("nullable sensors")).toBe("nullable sensors")
  expect(datasetNameText("Null set")).toBe("Null set")
  expect(datasetNameText("na-data")).toBe("na-data")
  expect(datasetNameText("- 2020")).toBe("- 2020")
  expect(datasetNameText(" 공백 이름 ")).toBe(" 공백 이름 ")
})
