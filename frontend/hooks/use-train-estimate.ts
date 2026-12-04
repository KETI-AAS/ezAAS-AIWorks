"use client"

import { useEffect, useState } from "react"

import { listJobs } from "@/lib/de/client"
import { elapsedText, lastElapsedSeconds } from "@/lib/training/estimate"

// 같은 모델 판의 지난 학습이 걸린 시간 글. 목록을 못 읽었거나 지난 학습이 없으면 null.
export async function loadEstimateText(versionId: number): Promise<string | null> {
  const r = await listJobs({ kinds: ["train"], statuses: ["succeeded"], limit: 200 })
  if (r.kind !== "ok") return null
  const sec = lastElapsedSeconds(r.data.items, versionId)
  return sec === null ? null : elapsedText(sec)
}

export type EstimateState = { kind: "loading" } | { kind: "done"; text: string | null }

// 판이 바뀌면 다시 읽고, 늦게 온 앞 판의 답은 버린다. 한 번만 읽는다(진행 중에는 부르지 않는다).
export function useTrainEstimate(versionId: number | null): EstimateState {
  const [state, setState] = useState<{ versionId: number; text: string | null } | null>(null)
  useEffect(() => {
    if (versionId === null) return
    let alive = true
    void loadEstimateText(versionId).then((text) => {
      if (alive) setState({ versionId, text })
    })
    return () => {
      alive = false
    }
  }, [versionId])
  if (versionId === null) return { kind: "done", text: null }
  return state !== null && state.versionId === versionId ? { kind: "done", text: state.text } : { kind: "loading" }
}
