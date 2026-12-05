import { describe, expect, it } from "vitest"

import { datasetCardBody } from "@/lib/register/dataset-card"
import { KEYWORD_MAX_CHARS, KEYWORDS_MAX, SUMMARY_MAX_CHARS, keywordsGap, summaryGap } from "@/lib/register/model-card"

describe("데이터셋 개요 · 키워드 · 공개 범위 몸통", () => {
  it("개요는 다듬고 · 키워드는 쉼표로 나눠 겹침을 빼고 · 공개 범위는 영어 낱말로 바꾼다", () => {
    expect(datasetCardBody({ summary: "  설비 진동을\r\n모은 표 ", keywords: "제조, 진동 , 제조", visibility: "비공개" })).toEqual({
      summary: "설비 진동을\n모은 표",
      keywords: ["제조", "진동"],
      visibility: "private",
    })
    expect(datasetCardBody({ summary: "개요", keywords: "a", visibility: "공개" })?.visibility).toBe("public")
  })

  it("비어 있는 칸은 싣지 않고 · 셋 다 비면 null(부르는 쪽이 서비스를 부르지 않는다)", () => {
    expect(datasetCardBody({ summary: "개요만", keywords: " , ", visibility: "" })).toEqual({ summary: "개요만" })
    expect(datasetCardBody({ summary: "  ", keywords: ", ,", visibility: "모르는 낱말" })).toBeNull()
  })

  it("상한은 모델과 같은 한 곳이다 — 몸통은 상한을 따로 거르지 않고 화면 칸이 같은 알림으로 막는다", () => {
    expect(summaryGap("가".repeat(SUMMARY_MAX_CHARS + 1))).toBe("개요는 500자까지 저장합니다 — 지금 501자입니다.")
    expect(keywordsGap(Array.from({ length: KEYWORDS_MAX + 1 }, (_, i) => `k${i}`).join(","))).toContain("10개까지")
    expect(keywordsGap("나".repeat(KEYWORD_MAX_CHARS + 1))).toContain("30자까지")
  })
})
