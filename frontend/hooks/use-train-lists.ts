"use client"

import { useEffect, useState } from "react"

import type { DatasetSource } from "@/components/training/train-dataset-field"
import { isNotServed, listReadyDatasets, listTrainAlgorithms, type TrainAlgorithm } from "@/lib/de/client"

export type AlgorithmsLoaded =
  | { kind: "loading" }
  | { kind: "ok"; algorithms: TrainAlgorithm[] }
  | { kind: "fail"; message: string }

// 처음에 엔진에서 알고리즘 목록과 쓸 수 있는 데이터셋 목록을 읽는다. 데이터셋 경로가 없으면 번호 칸으로 내려간다.
export function useTrainLists() {
  const [algos, setAlgos] = useState<AlgorithmsLoaded>({ kind: "loading" })
  const [datasets, setDatasets] = useState<DatasetSource>({ kind: "loading" })
  useEffect(() => {
    let alive = true
    void listTrainAlgorithms().then((r) => {
      if (!alive) return
      if (r.kind === "ok") setAlgos({ kind: "ok", algorithms: r.data.algorithms })
      else setAlgos({ kind: "fail", message: r.kind === "wait" ? r.message : `${r.message} (${r.code})` })
    })
    void listReadyDatasets({ limit: 200 }).then((r) => {
      if (!alive) return
      if (r.kind === "ok" && r.data.items.length > 0) setDatasets({ kind: "list", items: r.data.items })
      else if (r.kind === "ok") setDatasets({ kind: "number", reason: "엔진에 쓸 수 있는 데이터셋이 없어 번호로 받는다." })
      else if (isNotServed(r)) setDatasets({ kind: "number", reason: "엔진에 데이터셋 목록 경로가 없어 번호로 받는다." })
      else setDatasets({ kind: "number", reason: `데이터셋 목록을 읽지 못해 번호로 받는다. (${r.message})` })
    })
    return () => {
      alive = false
    }
  }, [])
  return { algos, datasets }
}
