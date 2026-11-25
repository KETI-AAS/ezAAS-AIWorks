import { expect, test } from "vitest"

import { aasxSourceText } from "@/lib/register/aasx-source"

test("AASX 출처 한 줄: hub · mirror · upload 는 글로, 없거나 모르는 값은 줄 없음", () => {
  expect(aasxSourceText("hub")).toBe("Hub 에서 받음")
  expect(aasxSourceText("mirror")).toBe("서버2 사본으로 만듦")
  expect(aasxSourceText("upload")).toBe("올린 파일")
  expect(aasxSourceText(undefined)).toBeNull()
  expect(aasxSourceText("toString")).toBeNull()
  expect(aasxSourceText("Hub")).toBeNull()
  expect(aasxSourceText(1)).toBeNull()
})
