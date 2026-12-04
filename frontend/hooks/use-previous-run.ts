"use client"

import { useEffect, useState } from "react"

import { getTrainRunReport, listJobs, type TrainRunReport } from "@/lib/de/client"
import type { CompareView } from "@/lib/training/compare"
import { loadCompareView } from "@/lib/training/previous-run"

// 이번 학습 보고가 오면 같은 판의 앞 학습을 찾아 맞댄다. 보고가 없으면(아직 · 실패) 읽지 않는다.
// 판 · 잡이 바뀌면 다시 읽고 늦게 온 앞 응답은 버린다.
export function usePreviousRun(jobId: number, versionId: number | null, current: TrainRunReport | null) {
  const [view, setView] = useState<CompareView | null>(null)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (current === null) return
    let alive = true
    setLoading(true)
    void loadCompareView(jobId, versionId, current, { listJobs, getReport: getTrainRunReport }).then((v) => {
      if (!alive) return
      setView(v)
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [jobId, versionId, current])
  return { view, loading }
}
