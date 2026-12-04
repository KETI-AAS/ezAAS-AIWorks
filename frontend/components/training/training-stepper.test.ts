import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { TrainingStepper } from "./training-stepper"

// 단계 줄에 그려진 ✓(Check 아이콘 = lucide-check) 수와 「연결 전」 표시를 센다.
const render = (currentStep: number, pending?: readonly number[]) =>
  renderToStaticMarkup(createElement(TrainingStepper, { currentStep, onStepClick: () => undefined, pending }))
const checks = (html: string) => (html.match(/lucide-check/g) ?? []).length
const pendingMarks = (html: string) => (html.match(/data-pending="true"/g) ?? []).length

describe("TrainingStepper 이름", () => {
  it("단계 일곱의 이름이 차례대로 한글 이름이고 영어 이름이 없다", () => {
    const names = [...render(1).matchAll(/<span class="whitespace-nowrap text-sm[^"]*">([^<]+)<\/span>/g)].map((m) => m[1])
    expect(names).toEqual(["모델 고르기", "데이터 올리기", "열 뜻 잇기", "데이터 검사", "자동 전처리", "학습 실행", "결과 확인"])
  })
})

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

describe("TrainingStepper 연결선", () => {
  it("단계 사이 선은 남는 자리만 — 온 폭(w-full)이면 아직 안 간 단계 글자에 줄이 그어진다", () => {
    const lines = [...render(1).matchAll(/data-slot="separator"[^>]*class="([^"]*)"|class="([^"]*)"[^>]*data-slot="separator"/g)].map((m) => m[1] ?? m[2])
    expect(lines).toHaveLength(6)
    for (const c of lines) expect(c.split(" ").filter((x) => x.startsWith("data-horizontal:w-"))).toEqual(["data-horizontal:w-auto"])
  })
})
