import { Search } from "lucide-react"
import Link from "next/link"

import { DatasetCard } from "@/components/registry/dataset-card"
import { ModelCard } from "@/components/registry/model-card"
import { buttonVariants } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import type { HomeModelLine } from "@/lib/registry/home-models"
import type { Dataset } from "@/lib/registry-data"
import { noMatchText } from "@/lib/search/live-search"

export type HomeDatasetLine = { dataset: Dataset; usedByCount: number }

// 찾기 · 필터 결과: 모델 카드 · 데이터셋 카드. 받은 순서 그대로 그린다.
export function HomeSearchResults({ models, datasets }: { models: HomeModelLine[]; datasets: HomeDatasetLine[] }) {
  return (
    <div className="flex flex-col gap-6" data-testid="home-search-results">
      {models.length > 0 && (
        <div className="flex flex-col gap-3" data-testid="home-found-models">
          <h3 className="text-sm font-medium text-muted-foreground">AI 모델</h3>
          {/* grid-cols-1 이 없으면 좁은 폭에서 칸이 카드의 긴 한 줄 글만큼 넓어진다 */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {models.map(({ model, datasetName }, i) => (
              <ModelCard key={model.id} model={model} index={i} datasetName={datasetName} />
            ))}
          </div>
        </div>
      )}
      {datasets.length > 0 && (
        <div className="flex flex-col gap-3" data-testid="home-found-datasets">
          <h3 className="text-sm font-medium text-muted-foreground">AI 데이터셋</h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {datasets.map(({ dataset, usedByCount }, i) => (
              <DatasetCard key={dataset.id} dataset={dataset} index={i} usedByCount={usedByCount} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function HomeNothingFound({ query = "" }: { query?: string }) {
  return (
    <Empty className="rounded-2xl border border-dashed border-border" data-testid="home-nothing-found">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Search />
        </EmptyMedia>
        <EmptyTitle>검색 결과가 없습니다</EmptyTitle>
        <EmptyDescription>{query ? noMatchText(query) : "다른 키워드나 필터로 다시 시도해 보세요."}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

// 등록한 모델이 하나도 없을 때(찾는 중이 아닐 때)만.
export function HomeNoModels() {
  return (
    <Empty className="rounded-2xl border border-dashed border-border" data-testid="home-empty">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Search />
        </EmptyMedia>
        <EmptyTitle>보여 드릴 데이터셋 + 모델이 아직 없습니다</EmptyTitle>
        <EmptyDescription>자산 등록에서 모델을 등록하면 AI 모델 목록에 나타납니다.</EmptyDescription>
      </EmptyHeader>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href="/register" className={buttonVariants()}>
          자산 등록으로 가기
        </Link>
        <Link href="/models" className={buttonVariants({ variant: "outline" })}>
          AI 모델 목록으로 가기
        </Link>
      </div>
    </Empty>
  )
}
