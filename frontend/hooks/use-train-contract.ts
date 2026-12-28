"use client"

import { useEffect, useState } from "react"

import { getModelVersion, getTrainContract, type ModelVersionStatus, type TrainContractView } from "@/lib/deploy-engine/client"
import { trainBlock, type TrainBlock } from "@/lib/training/train-block"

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

/** open = 막지 않는다(학습할 수 있거나, 판정을 읽지 못했거나, 고른 것이 없다). */
export type TrainGate = { kind: "open" } | { kind: "checking" } | ({ kind: "blocked" } & TrainBlock)

export function useTrainGate(versionId: number | null, contract: TrainContractState): TrainGate {
  const view = contract.kind === "ok" ? contract.view : null
  const needsDetail = view?.reason === "not_prepared"
  const [detail, setDetail] = useState<{ of: number; value: ModelVersionStatus | null } | null>(null)
  useEffect(() => {
    setDetail(null)
    if (!needsDetail || versionId === null) return
    let alive = true
    void getModelVersion(versionId).then((r) => {
      if (alive) setDetail({ of: versionId, value: r.kind === "ok" ? r.data : null })
    })
    return () => {
      alive = false
    }
  }, [versionId, needsDetail])
  if (versionId === null || contract.kind === "fail") return { kind: "open" }
  if (view === null) return { kind: "checking" }
  if (needsDetail && detail?.of !== versionId) return { kind: "checking" }
  const block = trainBlock(view, needsDetail ? (detail?.value ?? null) : null)
  return block ? { kind: "blocked", ...block } : { kind: "open" }
}
