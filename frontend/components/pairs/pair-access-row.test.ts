// dd(0304 마무리): 짝 상세가 실제로 그리는 컴포넌트(pair-detail)의 「공개 범위」 줄. 서버에서 그려 글 · 자물쇠를 본다.
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { PairAccessRow } from "./pair-access-row"

const draw = (access: "Public" | "Private" | "Unknown" | "Restricted") => renderToStaticMarkup(createElement(PairAccessRow, { access }))

describe("짝 상세 공개 범위 줄", () => {
  it("공개 · 비공개 · 기록 없음을 그리고, 자물쇠는 비공개만", () => {
    for (const [access, word] of [["Public", "공개"], ["Private", "비공개"], ["Unknown", "기록 없음"]] as const) {
      const html = draw(access)
      expect(html).toContain("공개 범위")
      expect(html).toContain(`>${word}</span>`)
      expect(html.includes("lucide-lock"), access).toBe(access === "Private")
    }
  })
})
