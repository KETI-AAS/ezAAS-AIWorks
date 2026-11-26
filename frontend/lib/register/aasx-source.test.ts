import { expect, test } from "vitest"

import { aasxSourceText, aasxUnmatchedReasonText } from "@/lib/register/aasx-source"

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
