"use client"

import { useCallback, useMemo } from "react"

import { ModelCard } from "@/components/registry/model-card"
import { RegistryExplorer, type SortOption } from "@/components/registry/registry-explorer"
import { models, type Model } from "@/lib/registry-data"
import { SHOW_SAMPLE_DATA } from "@/lib/visibility"
import { modelDate, modelFacetValues, modelFilterGroups, modelStats } from "@/lib/registry-facets"
import { useInferenceReadiness } from "@/hooks/use-inference-readiness"
import { toModel } from "@/lib/registry/catalog-adapter"
import { isCatalogId, modelEntryId } from "@/lib/registry/catalog-ids"
import { representativeVersionId } from "@/lib/registry/model-links"
import { datasetNameText } from "@/lib/registry/dataset-name"
import type { CatalogModel } from "@/lib/registry/catalog-types"

const sortOptions: SortOption[] = [
  { key: "latest", label: "최신순" },
  { key: "performance", label: "성능순" },
  { key: "usage", label: "사용량순" },
]

// catalog: 등록 서비스 읽기 길의 진짜 모델 줄. 진짜 줄이 앞에 오고, 예시 자료를 보이는 판(lib/visibility.ts)에서만 예시 줄이 뒤따르며 「예시」 표시가 붙는다.
// 예시를 숨긴 판에서 진짜 줄이 없으면 아무것도 그리지 않는다 — 위 「등록한 모델」 칸이 빈 상태 안내를 말한다.
export function ModelExplorer({ catalog = [] }: { catalog?: CatalogModel[] }) {
  const readiness = useInferenceReadiness()
  const real = useMemo(() => catalog.map(toModel), [catalog])
  const all = useMemo(() => (SHOW_SAMPLE_DATA ? [...real, ...models] : real), [real])
  const datasetNames = useMemo(
    () => new Map(catalog.map((c) => [modelEntryId(representativeVersionId(c)), c.dataset ? datasetNameText(c.dataset.name) : undefined])),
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

  if (all.length === 0) return null
  return (
    <RegistryExplorer<Model>
      title="모델"
      description="제조 현장의 문제를 해결하는 AI 모델 목록입니다. Task, 프레임워크, 아키텍처, 성능 지표 등으로 원하는 모델을 찾아보세요."
      searchPlaceholder="모델 이름, Task, 프레임워크, 태그로 찾아보세요"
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
