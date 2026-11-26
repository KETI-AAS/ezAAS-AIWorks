import { expect, test } from "vitest"

import { INFER_HINT, inferLinkView } from "@/lib/register/infer-link-view"

test("판정이 ready 일 때만 주 단추 「추론해 보기」 이고 안내 글은 없다", () => {
  expect(inferLinkView("ready")).toEqual({ ready: true, label: "추론해 보기", hint: null })
})

test("그 밖(확인 필요 · 막힘 · 판정 없음 · 아직 모름)은 옅은 「추론 화면 보기」 와 쉬운 말 안내 한 줄", () => {
  for (const state of ["risk", "degraded", "blocked", "unknown", "", null, undefined]) {
    expect(inferLinkView(state)).toEqual({ ready: false, label: "추론 화면 보기", hint: INFER_HINT })
  }
  expect(INFER_HINT).toBe("추론 준비가 끝나면 추론할 수 있습니다.")
  expect(INFER_HINT).not.toMatch(/ready/i) // 영어 낱말을 사람 글에 쓰지 않는다
})
