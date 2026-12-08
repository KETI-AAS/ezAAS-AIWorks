import { expect, test } from "vitest"

import { aasxSourceText, aasxUnmatchedReasonText, attachmentNamesText, hubNoticeText } from "@/lib/register/aasx-source"

test("AASX 출처 한 줄: hub · mirror · upload 는 글로, 없거나 모르는 값은 줄 없음", () => {
  expect(aasxSourceText("hub")).toBe("Hub 에서 받음")
  expect(aasxSourceText("mirror")).toBe("서버2 사본으로 만듦")
  expect(aasxSourceText("upload")).toBe("올린 파일")
  expect(aasxSourceText(undefined)).toBeNull()
  expect(aasxSourceText("toString")).toBeNull()
  expect(aasxSourceText("Hub")).toBeNull()
  expect(aasxSourceText(1)).toBeNull()
})

test("mirror+hub: 「서버2 포장 · Hub 첨부 n 건」 · 못 담은 것이 있으면 「 · 못 담은 m 건」 · 셈이 없으면 건수 없는 글", () => {
  expect(aasxSourceText("mirror+hub", { packed: 2, unmatched: 0, unmatched_reasons: {} })).toBe("서버2 포장 · Hub 첨부 2 건")
  expect(aasxSourceText("mirror+hub", { packed: 2, unmatched: 1, unmatched_reasons: { not_in_hub_aasx: 1 } })).toBe("서버2 포장 · Hub 첨부 2 건 · 못 담은 1 건")
  expect(aasxSourceText("mirror+hub", { packed: 0, unmatched: 3 })).toBe("서버2 포장 · Hub 첨부 0 건 · 못 담은 3 건")
  expect(aasxSourceText("mirror+hub")).toBe("서버2 포장 · Hub 첨부")
  expect(aasxSourceText("mirror+hub", { packed: "2", unmatched: 0 })).toBe("서버2 포장 · Hub 첨부")
  expect(aasxSourceText("mirror", { packed: 2, unmatched: 0 })).toBe("서버2 사본으로 만듦") // 셈은 mirror+hub 에만 쓴다
})

test("못 담은 까닭 한 줄: 사용자 말 + 코드 낱말은 괄호로 곁에 · 못 담은 것이 없으면 줄 없음", () => {
  expect(aasxUnmatchedReasonText({ packed: 2, unmatched: 2, unmatched_reasons: { not_in_hub_aasx: 1, ambiguous_name: 1 } })).toBe(
    "Hub 파일에 없음 1 (not_in_hub_aasx) · 같은 이름 둘 1 (ambiguous_name)",
  )
  expect(aasxUnmatchedReasonText({ packed: 1, unmatched: 1, unmatched_reasons: { not_in_hub_aasx: 1 } })).toBe("Hub 파일에 없음 1 (not_in_hub_aasx)")
  expect(aasxUnmatchedReasonText({ packed: 1, unmatched: 1, unmatched_reasons: { something_new: 1 } })).toBe("그 밖의 까닭 1 (something_new)")
  expect(aasxUnmatchedReasonText({ packed: 2, unmatched: 0, unmatched_reasons: {} })).toBeNull()
  expect(aasxUnmatchedReasonText({ packed: 1, unmatched: 1 })).toBeNull()
  expect(aasxUnmatchedReasonText(null)).toBeNull()
  expect(aasxUnmatchedReasonText(undefined)).toBeNull()
})

test("0258 1단계 Hub 알림: hub 는 첨부를 담는다고 · mirror 는 담기지 않는다고 · 모르면 첨부를 말하지 않는다", () => {
  expect(hubNoticeText("hub")).toContain("첨부 파일(주석 파일 등)을 받아 함께 담습니다")
  expect(hubNoticeText("mirror")).toContain("첨부 파일 내용은 담기지 않습니다")
  expect(hubNoticeText(null)).not.toContain("첨부")
  expect(hubNoticeText("hub")).not.toContain("가져오지 않습니다")
})

test("0258 담은 첨부 이름 한 줄: 이름을 · 로 잇고 빈 것은 뺀다", () => {
  expect(attachmentNamesText(["logo.png", " ann.xlsx "])).toBe("logo.png · ann.xlsx")
  expect(attachmentNamesText([])).toBeNull()
  expect(attachmentNamesText(["  "])).toBeNull()
  expect(attachmentNamesText(null)).toBeNull()
  expect(attachmentNamesText(undefined)).toBeNull()
})
