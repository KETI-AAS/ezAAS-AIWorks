import { describe, expect, it } from "vitest"
import { answerOutputsNote, categoryOfFile, datasetTargetNote, modalityCategoryNote } from "@/lib/register/column-checks"

describe("뒤 물음에서 앞 답과 파일 열 맞대기(0256 감사 6 · 7)", () => {
  it("기준 답 열과 출력 이름이 같은 모임이면 없음(순서 무관) · 다르면 두 값과 바꿀 값", () => {
    expect(answerOutputsNote(["label", "p"], ["p", "label"])).toBeNull()
    expect(answerOutputsNote([], ["label"])).toBeNull()
    const n = answerOutputsNote(["label", "proba"], ["label"])
    expect(n?.columns).toEqual(["label", "proba"])
    expect(n?.text).toContain("기준 답의 열은 label · proba, 적은 출력 이름은 label 입니다")
    expect(answerOutputsNote(["y"], [])?.text).toContain("적은 출력 이름은 없음")
  })

  it("데이터셋 파일 열을 읽었고 타깃이 없을 때만 알림", () => {
    expect(datasetTargetNote(["a", "y"], "y")).toBeNull()
    expect(datasetTargetNote([], "y")).toBeNull()
    expect(datasetTargetNote(["a"], " ")).toBeNull()
    expect(datasetTargetNote(["a", "b"], "y")).toContain("타깃 열 〈y〉이 없습니다(파일의 열: a · b)")
    expect(datasetTargetNote(Array.from({ length: 10 }, (_, i) => `c${i}`), "y")).toContain("외 2개")
  })

  it("데이터 카테고리는 데이터셋 파일 확장자에서 · 모르는 확장자는 null(AAS 칸을 따름) · 입력 모달리티와 다르면 알림(감사 14)", () => {
    expect(categoryOfFile("a.CSV")).toBe("표형 데이터")
    expect(categoryOfFile("img.png")).toBe("이미지 데이터")
    expect(categoryOfFile("data.zip")).toBeNull()
    expect(categoryOfFile("noext")).toBeNull()
    expect(modalityCategoryNote("tabular", "표형 데이터")).toBeNull()
    expect(modalityCategoryNote("tabular", null)).toBeNull()
    expect(modalityCategoryNote("", "이미지 데이터")).toBeNull()
    expect(modalityCategoryNote("tabular", "이미지 데이터")).toContain("데이터셋 파일은 이미지 데이터 입니다")
    expect(modalityCategoryNote("tabular", "이미지 데이터")).not.toContain("tabular")
  })
})
