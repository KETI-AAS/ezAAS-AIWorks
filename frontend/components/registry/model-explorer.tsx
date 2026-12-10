"use client"

import { AlertCircle } from "lucide-react"
import { useCallback, useEffect, useState } from "react"

import { ModelCard } from "@/components/registry/model-card"
import { useInferenceReadiness } from "@/hooks/use-inference-readiness"
import { isCatalogId } from "@/lib/registry/catalog-ids"
import type { DatasetNameParts } from "@/lib/registry/dataset-name"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { RegistryExplorer, type SortOption } from "@/components/registry/registry-explorer"
import { models as sampleModels, type Model } from "@/lib/registry-data"
import { modelDate, modelFacetValues, modelFilterGroups, modelStats } from "@/lib/registry-facets"
import {
  getModelValidation,
  MODEL_VALIDATION_EVENT,
  type ModelValidationStatus,
} from "@/lib/model-validation-store"

const sortOptions: SortOption[] = [
  { key: "latest", label: "최신순" },
  { key: "performance", label: "성능순" },
  { key: "usage", label: "사용량순" },
]

/**
 * items: 실제 연결 모드에서 페이지(서버)가 DB 에서 읽어 넘기는 모델 목록. 없으면 예시 데이터.
 * datasetNames: 모델 id → 학습 데이터 이름. catalogError: DB 목록을 읽지 못한 까닭.
 */
export function ModelExplorer({
  items,
  datasetNames,
  catalogError,
}: { items?: Model[]; datasetNames?: Record<string, DatasetNameParts>; catalogError?: string } = {}) {
  const models = items ?? sampleModels
  const [validationByModel, setValidationByModel] = useState<Record<string, ModelValidationStatus>>(
    () => Object.fromEntries((items ?? sampleModels).map((model) => [model.id, "valid"])),
  )

  useEffect(() => {
    const refresh = () => {
      const next = Object.fromEntries(
        models.map((model) => [model.id, getModelValidation(model.id)?.status ?? "valid"]),
      ) as Record<string, ModelValidationStatus>
      setValidationByModel((current) =>
        models.every((model) => current[model.id] === next[model.id]) ? current : next,
      )
    }

    refresh()
    const interval = window.setInterval(refresh, 500)
    window.addEventListener("storage", refresh)
    window.addEventListener(MODEL_VALIDATION_EVENT, refresh)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener("storage", refresh)
      window.removeEventListener(MODEL_VALIDATION_EVENT, refresh)
    }
  }, [models])

  const getId = useCallback((m: Model) => m.id, [])
  // 등록 모델(DB)은 카드와 같은 AI 엔진 판정으로 센다(카드 model-card.tsx 와 같은 길) — 읽는 중이면 셈에서 뺀다. 예시 모델만 브라우저 기록
  const readiness = useInferenceReadiness()
  const getFacetValues = useCallback(
    (m: Model) => {
      if (!isCatalogId(m.id)) return modelFacetValues(m, validationByModel[m.id] ?? "valid")
      if (!readiness.loaded) return modelFacetValues(m, "validating")
      return modelFacetValues(m, readiness.readinessOf(m.id).ready ? "valid" : "invalid")
    },
    [validationByModel, readiness],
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
        sorted.sort((a, b) => b.accuracy - a.accuracy)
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
    (m: Model, i: number) => <ModelCard model={m} index={i} datasetName={datasetNames?.[m.id]} />,
    [datasetNames],
  )

  return (
    <RegistryExplorer<Model>
      title="AI Model"
      description="제조 현장의 문제를 해결하는 AI 모델 카탈로그입니다. 적용 작업, 프레임워크, 아키텍처, 성능 지표 등으로 원하는 모델을 탐색하세요."
      searchPlaceholder="모델 이름, 적용 작업, 프레임워크, 태그로 검색하세요"
      items={models}
      groups={modelFilterGroups}
      sortOptions={sortOptions}
      defaultSort="latest"
      countNoun="모델"
      getId={getId}
      getFacetValues={getFacetValues}
      getSearchText={getSearchText}
      sortItems={sortItems}
      renderCard={renderCard}
      notice={
        catalogError ? (
          <Alert variant="destructive" className="mb-6">
            <AlertCircle />
            <AlertTitle>등록된 모델 목록을 불러오지 못했습니다</AlertTitle>
            <AlertDescription>{catalogError}</AlertDescription>
          </Alert>
        ) : undefined
      }
      emptyTitle={items ? "등록된 모델이 없습니다" : undefined}
      emptyDescription={items ? "AI 자산 등록에서 모델을 등록하면 여기에 표시됩니다." : undefined}
    />
  )
}
