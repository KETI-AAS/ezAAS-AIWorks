// 학습 데이터셋이 하나도 없을 때(엔진 목록이 비었을 때) 그 까닭 글. 순수 모듈.
// 학습 1단계 칸(DatasetField) · 6단계 「학습 시작」 꺼진 까닭(blockedReason)이 같은 글을 쓴다.
// 등록 행의 training_dataset 으로 까닭을 알면 등록 결과 화면과 같은 한 줄을 내고, 모르면 일반 문장을 낸다.
import type { DatasetSource } from "@/components/training/train-dataset-field"
import { trainingDatasetLine, type TrainingDatasetInfo } from "@/lib/register/training-dataset-line"

export const NO_DATASET_TEXT = "이 모델 버전에 맞는 학습 데이터셋이 없습니다."

/** 이어지지 않은 까닭을 아는 경우(열 어긋남 · 이어지지 않음 · 이어 붙이기 실패)의 한 줄. 이어졌다고 하거나 모르면 null. */
export function registrationReasonLine(info: TrainingDatasetInfo | null | undefined, versionId: number): string | null {
  if (!info || info.state === "linked") return null
  return trainingDatasetLine(info, versionId)
}

/** 목록이 비었을 때만 까닭 글을 등록 행의 까닭으로 바꾼다. 다른 상태는 그대로. */
export function withRegistrationReason(d: DatasetSource, info: TrainingDatasetInfo | null | undefined, versionId: number | null): DatasetSource {
  if (d.kind !== "empty" || versionId === null) return d
  const line = registrationReasonLine(info, versionId)
  return line === null ? d : { kind: "empty", reason: line }
}
