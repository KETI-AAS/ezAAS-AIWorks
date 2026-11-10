"use client"

import { useEffect, useState } from "react"

import { getTrainRunReport, type TrainRunReport } from "@/lib/de/client"

export type ReportError = { message: string; code: string }

// 잡 상태가 바뀔 때마다 엔진 보고를 다시 읽는다. 상태가 더 바뀌지 않으면(끝난 뒤) 더 읽지 않는다.
export function useTrainReport(jobId: number, status: string | null) {
  const [report, setReport] = useState<TrainRunReport | null>(null)
  const [error, setError] = useState<ReportError | null>(null)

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
  }, [jobId, status])

  return { report, error }
}
