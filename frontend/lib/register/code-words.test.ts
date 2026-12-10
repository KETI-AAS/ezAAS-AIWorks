// 0305: 등록 결과 화면 「알림」 이 엔진 · 서비스 코드 낱말을 그대로 내지 않는다(walk z · 오류 패턴 1).
import { describe, expect, it } from "vitest"

import { notesLine } from "./code-words"

describe("등록 결과 알림 한 줄", () => {
  it("아는 코드는 한국어 · 여럿은 「 · 」 로 잇는다", () => {
    expect(notesLine(["annotation_file_missing"])).toBe("AAS 에 적힌 첨부 표 파일을 찾지 못했습니다")
    expect(notesLine(["annotation_file_missing", "dataset_problem_ambiguous"])).toBe(
      "AAS 에 적힌 첨부 표 파일을 찾지 못했습니다 · 문제 종류(분류 · 회귀)를 하나로 정하지 못했습니다",
    )
    expect(notesLine(["annotation_file_missing"])).not.toMatch(/[a-z]+_[a-z]+/)
  })
  it("모르는 코드는 숨기지 않고 그대로(낱말 표에 한 줄 더할 자리)", () => {
    expect(notesLine(["new_engine_word"])).toBe("new_engine_word")
    expect(notesLine([])).toBe("")
  })
})
