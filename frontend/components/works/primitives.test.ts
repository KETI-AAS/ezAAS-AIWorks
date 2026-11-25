import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { dotClass, StatusTag, toneClass, type Tone } from "@/components/works/primitives"

const tones: Tone[] = ["neutral", "progress", "success", "warning", "danger"]

describe("works/primitives StatusTag", () => {
  it("상태 다섯 모두 알약 색과 점 색이 있고, 색은 토큰만 쓴다(#hex · oklch · 고정 색 이름 없음)", () => {
    for (const t of tones) {
      expect(toneClass[t], `${t} 알약`).toBeTruthy()
      expect(dotClass[t], `${t} 점`).toBeTruthy()
      expect(`${toneClass[t]} ${dotClass[t]}`, t).not.toMatch(/#[0-9a-f]{3,8}|oklch|emerald|amber|red-|green-|blue-|yellow-/i)
    }
  })

  it("주의 알약은 어두운 모드에서 밝은 주의 색 글자를 쓴다(어두운 바탕 위 진한 갈색 글 1.5 : 1 — 0142 검증 알릴 것 A)", () => {
    expect(toneClass.warning).toMatch(/(^|\s)dark:text-warning(\s|$)/)
  })

  it("글자와 상태 이름이 같이 그려진다 — 점은 장식(aria-hidden)이라 색만으로 뜻을 나르지 않는다", () => {
    const html = renderToStaticMarkup(createElement(StatusTag, { tone: "warning", children: "검토 대기" }))
    expect(html).toContain("검토 대기")
    expect(html).toContain('data-tone="warning"')
    expect(html).toContain('aria-hidden="true"')
  })
})
