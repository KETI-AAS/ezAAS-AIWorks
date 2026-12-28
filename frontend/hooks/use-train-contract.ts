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
  const [got, setGot] = useState<{ of: number; state: TrainContractState } | null>(null)
  useEffect(() => {
    setGot(null)
    if (versionId === null) return
    let alive = true
    void getTrainContract(versionId).then((r) => {
      if (!alive) return
      const state: TrainContractState =
        r.kind !== "ok"
          ? { kind: "fail", message: r.message, code: r.kind === "error" ? r.code : null }
          : r.data.ai_model_version_id === versionId
            ? { kind: "ok", view: r.data }
            : { kind: "fail", message: "AI 엔진이 다른 모델 버전의 정보를 돌려보냈습니다.", code: null }
      setGot({ of: versionId, state })
    })
    return () => {
      alive = false
    }
  }, [versionId])
  if (versionId === null) return { kind: "idle" }
  // 판을 바꾼 직후의 첫 그리기에도 앞 판의 답을 내지 않는다.
  return got?.of === versionId ? got.state : { kind: "loading" }
}
