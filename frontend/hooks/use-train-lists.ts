"use client"

import { useEffect, useState } from "react"

import type { DatasetSource } from "@/components/deploy-engine/training/train-dataset-field"
import { listReadyDatasets, listTrainAlgorithms, type TrainAlgorithmList } from "@/lib/deploy-engine/client"
import { datasetsForVersion } from "@/lib/training/dataset-filter"

export type AlgorithmsLoaded =
  | { kind: "loading" }
  | { kind: "ok"; list: TrainAlgorithmList }
  | { kind: "fail"; message: string }

// 처음에 엔진에서 알고리즘 목록을 읽고, 데이터셋 목록은 고른 모델 판이 정해진 뒤 그 판으로 읽는다.
// 판이 바뀌면 다시 읽고 늦게 온 앞 판의 응답은 버린다. 목록을 못 읽으면 번호로 받는 길 없이 실패로 둔다.
export function useTrainLists(versionId: number | null) {
  const [algos, setAlgos] = useState<AlgorithmsLoaded>({ kind: "loading" })
  const [datasets, setDatasets] = useState<DatasetSource>({ kind: "idle" })
  useEffect(() => {
    let alive = true
    void listTrainAlgorithms().then((r) => {
      if (!alive) return
      if (r.kind === "ok") setAlgos({ kind: "ok", list: r.data })
      else setAlgos({ kind: "fail", message: r.kind === "wait" ? r.message : `${r.message} (${r.code})` })
    })
    return () => {
      alive = false
    }
  }, [])
  useEffect(() => {
    if (versionId === null) {
      setDatasets({ kind: "idle" })
      return
    }
    let alive = true
    setDatasets({ kind: "loading" })
    void listReadyDatasets({ limit: 200, aiModelVersionId: versionId }).then((r) => {
      if (!alive) return
      if (r.kind === "ok") setDatasets(datasetsForVersion(r.data.items, versionId))
      else setDatasets({ kind: "fail", message: r.message, code: r.kind === "error" ? r.code : null })
    })
    return () => {
      alive = false
    }
  }, [versionId])
  return { algos, datasets }
}
