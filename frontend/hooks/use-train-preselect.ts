"use client"

import { useMemo } from "react"

import { planPreselect, resolvePreselect, type PreselectArg, type PreselectResult } from "@/lib/training/preselect"

import { useTrainContract } from "./use-train-contract"

// 학습 시작 주소가 가리킨 모델 버전의 학습 계약을 읽어, 고를 짝 또는 고르지 않은 까닭을 낸다(0168).
export function useTrainPreselect(arg: PreselectArg, rows: { composition: number; versionId: number }[] | null): PreselectResult {
  const plan = useMemo(() => planPreselect(arg, rows), [arg, rows])
  const contract = useTrainContract(plan.kind === "check" ? plan.versionId : null)
  return resolvePreselect(plan, contract)
}
