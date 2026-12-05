// 목록 정렬에 쓰는 값. React 없음. 값이 없는 줄은 undefined — 그 값을 가진 줄이 하나도 없는 정렬 단추는 보이지 않는다.
import { datasetSampleCount } from "@/lib/registry-facets"
import { isCatalogId } from "@/lib/registry/catalog-ids"
import { usageOf } from "@/lib/registry/model-sort"
import type { AssetPair, Dataset, Model } from "@/lib/registry-data"

const finite = (v: number): number | undefined => (Number.isFinite(v) ? v : undefined)

export function modelSortValue(m: Model, key: string): number | undefined {
  if (key === "performance") return m.metricsMeasured === false ? undefined : finite(m.accuracy)
  if (key === "usage") return usageOf(m)
  return undefined
}

// 「건수순」은 v1 정렬(982659c) 그대로 건수가 많은 것부터다. 건수가 없는 줄은 값이 없다.
// 진짜(DB) 데이터셋은 사용량 값이 없다.
export function datasetSortValue(d: Dataset, key: string): number | undefined {
  if (key === "count") return /[0-9]/.test(d.totalSamples) ? datasetSampleCount(d) : undefined
  if (key === "usage") return isCatalogId(d.id) ? undefined : d.downloads
  return undefined
}

// 진짜(DB) 짝의 성능은 모델 정확도만 견준다 — RMSE · R² 처럼 뜻이 다른 지표를 한 줄로 세우면 순서가 거짓이다.
export function pairSortValue(p: AssetPair, key: string): number | undefined {
  const fromDb = isCatalogId(p.id)
  if (key === "performance") return fromDb ? finite(p.model.accuracy / 100) : finite(Number(p.metric.value))
  if (key === "downloads") return fromDb ? undefined : p.downloads
  if (key === "used") return fromDb ? undefined : p.stars
  return undefined
}

/** 「최신순」은 늘 있고, 나머지는 값이 있는 줄이 하나라도 있을 때만. */
export function availableSorts<T, O extends { key: string }>(options: readonly O[], items: readonly T[], valueOf: (item: T, key: string) => number | undefined): O[] {
  return options.filter((o) => o.key === "latest" || items.some((item) => valueOf(item, o.key) !== undefined))
}
