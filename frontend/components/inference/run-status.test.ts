// 못 보는 것: 훅이 읽기 · 상태 알림을 기록에 넣는 길과 예상 초를 고정하는 효과(정적 그리기는 효과를 돌리지 않는다). 브라우저에서 본다.
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { ExpectedBar, WakeSteps } from "@/components/inference/run-status"
import { RunStep } from "@/components/inference/run-step"
import type { WakeStep } from "@/lib/inference/wake-steps"

const failed: WakeStep[] = [
  { state: "waking", at: "2026-01-01T05:00:00Z", errorCode: null },
  { state: "failed", at: "2026-01-01T05:01:00Z", errorCode: "agent.start_failed" },
]
const html = (el: ReturnType<typeof createElement>) => renderToStaticMarkup(el)

describe("모델 켜기 기록", () => {
  it("펼친 채로 줄을 쌓고 실패 줄만 붉게 까닭과 함께 보인다", () => {
    const out = html(createElement(WakeSteps, { steps: failed }))
    expect(out).toMatch(/<details[^>]* open=""/)
    expect(out).toMatch(/class="text-xs text-muted-foreground"[^>]*data-state="waking"[^>]*>켜는 중 \d\d:\d\d:\d\d</)
    expect(out).toMatch(/class="text-xs font-medium text-destructive"[^>]*data-state="failed"[^>]*>실패 \d\d:\d\d:\d\d · 걸린 60초 · 컨테이너를 띄우지 못했습니다/)
  })

  it("보일 기록이 없으면 아무것도 그리지 않는다", () => {
    expect(html(createElement(WakeSteps, { steps: [{ state: "on", at: null, errorCode: null }] }))).toBe("")
  })

  it("작은 추론이 실패해 진행 칸이 없어도 기록은 남는다", () => {
    const run = { phase: "error", job: null } as unknown as Parameters<typeof RunStep>[0]["run"]
    const out = html(createElement(RunStep, { run, show: false, wakeSteps: failed }))
    expect(out).toContain('data-testid="wake-steps"')
    expect(out).toContain("컨테이너를 띄우지 못했습니다")
    expect(out).not.toContain('data-testid="run-step"')
  })

  it("막대는 예상 안이면 지난 초를, 넘으면 넘겼다고 적는다", () => {
    expect(html(createElement(ExpectedBar, { seconds: 3, total: 12 }))).toContain("예상 12초 중 3초")
    const over = html(createElement(ExpectedBar, { seconds: 20, total: 12 }))
    expect(over).toContain("예상 12초를 넘겼습니다")
    expect(over).toContain("width:100%")
  })
})
