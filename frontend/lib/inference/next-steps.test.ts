import { describe, expect, it } from "vitest"

import type { InputField } from "./contract"
import { hasTrainRange, nextSteps } from "./next-steps"

describe("추론 결과 뒤 다음에 할 일(0255)", () => {
  it("연결된 모델 · 짝 · 표 모델 · 서빙 켜짐이면 넷이고, 학습이 맨 앞의 주 걸음이다", () => {
    const steps = nextSteps({ versionId: 80, compositionId: 64, csv: true, servingOn: true })
    expect(steps.map((s) => s.id)).toEqual(["train", "csv", "pair", "off"])
    expect(steps.filter((s) => s.primary).map((s) => s.id)).toEqual(["train"])
    expect(steps[0]).toMatchObject({ href: "/training/start?model=reg-80" })
    expect(steps[2]).toMatchObject({ href: "/pairs/regp-64" })
  })

  it("모를 때는 그 걸음을 내지 않는다(견본 모델 · 파일 모델 · 서빙 꺼짐)", () => {
    expect(nextSteps({ versionId: null, compositionId: null, csv: false, servingOn: false })).toEqual([])
    expect(nextSteps({ versionId: 7, compositionId: null, csv: false, servingOn: false }).map((s) => s.id)).toEqual(["train"])
  })

  it("끄기 걸음에는 왜 끄는지 한 줄이 붙는다", () => {
    const off = nextSteps({ versionId: 1, compositionId: 1, csv: false, servingOn: true }).find((s) => s.id === "off")
    expect(off?.help).toContain("GPU")
  })
})

describe("학습 범위 칸", () => {
  const field = (extra: Partial<InputField>): InputField => ({ name: "x", dtype: "float", ...extra }) as InputField

  it("입력 칸 어디에도 범위가 없으면 거짓 — 「학습 범위 밖」 칸을 숨긴다", () => {
    expect(hasTrainRange({ inputs: [field({}), field({ name: "y" })] })).toBe(false)
  })

  it("최소나 최대 하나만 있어도 참", () => {
    expect(hasTrainRange({ inputs: [field({}), field({ name: "y", trainMax: 3 })] })).toBe(true)
    expect(hasTrainRange({ inputs: [field({ trainMin: 0 })] })).toBe(true)
  })
})
