// 7단계 학습 로그 칸 — 도는 동안도 끝난 뒤에도 펼쳐져 있다(사람 12-29 · 카드 0380. 끝나면 접던 0275 를 바꿈).
// v1 에는 화면 시험 틀(jsdom)이 없어 서버 그리기(renderToStaticMarkup)로 실제 부품이 낸 글자를 본다.
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

import type { TrainOutputView } from "@/hooks/use-train-output"
import { EMPTY_OUTPUT } from "@/lib/training/output-lines"

import { TrainOutput } from "./train-output"

let view: TrainOutputView
vi.mock("@/hooks/use-train-output", () => ({ useTrainOutput: () => view }))

const line = (seq: number) => ({ seq, at: "2026-12-09T01:00:00Z", attempt: 1, origin: "container", text: `줄 ${seq}` })
const html = (v: Partial<TrainOutputView>) => {
  view = { ...EMPTY_OUTPUT, phase: "live", error: null, ...v }
  return renderToStaticMarkup(createElement(TrainOutput, { jobId: 1 }))
}
const opened = (s: string) => /^<details [^>]*\bopen=""/.test(s)

describe("7단계 학습 로그 칸", () => {
  it("도는 동안은 펼쳐져 있고, 첫 줄 전에는 준비 중이라고 말한다", () => {
    const s = html({})
    expect(opened(s)).toBe(true)
    expect(s).toContain("학습 준비 중입니다")
    expect(s).not.toContain('data-testid="train-output-line"')
  })

  it("줄이 오면 줄과 줄 수를 보인다", () => {
    const s = html({ lines: [line(1), line(2)], lastSeq: 2 })
    expect(opened(s)).toBe(true)
    expect(s.match(/data-testid="train-output-line"/g)).toHaveLength(2)
    expect(s).toContain("2줄")
    expect(s).not.toContain("학습 준비 중입니다")
  })

  it("끝난 뒤에도 펼쳐져 있고 줄이 그대로 남는다", () => {
    const s = html({ lines: [line(1), line(2)], lastSeq: 2, phase: "done" })
    expect(s.startsWith("<details ")).toBe(true)
    expect(opened(s)).toBe(true)
    expect(s.match(/data-testid="train-output-line"/g)).toHaveLength(2)
  })
})
