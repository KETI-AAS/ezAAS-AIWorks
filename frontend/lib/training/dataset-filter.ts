// 고른 모델 판으로 만든 데이터셋만 남긴다. 순수 모듈.
// 엔진이 데이터셋을 만든 모델 판(build_ai_model_version_id)을 안 주는 옛 줄이 하나라도 있으면 거르지 못하므로
// 거르지 않은 목록을 보이지 않고 막는다.
import type { ReadyDatasetItem } from "@/lib/deploy-engine/client"

export type DatasetsForVersion =
  | { kind: "blocked"; reason: string }
  | { kind: "empty"; reason: string }
  | { kind: "list"; items: ReadyDatasetItem[] }

export const NO_BUILD_VERSION = "엔진이 데이터셋을 만든 모델 버전을 알려 주지 않아 고를 수 없습니다."
export const NO_DATASET_FOR_VERSION = "이 모델 버전으로 만든 학습 데이터가 없습니다."

export function datasetsForVersion(items: ReadyDatasetItem[], versionId: number): DatasetsForVersion {
  if (items.some((d) => d.build_ai_model_version_id === undefined)) return { kind: "blocked", reason: NO_BUILD_VERSION }
  const mine = items.filter((d) => d.build_ai_model_version_id === versionId)
  return mine.length === 0 ? { kind: "empty", reason: NO_DATASET_FOR_VERSION } : { kind: "list", items: mine }
}
