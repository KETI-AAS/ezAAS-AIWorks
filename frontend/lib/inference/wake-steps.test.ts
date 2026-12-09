import { expect, test } from "vitest"

import { appendStep, hasWakeStory, MAX_WAKE_STEPS, stepText, tookSeconds, type WakeEvent, type WakeStep } from "./wake-steps"

const at = (s: number) => new Date(Date.UTC(2026, 0, 1, 5, 0, s)).toISOString()
const ev = (state: string, s: number | null, error_code: string | null = null): WakeEvent => ({ state, changed_at: s === null ? null : at(s), error_code })
const feed = (...events: WakeEvent[]) => events.reduce<readonly WakeStep[]>((acc, e) => appendStep(acc, e), [])
const states = (steps: readonly WakeStep[]) => steps.map((s) => s.state)

test("처음 읽기가 첫 줄 · 같은 상태가 겹치면 거른다 · 늦게 닿은 옛 읽기는 버린다", () => {
  const first = feed(ev("off", null))
  expect(first).toEqual([{ state: "off", at: null, errorCode: null }])
  const waking = appendStep(first, ev("waking", 10))
  // 같은 상태는 같은 배열을 돌려줘 다시 그리지 않는다.
  expect(appendStep(waking, ev("waking", 10))).toBe(waking)
  expect(appendStep(waking, ev("waking", 12))).toBe(waking)
  const on = appendStep(waking, ev("on", 22))
  expect(appendStep(on, ev("waking", 10))).toBe(on)
  expect(states(on)).toEqual(["off", "waking", "on"])
})

test("걸린 초는 엔진 시각 둘이 다 있을 때만 · 켜짐 줄 글", () => {
  const steps = feed(ev("off", null), ev("waking", 10), ev("on", 22))
  expect(tookSeconds(steps, 2)).toBe(12)
  expect(tookSeconds(steps, 1)).toBeNull()
  expect(stepText(steps[1], null, "Asia/Seoul")).toBe("켜는 중 14:00:10")
  expect(stepText(steps[2], 12, "Asia/Seoul")).toBe("켜짐 14:00:22 · 걸린 12초")
  // 시각이 없으면 지어내지 않는다.
  expect(stepText(steps[0], null, "Asia/Seoul")).toBe("꺼짐")
  expect(tookSeconds(feed(ev("waking", null), ev("on", 22)), 1)).toBeNull()
})

test("실패 줄은 까닭을 한글로 · 실패 뒤 다시 켜기는 이어 적고, 놓친 새 실패는 마지막 줄을 바꾼다", () => {
  const failed = feed(ev("waking", 0), ev("failed", 60, "agent.start_failed"))
  expect(stepText(failed[1], tookSeconds(failed, 1), "Asia/Seoul")).toBe("실패 14:01:00 · 걸린 60초 · 컨테이너를 띄우지 못했습니다. 관리자에게 알려 주세요.")
  expect(states(appendStep(failed, ev("waking", 90)))).toEqual(["waking", "failed", "waking"])
  const again = appendStep(failed, ev("failed", 200, "serving.wake_timeout"))
  expect(again).toHaveLength(2)
  expect(again[1].errorCode).toBe("serving.wake_timeout")
})

test("켜졌던 기록 뒤 다시 켜면 새 기록 · 한 번에 20줄까지", () => {
  const second = feed(ev("waking", 0), ev("on", 5), ev("sleeping", 50), ev("off", 60), ev("waking", 100))
  expect(states(second)).toEqual(["off", "waking"])
  let long = feed(ev("waking", 0))
  for (let i = 1; i <= 30; i++) long = appendStep(long, ev(i % 2 ? "failed" : "waking", i, "agent.start_failed"))
  expect(long).toHaveLength(MAX_WAKE_STEPS)
  expect(long[long.length - 1].at).toBe(at(30))
})

test("처음부터 꺼짐 · 켜짐만이면 보일 기록이 없고, 처음 읽기가 실패면 있다", () => {
  expect(hasWakeStory(feed(ev("off", 0)))).toBe(false)
  expect(hasWakeStory(feed(ev("on", 0)))).toBe(false)
  expect(hasWakeStory(feed(ev("failed", 0, "agent.start_failed")))).toBe(true)
})

test("그날이 아닌 시각에는 월-일이 붙는다", () => {
  const off = feed(ev("off", 10))[0]
  expect(stepText(off, null, "Asia/Seoul", Date.parse(at(50)))).toBe("꺼짐 14:00:10")
  expect(stepText(off, null, "Asia/Seoul", Date.parse("2026-01-03T05:00:00Z"))).toBe("꺼짐 01-01 14:00:10")
})
