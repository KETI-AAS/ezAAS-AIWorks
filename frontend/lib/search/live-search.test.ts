import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { createLiveSearch, LIVE_SEARCH_DELAY_MS, noMatchText } from "./live-search"

// 치는 대로 찾기의 보내는 때. 가짜 시계. 못 보는 것: 브라우저 한글 입력기가 내는 실제 사건 순서(사람이 화면에서 본다).
const make = (initial = "") => {
  const sent: string[] = []
  const live = createLiveSearch({ initial, normalize: (t) => t.trim(), send: (q) => sent.push(q) })
  return { sent, live }
}
const wait = (ms = LIVE_SEARCH_DELAY_MS) => vi.advanceTimersByTime(ms)

describe("치는 대로 찾기", () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it("멈춘 뒤 한 번만 보내고, 같은 글(뒤 빈칸)은 다시 보내지 않는다", () => {
    const { sent, live } = make()
    live.change("p", false)
    wait(100)
    live.change("pc", false)
    wait(LIVE_SEARCH_DELAY_MS - 1)
    expect(sent).toEqual([])
    wait(1)
    live.change("pc ", false)
    wait()
    expect(sent).toEqual(["pc"])
  })

  it("지우면 바로, Enter 는 기다리지 않고 보낸다", () => {
    const { sent, live } = make()
    live.submit("모터")
    live.change("", false)
    wait()
    expect(sent).toEqual(["모터", ""])
  })

  it("한글 조합 중 끝의 낱자는 빼고 찾는다 — 첫 낱자만이면 아무것도 보내지 않는다", () => {
    const { sent, live } = make()
    live.change("ㅁ", true)
    wait()
    expect(sent).toEqual([])
    live.change("모ㅌ", true)
    wait()
    live.change("모터", true) // 완성된 글자는 조합이 끝나기 전에도 찾는다
    wait()
    expect(sent).toEqual(["모", "모터"])
  })

  it("내가 보낸 글이 늦게 돌아오면 칸을 덮지 않고, 바깥에서 바꾼 값은 칸에 넣고 기다리던 것을 버린다", () => {
    const { sent, live } = make()
    live.submit("pc")
    live.submit("pcb")
    expect(live.receive("pc")).toBeNull()
    expect(live.receive("pcb")).toBeNull()
    live.change("pcbx", false)
    expect(live.receive("")).toBe("")
    wait()
    expect(sent).toEqual(["pc", "pcb"])
  })

  it("0 건 한 줄", () => {
    expect(noMatchText(" pc ")).toBe("「pc」 와 맞는 항목이 없습니다")
  })
})
