"use client"

import { useEffect, useRef, useState } from "react"

import { getPrepJobLogs } from "@/lib/deploy-engine/client"
import { appendOutput, EMPTY_OUTPUT, type OutputState } from "@/lib/training/output-lines"

const POLL_MS = 2000

export type PrepLogsView = {
  logs: OutputState
  /** 처음 읽기를 마쳤나. false 인 동안은 「줄이 없다」 고 말하지 않는다. */
  loaded: boolean
  /** 마지막 읽기가 실패했으면 그 까닭 글. 다음 읽기에서 풀린다. */
  error: string | null
}

const START: PrepLogsView = { logs: EMPTY_OUTPUT, loaded: false, error: null }

// 올리기 잡의 프로그램 출력 줄. 쌓인 줄을 줄 api 로 읽고, 잡이 도는 동안 2초마다 마지막 순번 뒤를 이어 읽는다.
// 잡이 끝나면(finished) 한 번 더 끝까지 읽고 멈춘다. 잡이 바뀌면(다시 준비) 처음부터 다시 읽는다.
// 학습 · 추론은 SSE 줄 흐름을 쓰지만 준비 잡은 상태 흐름(use-prep-job)이 따로 있어, 줄은 이어 읽기만으로 둔다 — 끊겨도 다음 읽기가 이어 받는다.
export function usePrepLogs(jobId: number | null, finished: boolean, enabled = true): PrepLogsView {
  const [view, setView] = useState<PrepLogsView>(START)
  const finishedRef = useRef(finished)
  const readNow = useRef<(() => void) | null>(null)
  finishedRef.current = finished

  useEffect(() => {
    if (!enabled || jobId === null) return
    let alive = true
    let timer: number | null = null
    let busy = false
    let again = false
    let output = EMPTY_OUTPUT
    setView(START)

    // 쌓인 줄을 more=false 가 될 때까지 읽는다. 읽다 실패하면 받은 데까지만 두고 까닭을 돌려준다.
    const readAll = async (): Promise<string | null> => {
      for (;;) {
        const r = await getPrepJobLogs(jobId, output.lastSeq)
        if (!alive) return null
        if (r.kind !== "ok") return r.message
        const before = output.lastSeq
        output = appendOutput(output, r.data)
        if (!r.data.more || output.lastSeq === before) return null
      }
    }

    const tick = async () => {
      if (busy) {
        again = true // 읽는 중에 끝났다는 알림이 오면 끝나는 대로 한 번 더 읽는다
        return
      }
      busy = true
      if (timer !== null) window.clearTimeout(timer)
      timer = null
      const error = await readAll()
      busy = false
      if (!alive) return
      setView({ logs: output, loaded: true, error })
      if (again) {
        again = false
        void tick()
      } else if (!finishedRef.current) {
        timer = window.setTimeout(() => void tick(), POLL_MS)
      }
    }
    readNow.current = () => void tick()
    void tick()
    return () => {
      alive = false
      readNow.current = null
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [jobId, enabled])

  // 잡이 끝난 순간 마지막 줄까지 한 번 더 읽는다.
  useEffect(() => {
    if (finished) readNow.current?.()
  }, [finished])

  return view
}
