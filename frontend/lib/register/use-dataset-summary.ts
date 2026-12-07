"use client"

// 데이터셋 파일을 고르면 요약만 받아 온다(0234 · 저장하지 않는다). 파일을 바꾸면 앞 파일의 늦은 답은 버린다.
import { useEffect, useState } from "react"

import { inspectDataset } from "@/lib/register/client"
import { INSPECT_MAX_BYTES, type DatasetSummary } from "@/lib/register/dataset-summary"

export type DatasetRead =
  | { state: "none" | "reading" | "too_big" | "failed" }
  | { state: "done"; summary: DatasetSummary }

export function useDatasetSummary(file: File | null): DatasetRead {
  const [answer, setAnswer] = useState<{ file: File; read: DatasetRead } | null>(null)
  useEffect(() => {
    if (!file || file.size === 0 || file.size > INSPECT_MAX_BYTES) return
    let stale = false
    void inspectDataset(file).then((r) => {
      if (stale) return
      setAnswer({ file, read: r.ok && r.data ? { state: "done", summary: r.data } : { state: "failed" } })
    })
    return () => {
      stale = true
    }
  }, [file])
  if (!file || file.size === 0) return { state: "none" }
  if (file.size > INSPECT_MAX_BYTES) return { state: "too_big" }
  return answer?.file === file ? answer.read : { state: "reading" }
}
