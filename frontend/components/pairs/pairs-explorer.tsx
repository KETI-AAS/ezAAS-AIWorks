"use client"

import { useCallback, useMemo } from "react"

import { PairCard } from "@/components/pairs/pair-card"
import { RegistryExplorer, type SortOption } from "@/components/registry/registry-explorer"
import { toAssetPairs } from "@/lib/registry/catalog-adapter"
import type { CatalogDataset, CatalogModel, CatalogPairLine } from "@/lib/registry/catalog-types"
import { pairFacetValues, pairFilterGroups } from "@/lib/registry-facets"
import { assetPairs as samplePairs, type AssetPair } from "@/lib/registry-data"
import { SHOW_SAMPLE_DATA } from "@/lib/visibility"

const sortOptions: SortOption[] = [
  { key: "latest", label: "최신순" },
  { key: "downloads", label: "내려받기순" },
  { key: "performance", label: "성능순" },
  { key: "used", label: "사용량순" },
]

// catalog: 등록 서비스 읽기 길의 진짜 짝 · 모델 · 데이터셋 줄. 진짜 줄이 앞에 오고, 예시 자료를 보이는 판(lib/visibility.ts)에서만 예시 줄이 뒤따르며 「예시」 표시가 붙는다.
// 예시를 숨긴 판에서 진짜 줄이 없으면 아무것도 그리지 않는다 — 위 「등록한 짝」 칸이 빈 상태 안내를 말한다.
export type PairsCatalog = { pairs: CatalogPairLine[]; models: CatalogModel[]; datasets: CatalogDataset[] }

// 모델 · 데이터셋 목록과 같은 틀(RegistryExplorer: 검색 · 왼쪽 필터 · 정렬)로 그린다(0143). 필터 셋(산업 분야 · 데이터 유형 · Task)과 정렬 넷은 그대로다.
export function PairsExplorer({ catalog }: { catalog?: PairsCatalog }) {
  const assetPairs = useMemo(
    () => [...(catalog ? toAssetPairs(catalog.pairs, catalog.models, catalog.datasets) : []), ...(SHOW_SAMPLE_DATA ? samplePairs : [])],
    [catalog],
  )

  const validatedCount = useMemo(() => assetPairs.filter((p) => p.validation === "Validated").length, [assetPairs])
  const downloadableCount = useMemo(() => assetPairs.filter((p) => p.downloadable).length, [assetPairs])

  const getId = useCallback((p: AssetPair) => p.id, [])
  const getSearchText = useCallback(
    (p: AssetPair) => `${p.title} ${p.description} ${p.task} ${p.framework} ${p.tags.join(" ")}`,
    [],
  )
  const sortItems = useCallback((items: AssetPair[], key: string) => {
    const sorted = [...items]
    // 성능 칸이 없는 줄(수치 없음 → NaN)은 뒤로
    const metric = (p: AssetPair) => (Number.isFinite(Number(p.metric.value)) ? Number(p.metric.value) : -1)
    switch (key) {
      case "downloads":
        sorted.sort((a, b) => b.downloads - a.downloads)
        break
      case "performance":
        sorted.sort((a, b) => metric(b) - metric(a))
        break
      case "used":
        sorted.sort((a, b) => b.stars - a.stars)
        break
      default:
        break
    }
    return sorted
  }, [])
  const renderCard = useCallback((p: AssetPair, i: number) => <PairCard pair={p} index={i} variant="featured" />, [])

  if (assetPairs.length === 0) return null
  return (
    <RegistryExplorer<AssetPair>
      title="AI Asset Pairs"
      description="표준화된 데이터셋–모델 페어를 살펴보세요. 각 페어는 하나의 AI 데이터셋과 하나의 AI 모델을 AAS 메타데이터로 연결하며, 검증된 학습 기록을 함께 제공합니다."
      searchPlaceholder="페어를 이름, Task, 프레임워크, 태그로 검색하세요"
      items={assetPairs}
      groups={pairFilterGroups}
      sortOptions={sortOptions}
      defaultSort="latest"
      countNoun="Asset Pair"
      layout="list"
      getId={getId}
      getFacetValues={pairFacetValues}
      getSearchText={getSearchText}
      sortItems={sortItems}
      renderCard={renderCard}
      headerExtra={
        <div className="flex flex-wrap gap-2">
          <StatChip label="전체" value={assetPairs.length} />
          <StatChip label="검증 완료" value={validatedCount} />
          <StatChip label="내려받기 가능" value={downloadableCount} />
        </div>
      }
    />
  )
}

function StatChip({ label, value }: { label: string; value: number }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold tabular-nums">{value.toLocaleString()}</span>
    </span>
  )
}
