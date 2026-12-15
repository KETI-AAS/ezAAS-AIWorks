"use client"

import { AlertCircle } from "lucide-react"
import { useCallback } from "react"

import { DatasetCard } from "@/components/registry-engine/registry/dataset-card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { RegistryExplorer, type SortOption } from "@/components/registry-engine/registry/registry-explorer"
import { datasets as sampleDatasets, type Dataset } from "@/lib/registry-data"
import {
  datasetFacetValues,
  datasetFilterGroups,
  datasetSampleCount,
} from "@/lib/registry-facets"

const sortOptions: SortOption[] = [
  { key: "latest", label: "최신순" },
  { key: "performance", label: "성능순" },
  { key: "usage", label: "사용량순" },
]

/**
 * items: 실제 연결 모드에서 페이지(서버)가 DB 에서 읽어 넘기는 데이터셋 목록. 없으면 예시 데이터.
 * usedBy: 데이터셋 id → 연계 모델(쌍) 수. catalogError: DB 목록을 읽지 못한 까닭.
 */
export function DatasetExplorer({
  items,
  usedBy,
  catalogError,
}: { items?: Dataset[]; usedBy?: Record<string, number>; catalogError?: string } = {}) {
  const datasets = items ?? sampleDatasets
  const getId = useCallback((d: Dataset) => d.id, [])
  const getFacetValues = useCallback((d: Dataset) => datasetFacetValues(d), [])
  const getSearchText = useCallback(
    (d: Dataset) => `${d.name} ${d.description} ${d.task} ${d.industry} ${d.tags.join(" ")}`,
    [],
  )
  const sortItems = useCallback((items: Dataset[], key: string) => {
    const sorted = [...items]
    switch (key) {
      case "performance":
        sorted.sort((a, b) => datasetSampleCount(b) - datasetSampleCount(a))
        break
      case "usage":
        sorted.sort((a, b) => b.downloads - a.downloads)
        break
      default:
        sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    }
    return sorted
  }, [])
  const renderCard = useCallback(
    (d: Dataset, i: number) => <DatasetCard dataset={d} index={i} usedBy={usedBy?.[d.id]} />,
    [usedBy],
  )

  return (
    <RegistryExplorer<Dataset>
      title="AI 데이터셋"
      eyebrow="AI DATASETS"
      description="AI 모델 학습에 사용된 데이터셋입니다. 적용 작업, 데이터 유형, 활용 분야 등 여러 조건을 조합해 원하는 데이터셋을 탐색하세요."
      searchPlaceholder="데이터셋 이름, 태그, 활용 분야로 검색하세요"
      items={datasets}
      groups={datasetFilterGroups}
      sortOptions={sortOptions}
      defaultSort="latest"
      countNoun="데이터셋"
      getId={getId}
      getFacetValues={getFacetValues}
      getSearchText={getSearchText}
      sortItems={sortItems}
      renderCard={renderCard}
      notice={
        catalogError ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>등록된 데이터셋 목록을 불러오지 못했습니다</AlertTitle>
            <AlertDescription>{catalogError}</AlertDescription>
          </Alert>
        ) : undefined
      }
      emptyTitle={items ? "등록된 데이터셋이 없습니다" : undefined}
      emptyDescription={items ? "AI 자산 등록에서 모델을 등록하면 학습 데이터셋이 함께 표시됩니다." : undefined}
    />
  )
}
