import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { ResultSheet } from "@/components/inference/result-sheet"
import { TrainLog } from "@/components/training/train-log"
import type { OutputField } from "@/lib/inference/contract"
import type { TrainRunReport } from "@/lib/training/report-body"

// 새로 붙은 두 화면 부품(결과 한 장 · 학습 로그)이 값과 「정직 문구」 를 그리는지 정적으로 본다.
const outputs: OutputField[] = [{ name: "state", kind: "label" }, { name: "score", kind: "probability" }]

describe("ResultSheet", () => {
  const render = (predictions: unknown[], inputRow?: unknown) =>
    renderToStaticMarkup(createElement(ResultSheet, { predictions, outputs, inputRow, inputUnits: { temp: "℃" } }))

  it("최종 판정과 입력한 값을 DE 가 준 값 그대로 그린다", () => {
    const html = render([{ state: "정상", score: 0.931 }], { temp: 36.5 })
    expect(html).toContain('data-testid="result-sheet"')
    expect(html).toContain("최종 판정")
    expect(html).toContain("정상")
    expect(html).toContain("93.1%")
    expect(html).toContain("36.5")
    expect(html).toContain("℃")
  })

  it("견본 점수 · 잔여 수명 · 고정 시간 같은 지어낸 칸이 없다", () => {
    const html = render([{ state: "정상", score: 0.5 }], { temp: 1 })
    for (const fake of ["이상 점수", "예상 잔여 수명", "42 ms", "추론 시간"]) expect(html).not.toContain(fake)
  })

  it("여러 줄이면 첫 줄 기준이라고 밝힌다", () => {
    const html = render([{ state: "a", score: 1 }, { state: "b", score: 0 }], { temp: 1 })
    expect(html).toContain("첫 번째 줄 기준")
    expect(html).toContain("나머지 1줄")
  })

  it("판정 값이 없으면 장 자체를 그리지 않는다", () => {
    expect(render([3])).toBe("")
    expect(render([])).toBe("")
  })

  it("입력 줄을 모르면(이력) 입력 칸 없이 판정만 그린다", () => {
    const html = render([{ state: "정상", score: 1 }], undefined)
    expect(html).toContain("result-sheet-verdict")
    expect(html).not.toContain("result-sheet-inputs")
  })
})

describe("TrainLog", () => {
  const report = (events: Record<string, unknown>[]): TrainRunReport => ({
    run: {}, recipe: {}, result: null, model_file: null, events, container: null, log: null,
  })
  const render = (events: Record<string, unknown>[]) => renderToStaticMarkup(createElement(TrainLog, { report: report(events) }))

  it("상태 바뀜 줄을 그리고 학습 출력이 아니라는 말이 항상 붙는다", () => {
    const html = render([{ from_status: "queued", to_status: "starting", created_at: "2026-11-23T01:00:00Z" }])
    expect(html).toContain("학습 프로그램이 출력한 로그(stdout)가 아닙니다")
    expect(html).toContain("대기 → 시작 중")
  })

  it("기록이 없어도 말은 붙고 빈 줄 문구가 나온다", () => {
    const html = render([])
    expect(html).toContain("학습 프로그램이 출력한 로그(stdout)가 아닙니다")
    expect(html).toContain("아직 받은 상태 변화가 없습니다")
  })
})
