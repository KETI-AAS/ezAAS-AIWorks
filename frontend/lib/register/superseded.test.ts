import { expect, test } from "vitest"

import { supersededText } from "@/lib/register/superseded"

test("대신한 버전 번호가 있으면 그 번호를 담은 한 줄, 없거나 이상한 값이면 줄 없음", () => {
  expect(supersededText(81)).toBe(
    "앞서 업로드 검사가 실패한 모델 버전 81 을(를) 이 등록이 대신했습니다. 그 버전은 목록에 나오지 않고, 기록은 지우지 않았습니다.",
  )
  for (const v of [null, undefined, 0, -3, 1.5]) expect(supersededText(v)).toBeNull()
})
