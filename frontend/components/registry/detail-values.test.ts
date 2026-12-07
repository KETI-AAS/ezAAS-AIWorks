import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { EngineInputTable, OutputTable } from "@/components/registry/detail-values"

// 상세의 입력 · 출력 표(0233): 줄 한도 · 값이 하나도 없는 열.
const bodyRows = (html: string) => (html.split("<tbody>")[1]?.match(/<tr /g) ?? []).length
const inputs = (n: number) => ({ kind: "ready" as const, outputs: [], inputs: Array.from({ length: n }, (_, i) => ({ name: `C${i}`, dtype: "실수", required: true })) })
const outputs = (n: number, description = "—") => Array.from({ length: n }, (_, i) => ({ name: `Y${i}`, shape: "—", description }))

describe("줄 한도", () => {
  it("한도를 넘으면 다섯 줄과 「모두 보기」, 넘지 않거나 한도가 없으면 다 보이고 단추가 없다", () => {
    const over = renderToStaticMarkup(createElement(EngineInputTable, { io: inputs(7), limit: 5 }))
    expect(bodyRows(over)).toBe(5)
    expect(over).toContain("모두 보기(7줄)")
    expect(over).toContain("모두 7칸입니다")
    for (const html of [
      renderToStaticMarkup(createElement(EngineInputTable, { io: inputs(5), limit: 5 })),
      renderToStaticMarkup(createElement(EngineInputTable, { io: inputs(7) })),
    ]) {
      expect(html).not.toContain("모두 보기")
    }
    const out = renderToStaticMarkup(createElement(OutputTable, { rows: outputs(6), limit: 5 }))
    expect(bodyRows(out)).toBe(5)
    expect(out).toContain("모두 보기(6줄)")
  })
})

describe("값 없는 열", () => {
  it("켜면 모든 줄이 「—」 인 열을 빼고, 값이 있는 열은 남긴다. 켜지 않으면 v1 세 열 그대로", () => {
    const hidden = renderToStaticMarkup(createElement(OutputTable, { rows: outputs(2, "두께"), hideEmptyColumns: true }))
    expect(hidden).not.toContain("차원")
    expect(hidden).toContain("결과")
    expect(hidden).not.toContain("—")
    const kept = renderToStaticMarkup(createElement(OutputTable, { rows: outputs(2) }))
    expect(kept).toContain("차원")
    expect(kept).toContain("결과")
  })
})
