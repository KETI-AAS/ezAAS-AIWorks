// 홈 「최근 등록한 모델」 줄 고르기. React 없음. 등록한 모델(읽기 길의 진짜 줄)만 — 예시 줄은 여기 들어오지 않는다(숨김이 기본).
// 정렬은 model-sort 의 최신순 그대로, 앞에서 HOME_RECENT_LIMIT 개만 자른다.
import type { Model } from "@/lib/registry-data"

import { toModel } from "./catalog-adapter"
import { modelEntryId } from "./catalog-ids"
import { datasetNameText } from "./dataset-name"
import { sortModels } from "./model-sort"
import { representativeVersionId } from "./model-links"
import type { CatalogModel } from "./catalog-types"

export const HOME_RECENT_LIMIT = 6

export type HomeModelLine = { model: Model; datasetName: string | undefined }

/** 읽기 길의 모델 줄 → 홈 카드 줄. 순서는 받은 그대로(찾기 결과는 서버 순서를 지킨다). */
export function homeModelLines(catalog: readonly CatalogModel[]): HomeModelLine[] {
  return catalog.map((c) => ({ model: toModel(c), datasetName: c.dataset ? datasetNameText(c.dataset.name) : undefined }))
}

/** 등록한 모델 최신순 앞 limit 개(기본 6). 줄마다 학습 데이터 이름을 함께 준다(없으면 undefined). */
export function recentRegisteredModels(catalog: readonly CatalogModel[], limit = HOME_RECENT_LIMIT): HomeModelLine[] {
  const names = new Map(catalog.map((c) => [modelEntryId(representativeVersionId(c)), c.dataset ? datasetNameText(c.dataset.name) : undefined]))
  return sortModels(catalog.map(toModel), "latest")
    .slice(0, limit)
    .map((model) => ({ model, datasetName: names.get(model.id) }))
}
