"use client"

import { useCallback, useEffect, useState } from "react"

import { getTrainRunReport, type TrainRunReport } from "@/lib/deploy-engine/client"

export type ReportError = { message: string; code: string }

// 잡 상태가 바뀔 때마다 엔진 보고를 다시 읽는다. 상태가 더 바뀌지 않으면(끝난 뒤) 더 읽지 않는다.
// reload 는 등록처럼 상태가 안 바뀌는 일이 끝난 뒤 보고를 한 번 더 읽게 한다.
export function useTrainReport(jobId: number, status: string | null) {
  const [report, setReport] = useState<TrainRunReport | null>(null)
  const [error, setError] = useState<ReportError | null>(null)
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (status === null) return
    let alive = true
    void getTrainRunReport(jobId).then((r) => {
      if (!alive) return
      if (r.kind === "ok") {
        setReport(r.data)
        setError(null)
      } else {
        setError({ message: r.message, code: r.code })
      }
    })
    return () => {
      alive = false
    }
  }, [jobId, status, tick])

  return { report, error, reload }
}
