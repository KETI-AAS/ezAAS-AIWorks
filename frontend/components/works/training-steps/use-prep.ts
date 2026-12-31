"use client"

import { useEffect, useRef, useState } from "react"

import { EMPTY_PREP, type PrepPort, type PrepState } from "@/lib/works/train/prep-state"

/**
 * 학습 2 · 3단계 포트 하나를 쥐고, 돌고 있는 일을 끝날 때까지 스스로 다시 읽는다.
 * 쉬는 법은 포트가 준다(pause). 이 파일에는 타이머가 없다. 새 포트로 바꾸거나 비우면 앞 포트의 늦은 답은 버린다.
 */
export function usePrep() {
  const port = useRef<PrepPort | null>(null)
  const [state, setState] = useState<PrepState>(EMPTY_PREP)
  // 읽은 값이 같은 객체여도 다음 읽기가 이어지도록 센다.
  const [tick, setTick] = useState(0)

  const adopt = (from: PrepPort, next: PrepState) => {
    if (port.current !== from) return
    setState(next)
    setTick((n) => n + 1)
  }

  /** 포트를 바꿔 쥔다. null 이면 비운다. */
  const attach = (next: PrepPort | null) => {
    port.current = next
    setState(EMPTY_PREP)
  }

  /** 지금 포트로 일 하나를 시작한다(포트가 곧 돌려주는 상태를 받는다). 포트가 없으면 아무것도 하지 않는다. */
  const run = (job: (p: PrepPort) => Promise<PrepState>) => {
    const from = port.current
    if (!from) return
    void job(from).then((next) => adopt(from, next))
  }

  useEffect(() => {
    const from = port.current
    if (!state.running || !from?.pause) return
    let live = true
    from.pause().then(async () => {
      if (!live || port.current !== from) return
      adopt(from, await from.read())
    })
    return () => {
      live = false
    }
    // adopt · port 는 렌더마다 새로 만들어지지만 같은 ref 를 본다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.running, tick])

  return { state, attach, run }
}
