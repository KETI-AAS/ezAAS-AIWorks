// 엔진 학습 계약(TrainContractView) → 화면 줄 · 잠글 값. 순수 모듈.
// 엔진이 비운 값은 null 로 둔다 — 화면이 지어내지 않는다(부품이 「엔진이 적지 않음」을 보인다).
import type { TrainContractView, TrainParam } from "@/lib/deploy-engine/client"

import { reasonText } from "./contract-reasons"

export type ContractLines = {
  trainable: boolean
  reason: string | null
  reasonText: string | null
  algorithm: string | null
  problemType: string | null
  features: { order: number; name: string; dtype: string }[]
  target: string | null
  labels: string[] | null
  simulated: boolean
}

export function contractView(view: TrainContractView): ContractLines {
  return {
    trainable: view.trainable,
    reason: view.reason,
    reasonText: view.reason === null ? null : reasonText(view.reason),
    algorithm: view.algorithm,
    problemType: view.problem_type,
    features: view.features.map((f, i) => ({ order: i + 1, name: f.name, dtype: f.dtype })),
    target: view.target?.name ?? null,
    labels: view.target?.labels ?? null,
    simulated: view.provenance !== "real",
  }
}

// 넣기 본문에 쓰는 계약 값. 학습할 수 있고 세 값이 다 있을 때만 생긴다.
export type LockedContract = {
  versionId: number
  algorithm: string
  problemType: string
  target: string
  params: TrainParam[]
}

export function lockedFromContract(view: TrainContractView): LockedContract | null {
  if (!view.trainable || !view.algorithm || !view.problem_type || !view.target?.name) return null
  return {
    versionId: view.ai_model_version_id,
    algorithm: view.algorithm,
    problemType: view.problem_type,
    target: view.target.name,
    params: view.params,
  }
}
