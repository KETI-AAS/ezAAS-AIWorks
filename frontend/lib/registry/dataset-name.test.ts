// 0296: 데이터셋 이름 두 줄(제목 앞 · urn 작게 곁에). 시험 자료의 urn · 제목은 지어낸 것.
import { describe, expect, it } from "vitest"

import { datasetNameMain, datasetNameParts, datasetNameText } from "./dataset-name"

const URN = "urn:example:dataset:title-test:0001"

describe("datasetNameParts", () => {
  it("제목이 있고 이름과 다르면 제목이 앞 · 이름(urn)이 곁", () => {
    expect(datasetNameParts(URN, "  지어낸 시험 데이터셋 ")).toEqual({ main: "지어낸 시험 데이터셋", sub: URN })
  })
  it("제목이 없거나 공백이면 지금과 같은 이름 하나", () => {
    expect(datasetNameParts(URN, null)).toEqual({ main: URN })
    expect(datasetNameParts(URN, undefined)).toEqual({ main: URN })
    expect(datasetNameParts(URN, "   ")).toEqual({ main: URN })
  })
  it("제목 = 이름(trim)이면 한 줄만 — 겹쳐 보이지 않는다", () => {
    expect(datasetNameParts(" 지어낸 이름 ", "지어낸 이름")).toEqual({ main: "지어낸 이름" })
  })
  it("이름이 빈 자리 글이거나 비면 제목만(빈 자리 글은 urn 이 아니다)", () => {
    expect(datasetNameParts("Null", "지어낸 제목")).toEqual({ main: "지어낸 제목" })
    expect(datasetNameParts("", "지어낸 제목")).toEqual({ main: "지어낸 제목" })
    expect(datasetNameParts(null, "지어낸 제목")).toEqual({ main: "지어낸 제목" })
  })
  it("제목이 없고 이름이 빈 자리 글이면 지금 글 그대로", () => {
    expect(datasetNameParts("Null", null)).toEqual({ main: datasetNameText("Null") })
    expect(datasetNameParts("Null", null).main).toBe("이름 없음(AAS 값 Null)")
  })
  it("글만 받는 자리는 main 만", () => {
    expect(datasetNameMain(URN, "지어낸 제목")).toBe("지어낸 제목")
    expect(datasetNameMain(URN)).toBe(URN)
  })
})
