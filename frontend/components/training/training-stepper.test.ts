import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { TrainingStepper } from "./training-stepper"

// 단계 줄에 그려진 ✓(Check 아이콘 = lucide-check) 수와 「연결 전」 표시를 센다.
const render = (currentStep: number, pending?: readonly number[]) =>
  renderToStaticMarkup(createElement(TrainingStepper, { currentStep, onStepClick: () => undefined, pending }))
const checks = (html: string) => (html.match(/lucide-check/g) ?? []).length
const pendingMarks = (html: string) => (html.match(/data-pending="true"/g) ?? []).length

describe("TrainingStepper pending", () => {
  it("pending 을 안 넘기면 9월 그대로 — 지나간 단계마다 ✓, 연결 전 표시 없음", () => {
    const html = render(6)
    expect(checks(html)).toBe(5)
    expect(pendingMarks(html)).toBe(0)
    expect(html).not.toContain("연결 전")
  })

  it("[2,3,4,5] 를 넘기면 건너뛰어 지난 2 ~ 5 단계에 ✓ 가 없고 1 단계만 ✓", () => {
    const html = render(6, [2, 3, 4, 5])
    expect(checks(html)).toBe(1)
    expect(pendingMarks(html)).toBe(4)
    expect(html.match(/연결 전/g)?.length).toBeGreaterThanOrEqual(4)
  })

  it("7 단계에서도 연결 전 단계는 ✓ 가 아니고 1 · 6 만 ✓", () => {
    expect(checks(render(7, [2, 3, 4, 5]))).toBe(2)
  })

  it("연결 전 단계가 지나가지 않았어도(1 단계) 번호 그대로 · ✓ 없음", () => {
    const html = render(1, [2, 3, 4, 5])
    expect(checks(html)).toBe(0)
    expect(pendingMarks(html)).toBe(4)
  })
})
