"use client"

import { useEffect, useState } from "react"

import { getTrainContract, type TrainContractView } from "@/lib/deploy-engine/client"

export type TrainContractState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ok"; view: TrainContractView }
  | { kind: "fail"; message: string; code: string | null }

// 판 번호가 바뀌면 다시 읽는다. 늦게 온 앞 판의 응답은 버리고, 다른 판 번호의 계약은 ok 로 받지 않는다.
export function useTrainContract(versionId: number | null): TrainContractState {
  const [state, setState] = useState<TrainContractState>({ kind: "idle" })
  useEffect(() => {
    if (versionId === null) {
      setState({ kind: "idle" })
      return
    }
    let alive = true
    setState({ kind: "loading" })
    void getTrainContract(versionId).then((r) => {
      if (!alive) return
      if (r.kind === "ok" && r.data.ai_model_version_id === versionId) setState({ kind: "ok", view: r.data })
      else if (r.kind === "ok") setState({ kind: "fail", message: "AI 엔진이 다른 모델 버전의 정보를 돌려보냈습니다.", code: null })
      else setState({ kind: "fail", message: r.message, code: r.kind === "error" ? r.code : null })
    })
    return () => {
      alive = false
    }
  }, [versionId])
  return state
}
