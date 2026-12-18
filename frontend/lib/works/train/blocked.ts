/** 「학습 시작」 이 꺼진 까닭 · 할 일 · 갈 곳. 단추는 이 함수가 null 일 때만 켜진다. 순수 함수. */
import type { TrainModelInfo } from "@/lib/data-source/contract"

import { paramError, paramLabel, seedError, splitError, splitMethodError, thresholdError, type TrainForm } from "./settings"

export type BlockedGo = "model" | "data" | "prep" | "register" | null
export type Blocked = { text: string; fix: string; go: BlockedGo }

type Reason = { text: string; fix: string; go: BlockedGo }

/** 엔진 학습 계약의 「학습할 수 없는 까닭」 낱말. */
export const REASONS: Record<string, Reason> = {
  not_prepared: { text: "등록 검사가 끝나지 않았어요.", fix: "검사가 끝난 뒤 다시 열어 주세요.", go: null },
  not_tabular: { text: "표 데이터 모델만 학습할 수 있어요.", fix: "1단계에서 표 데이터 모델을 골라 주세요.", go: "model" },
  no_features: { text: "모델의 입력 열 정보가 없어요.", fix: "머리줄이 있는 기준 입력으로 모델을 다시 등록해 주세요.", go: "register" },
  feature_type_unsupported: { text: "숫자가 아닌 입력 열이 있어요.", fix: "입력 열이 모두 숫자인 기준 입력으로 모델을 다시 등록해 주세요.", go: "register" },
  target_missing: { text: "맞히는 열이 하나로 정해지지 않았어요.", fix: "맞히는 열을 하나 적어 모델을 다시 등록해 주세요.", go: "register" },
  problem_type_missing: { text: "문제 종류(분류 · 회귀)가 정해지지 않았어요.", fix: "문제 종류를 골라 모델을 다시 등록해 주세요.", go: "register" },
  labels_missing: { text: "분류 값의 수가 문제 종류와 맞지 않아요.", fix: "분류 값을 문제 종류에 맞게(이진 2개 · 다중 3개 이상) 적어 다시 등록해 주세요.", go: "register" },
  algorithm_unknown: { text: "지원하는 알고리즘이 아니에요.", fix: "1단계에서 다른 모델을 골라 주세요.", go: "model" },
  class_unsupported: { text: "이 모델 종류는 지원하는 알고리즘에 없어요.", fix: "1단계에서 다른 모델을 골라 주세요.", go: "model" },
  problem_type_unsupported: { text: "이 알고리즘은 이 문제 종류를 학습하지 못해요.", fix: "1단계에서 다른 모델을 골라 주세요.", go: "model" },
}

/**
 * dataset: 학습 데이터를 어디서 얻는가. pick = 엔진 목록에서 고른다(견본). made = 2 · 3단계에서 올려 만든 것을 쓴다(실제) —
 * 이때 열 짝은 3단계에서 엔진이 이미 보았으므로 따로 세지 않고, 목록은 보지 않고, 만든 데이터셋이 없으면 2단계로 보낸다.
 */
export function blockedReason(p: { info: TrainModelInfo | null; form: TrainForm; unmapped: number; canRun: boolean; dataset?: "pick" | "made" }): Blocked | null {
  const { info, form } = p
  if (info === null) return { text: "이 모델의 학습 정보가 아직 없어요.", fix: "1단계에서 표 데이터 모델을 골라 주세요.", go: "model" }
  const c = info.contract
  if (!c.trainable || !c.algorithm || !c.problem_type || !c.target?.name) {
    if (c.reason !== null && Object.hasOwn(REASONS, c.reason)) return REASONS[c.reason]
    return { text: "이 모델은 학습할 수 없어요.", fix: "1단계에서 다른 모델을 골라 주세요.", go: "model" }
  }
  if (!p.canRun) return { text: "AI 엔진이 아직 연결되지 않았어요.", fix: "연결된 뒤에 학습할 수 있어요.", go: null }
  const made = p.dataset === "made"
  if (!made && p.unmapped > 0) return { text: `모델 입력 ${p.unmapped}칸에 짝지은 열이 없어요.`, fix: "3단계 「AI 모델 입력에 맞추기」 에서 열을 골라 주세요.", go: "prep" }
  if (made && form.datasetId === null) return { text: "학습 데이터를 아직 만들지 않았어요.", fix: "2단계에서 파일을 올리고, 3단계에서 학습 데이터를 만들어 주세요.", go: "data" }
  if (!made && info.datasets.length === 0) return { text: "이 모델로 학습할 데이터셋이 없어요.", fix: "데이터 파일과 함께 모델을 등록하면 생겨요.", go: "register" }
  if (!made && form.datasetId === null) return { text: "학습 데이터를 고르지 않았어요.", fix: "아래 「학습 데이터」 에서 골라 주세요.", go: null }
  for (const param of c.params) {
    const error = paramError(param, form.params[param.name] ?? "")
    if (error) return { text: `${paramLabel(c.algorithm, param.name)} 값을 쓸 수 없어요.`, fix: error, go: null }
  }
  const split = splitError(form.split)
  if (split) return { text: "데이터 분할 비율을 쓸 수 없어요.", fix: split, go: null }
  const method = splitMethodError(form, info)
  if (method) return { text: "나누는 방식을 쓸 수 없어요.", fix: method, go: null }
  const seed = seedError(form.seed)
  if (seed) return { text: "나누는 순서 값(Seed)을 쓸 수 없어요.", fix: seed, go: null }
  const threshold = thresholdError(form, info)
  if (threshold) return { text: "합격 문턱이 비어 있어요.", fix: threshold, go: null }
  return null
}

/** 시작 요청을 엔진이 거절했을 때의 글. */
export function startRefusal(code: string): string {
  return code === "training.env_profile_missing" ? "이 알고리즘의 실행 환경이 없어요. 관리자에게 알려 주세요." : "학습을 시작하지 못했어요. 설정을 확인하고 다시 해 주세요."
}
