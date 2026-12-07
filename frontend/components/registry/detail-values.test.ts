import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { EngineInputTable, OutputTable } from "@/components/registry/detail-values"

// 상세의 입력 · 출력 표(0233): 긴 목록 접기 · 이름 칸 · 값이 하나도 없는 열.
const bodyRows = (html: string) => (html.split("<tbody>")[1]?.match(/<tr /g) ?? []).length
const inputs = (n: number) => ({ kind: "ready" as const, outputs: [], inputs: Array.from({ length: n }, (_, i) => ({ name: `C${i}`, dtype: "실수", required: true })) })
const outputs = (n: number, description = "—") => Array.from({ length: n }, (_, i) => ({ name: `Y${i}`, shape: "—", description }))

describe("긴 목록 접기", () => {
  it("기본은 20줄까지 다 보이고, 넘으면 앞 다섯 줄 + 「모두 보기」", () => {
    const kept = renderToStaticMarkup(createElement(EngineInputTable, { io: inputs(20) }))
    expect(bodyRows(kept)).toBe(20)
    expect(kept).not.toContain("모두 보기")
    const folded = renderToStaticMarkup(createElement(EngineInputTable, { io: inputs(21) }))
    expect(bodyRows(folded)).toBe(5)
    expect(folded).toContain("모두 보기(21줄)")
    expect(folded).toContain("모두 21칸입니다")
  })

  it("짝 상세처럼 접는 선을 5로 주면 여섯 줄부터 접는다", () => {
    expect(renderToStaticMarkup(createElement(EngineInputTable, { io: inputs(5), foldOver: 5 }))).not.toContain("모두 보기")
    const out = renderToStaticMarkup(createElement(OutputTable, { rows: outputs(6), foldOver: 5 }))
    expect(bodyRows(out)).toBe(5)
    expect(out).toContain("모두 보기(6줄)")
  })

  it("이름 칸은 글자 중간에서 줄을 바꾸지 않고, 전체 이름을 title 로 준다", () => {
    const html = renderToStaticMarkup(createElement(EngineInputTable, { io: inputs(1) }))
    expect(html).toContain('title="C0"')
    expect(html).toContain("truncate")
    expect(html).not.toContain("break-all")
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
