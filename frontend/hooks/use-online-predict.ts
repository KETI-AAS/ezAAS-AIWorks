"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import { predict } from "@/lib/de/client"
import { messageForError } from "@/lib/de/messages"
import { MAX_TOTAL_WAIT_MS, nextWait } from "@/lib/de/predict-flow"

export type PredictPhase = "idle" | "running" | "waiting" | "done" | "error"
export type PredictOutcome = {
  phase: PredictPhase
  response: Record<string, unknown> | null
  rows: Record<string, unknown>[]
  error: { code: string; message: string } | null
  // 503 도 까닭이 여럿이다(모델 켜는 중 · DE 에 못 닿음 · DB 불가). 대기 중에 그 까닭을 보인다.
  wait: { code: string; message: string } | null
}

const IDLE: PredictOutcome = { phase: "idle", response: null, rows: [], error: null, wait: null }

// servingState 가 on 으로 바뀌면 Retry-After 를 기다리지 않고 바로 다시 보낸다. onWait 은 상태를 새로 읽을 때 쓴다.
export function useOnlinePredict(
  versionId: number | null,
  compositionId: number | null,
  servingState: string | undefined,
  onWait: () => void,
) {
  const [outcome, setOutcome] = useState<PredictOutcome>(IDLE)
  const alive = useRef(true)
  const busy = useRef(false)
  const waiting = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const startedAt = useRef(0)
  const rowsRef = useRef<Record<string, unknown>[]>([])
  const onWaitRef = useRef(onWait)
  useEffect(() => {
    onWaitRef.current = onWait
  })

  const clear = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }

  const attempt = useCallback(async () => {
    if (busy.current || versionId === null || compositionId === null) return
    busy.current = true
    clear()
    const rows = rowsRef.current
    const r = await predict(versionId, compositionId, rows)
    busy.current = false
    if (!alive.current) return

    if (r.kind === "ok") {
      waiting.current = false
      const data = r.data as unknown as Record<string, unknown> | null
      if (r.status === 200 && data && Array.isArray(data.predictions)) {
        setOutcome({ phase: "done", response: data, rows, error: null, wait: null })
      } else {
        setOutcome({
          phase: "error",
          response: null,
          rows,
          error: { code: "unsupported.job", message: "추론이 작업으로 넘어갔다. 이 화면은 아직 작업 진행을 보여 주지 않는다." },
          wait: null,
        })
      }
      return
    }
    if (r.kind === "wait") {
      const decision = nextWait(Date.now() - startedAt.current, r.retryAfterSeconds)
      if (!decision.retry) {
        waiting.current = false
        setOutcome({
          phase: "error",
          response: null,
          rows,
          error: { code: "wait.timeout", message: `${MAX_TOTAL_WAIT_MS / 1000}초를 기다려도 끝나지 않았다. ${r.message}` },
          wait: null,
        })
        return
      }
      waiting.current = true
      setOutcome({ phase: "waiting", response: null, rows, error: null, wait: { code: r.code, message: r.message } })
      onWaitRef.current()
      timer.current = setTimeout(() => void attempt(), decision.delayMs)
      return
    }
    waiting.current = false
    setOutcome({
      phase: "error",
      response: null,
      rows,
      error: { code: r.code, message: r.message || messageForError(r.code, r.status) },
      wait: null,
    })
  }, [versionId, compositionId])

  const run = useCallback(
    (rows: Record<string, unknown>[]) => {
      if (busy.current || waiting.current) return
      rowsRef.current = rows
      startedAt.current = Date.now()
      setOutcome({ phase: "running", response: null, rows, error: null, wait: null })
      void attempt()
    },
    [attempt],
  )

  const reset = useCallback(() => {
    if (busy.current || waiting.current) return
    setOutcome(IDLE)
  }, [])

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      clear()
    }
  }, [])

  // on 으로 바뀐 순간에만 다시 보낸다. 이미 on 이었던 채로 기다리는 경우는 Retry-After 시계가 맡는다.
  useEffect(() => {
    if (servingState === "on" && waiting.current) void attempt()
  }, [servingState, attempt])

  return { ...outcome, run, reset }
}
