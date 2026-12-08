// 모델 목록 정렬. React 없음.
// 정렬에 쓰는 값이 없는 줄은 값이 있는 줄 뒤로 가고, 그 줄끼리는 들어온 순서를 지킨다(값이 없는데 순서가 바뀌어 보이지 않게).
import { modelDate, modelStats } from "@/lib/registry-facets"
import { isCatalogId } from "@/lib/registry/catalog-ids"
import type { Model } from "@/lib/registry-data"

/** 값이 큰 줄이 앞. 값이 없으면(undefined · NaN) 뒤로 보내고 같은 값 · 값 없는 줄끼리는 들어온 순서 그대로. */
export function sortByValueDesc<T>(items: readonly T[], valueOf: (item: T) => number | undefined): T[] {
  const keyed = items.map((item, index) => {
    const v = valueOf(item)
    return { item, index, v: v === undefined || !Number.isFinite(v) ? null : v }
  })
  keyed.sort((a, b) => {
    if (a.v === null || b.v === null) return a.v === b.v ? a.index - b.index : a.v === null ? 1 : -1
    return b.v - a.v || a.index - b.index
  })
  return keyed.map((k) => k.item)
}

// 사용량: 등록 서비스에는 아직 사용량 값이 없다 — 견본 줄의 값(registry-facets 의 고정 숫자)만 있고, 진짜 줄은 값 없음이다.
export const usageOf = (m: Model): number | undefined => (isCatalogId(m.id) ? undefined : modelStats(m).usage)

export function sortModels(items: readonly Model[], key: string): Model[] {
  switch (key) {
    case "performance":
      return sortByValueDesc(items, (m) => m.accuracy)
    case "usage":
      return sortByValueDesc(items, usageOf)
    default:
      // 최신순: 진짜 줄은 마지막 버전이 생긴 시각(sortTime), 예시 줄은 날짜 칸. 날짜가 없는 줄(빈 글)은 가장 뒤. 같은 때는 들어온 순서.
      return sortByValueDesc(items, (m) => {
        if (m.sortTime !== undefined) return m.sortTime
        const d = modelDate(m)
        return d ? Date.parse(d) : undefined
      })
  }
}
