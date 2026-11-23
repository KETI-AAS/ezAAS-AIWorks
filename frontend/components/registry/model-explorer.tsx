"use client"

import { useCallback, useMemo } from "react"

import { ModelCard } from "@/components/registry/model-card"
import { RegistryExplorer, type SortOption } from "@/components/registry/registry-explorer"
import { models, type Model } from "@/lib/registry-data"
import { modelDate, modelFacetValues, modelFilterGroups, modelStats } from "@/lib/registry-facets"
import { useInferenceReadiness } from "@/hooks/use-inference-readiness"
import { toModel } from "@/lib/registry/catalog-adapter"
import { isCatalogId, modelEntryId } from "@/lib/registry/catalog-ids"
import type { CatalogModel } from "@/lib/registry/catalog-types"

const sortOptions: SortOption[] = [
  { key: "latest", label: "최신순" },
  { key: "performance", label: "성능순" },
  { key: "usage", label: "사용량순" },
]

// catalog: 등록 서비스 읽기 길의 진짜 모델 줄(없으면 견본만). 진짜 줄이 앞에 오고 견본 줄은 「견본」 표시가 붙는다.
export function ModelExplorer({ catalog = [] }: { catalog?: CatalogModel[] }) {
  const readiness = useInferenceReadiness()
  const real = useMemo(() => catalog.map(toModel), [catalog])
  const all = useMemo(() => [...real, ...models], [real])
  const datasetNames = useMemo(
    () => new Map(catalog.map((c) => [modelEntryId(c.first_version_id), c.dataset?.name])),
    [catalog],
  )

  const getId = useCallback((m: Model) => m.id, [])
  const getFacetValues = useCallback(
    (m: Model) => {
      const facets = modelFacetValues(
        m,
        !readiness.loaded ? "unknown" : readiness.readinessOf(m.id).ready ? "ready" : "not_ready",
      )
      // 진짜 줄은 공개 범위 칸이 DB 에 없다 — 어느 쪽에도 넣지 않는다(견본 줄은 데이터셋 라이선스에서 정한다)
      return isCatalogId(m.id) ? { ...facets, access: [] } : facets
    },
    [readiness],
  )
  const getSearchText = useCallback(
    (m: Model) =>
      `${m.name} ${m.description} ${m.task} ${m.framework} ${m.architecture} ${m.tags.join(" ")}`,
    [],
  )
  const sortItems = useCallback((items: Model[], key: string) => {
    const sorted = [...items]
    switch (key) {
      case "performance":
        // 성능 칸이 없는 줄(NaN)은 뒤로
        sorted.sort((a, b) => (Number.isFinite(b.accuracy) ? b.accuracy : -1) - (Number.isFinite(a.accuracy) ? a.accuracy : -1))
        break
      case "usage":
        sorted.sort((a, b) => modelStats(b).usage - modelStats(a).usage)
        break
      default:
        sorted.sort((a, b) => modelDate(b).localeCompare(modelDate(a)))
    }
    return sorted
  }, [])
  const renderCard = useCallback(
    (m: Model, i: number) => <ModelCard model={m} index={i} datasetName={datasetNames.get(m.id)} />,
    [datasetNames],
  )

  return (
    <RegistryExplorer<Model>
      title="AI Model"
      description="제조 현장의 문제를 해결하는 AI 모델 카탈로그입니다. 적용 작업, 프레임워크, 아키텍처, 성능 지표 등으로 원하는 모델을 탐색하세요."
      searchPlaceholder="모델 이름, 적용 작업, 프레임워크, 태그로 검색하세요"
      items={all}
      groups={modelFilterGroups}
      sortOptions={sortOptions}
      defaultSort="latest"
      countNoun="모델"
      getId={getId}
      getFacetValues={getFacetValues}
      getSearchText={getSearchText}
      sortItems={sortItems}
      renderCard={renderCard}
    />
  )
}
