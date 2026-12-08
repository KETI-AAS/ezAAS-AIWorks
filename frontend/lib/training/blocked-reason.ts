// 「학습 시작」 이 꺼진 까닭 한 줄 + 사람이 할 일(검수 45 · 60). 순수 모듈.
// 단추는 이 함수가 null 이 아닐 때만 꺼진다 — 꺼지는 조건과 까닭 글이 따로 놀지 않게 한 곳에서 판단한다.
import type { DatasetSource } from "@/components/training/train-dataset-field"
import type { TrainContractState } from "@/hooks/use-train-contract"
import type { AlgorithmsLoaded } from "@/hooks/use-train-lists"

import type { TrainingDatasetInfo } from "@/lib/register/training-dataset-line"

import { reasonText } from "./contract-reasons"
import { NO_DATASET_TEXT, registrationReasonLine } from "./empty-dataset-text"
import { lockedFromContract } from "./train-contract"

// go: 곁에 둘 이동 단추. step1 = 학습 1단계(모델 고르기), register = 자산 등록 화면.
export type Blocked = { text: string; fix: string; go: "step1" | "register" | null }

type Fix = Pick<Blocked, "fix" | "go">

// 엔진 학습 계약의 「학습할 수 없는 까닭」 낱말 → 사람이 할 일. 열쇠는 contract-reasons 의 REASON_TEXT 와 같다(시험이 맞댄다).
export const REASON_FIX: Record<string, Fix> = {
  not_prepared: { fix: "등록 검사가 끝난 뒤 다시 여세요. 검사 상태는 모델 상세에 보입니다.", go: null },
  not_tabular: { fix: "1단계에서 표 데이터 모델을 고르세요.", go: "step1" },
  no_features: { fix: "열 이름이 든 머리줄이 있는 기준 입력으로 모델을 다시 등록하세요.", go: "register" },
  feature_type_unsupported: { fix: "피처 열이 모두 숫자인 기준 입력으로 모델을 다시 등록하세요.", go: "register" },
  target_missing: { fix: "등록 2단계에서 타깃 열을 하나 적어 모델을 다시 등록하세요.", go: "register" },
  problem_type_missing: { fix: "등록 2단계 AAS 묶음의 문제 유형 (Problem type) 에서 분류 / 회귀를 골라 모델을 다시 등록하세요.", go: "register" },
  labels_missing: { fix: "등록 2단계에서 라벨을 문제 유형에 맞게(이진 2개 · 다중 3개 이상) 적어 다시 등록하세요.", go: "register" },
  algorithm_unknown: { fix: "1단계에서 지원하는 알고리즘의 모델을 고르세요.", go: "step1" },
  class_unsupported: { fix: "1단계에서 지원하는 알고리즘의 모델을 고르세요.", go: "step1" },
  problem_type_unsupported: { fix: "1단계에서 다른 모델을 고르세요.", go: "step1" },
}

const UNKNOWN_FIX: Fix = { fix: "1단계에서 다른 모델을 고르거나 1단계에 보이는 까닭 낱말을 관리자에게 알려 주세요.", go: "step1" }
const RELOAD = "화면을 새로 고치세요. 계속되면 관리자에게 알려 주세요."
const WAIT = "잠시 기다리세요."

export function reasonFix(word: string): Fix {
  return Object.hasOwn(REASON_FIX, word) ? REASON_FIX[word] : UNKNOWN_FIX
}

export type BlockedInput = {
  busy: boolean
  algos: AlgorithmsLoaded
  // 모델 목록이 막힌 글(등록 서버에 못 닿음 · 등록한 모델 없음). 없으면 null.
  modelBlock: string | null
  modelsReachable: boolean
  versionId: number | null
  contract: TrainContractState
  datasets: DatasetSource
  // 고른 모델 버전의 등록 행이 말하는 「학습 데이터셋으로 이어졌나」(0245). 모르면 없음 · null — 일반 문장을 낸다.
  trainingDataset?: TrainingDatasetInfo | null
}

export function blockedReason(p: BlockedInput): Blocked | null {
  if (p.busy) return { text: "학습 시작 요청을 보내는 중입니다.", fix: WAIT, go: null }
  if (p.modelBlock !== null) {
    return p.modelsReachable
      ? { text: p.modelBlock, fix: "자산 등록에서 모델을 먼저 등록하세요.", go: "register" }
      : { text: p.modelBlock, fix: RELOAD, go: null }
  }
  if (p.versionId === null) return { text: "모델을 고르지 않았습니다.", fix: "1단계에서 모델을 고르세요.", go: "step1" }
  if (p.algos.kind === "loading") return { text: "알고리즘 목록을 불러오는 중입니다.", fix: WAIT, go: null }
  if (p.algos.kind === "fail") return { text: `알고리즘 목록을 불러오지 못했습니다. ${p.algos.message}`, fix: RELOAD, go: null }
  if (p.contract.kind === "fail") return { text: `학습 스키마를 불러오지 못했습니다. ${p.contract.message}`, fix: RELOAD, go: null }
  // 다른 모델 버전의 계약이 한 번 남아 있으면 아직 읽는 중으로 본다.
  if (p.contract.kind !== "ok" || p.contract.view.ai_model_version_id !== p.versionId) {
    return { text: "학습 스키마를 불러오는 중입니다.", fix: WAIT, go: null }
  }
  const view = p.contract.view
  if (lockedFromContract(view) === null) {
    if (view.reason !== null) return { text: `이 모델 버전은 학습할 수 없습니다. ${reasonText(view.reason)}`, ...reasonFix(view.reason) }
    return { text: "이 모델 버전은 학습할 수 없습니다. 학습 스키마에 알고리즘 · 문제 유형 · 타깃 열 가운데 빈 것이 있습니다.", ...UNKNOWN_FIX }
  }
  return datasetBlocked(p.datasets, p.versionId, p.trainingDataset ?? null)
}

// 등록 서비스는 올린 데이터셋 파일의 열이 모델과 맞으면 학습 데이터셋으로 이어 둔다(0245). 비어 있으면 까닭은 등록 행이 안다.
const EMPTY_FIX: Fix = {
  fix: "등록 때 올린 데이터셋 파일의 열이 모델과 다를 때 · 데이터셋 없이 등록했을 때 학습 데이터셋이 생기지 않습니다. 열을 모델 입력 · 타깃에 맞춘 데이터셋 파일로 모델을 다시 등록하세요.",
  go: "register",
}
const EMPTY_FIX_BY_STATE: Partial<Record<TrainingDatasetInfo["state"], Fix>> = {
  column_mismatch: { fix: "열을 모델 입력 · 타깃에 맞춘 데이터셋 파일로 모델을 다시 등록하세요.", go: "register" },
  link_failed: { fix: "관리자에게 알려 주세요.", go: null },
}

function datasetBlocked(d: DatasetSource, versionId: number, info: TrainingDatasetInfo | null): Blocked | null {
  switch (d.kind) {
    case "list":
      return null
    case "idle":
    case "loading":
      return { text: "학습 데이터셋 목록을 불러오는 중입니다.", fix: WAIT, go: null }
    case "empty": {
      const line = registrationReasonLine(info, versionId)
      if (line === null || info === null) return { text: NO_DATASET_TEXT, ...EMPTY_FIX }
      return { text: line, ...(EMPTY_FIX_BY_STATE[info.state] ?? EMPTY_FIX) }
    }
    case "blocked":
      return { text: d.reason, fix: "관리자에게 알려 주세요.", go: null }
    case "fail":
      return { text: `학습 데이터셋 목록을 불러오지 못했습니다. ${d.message}`, fix: RELOAD, go: null }
  }
}
