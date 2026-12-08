"use client"

import { Check, Database } from "lucide-react"
import Image from "next/image"
import { useRouter } from "next/navigation"

import { AncestryLine } from "@/components/registry/ancestry-line"
import { TaskBadge } from "@/components/registry/task-badge"
import { Badge } from "@/components/ui/badge"
import { ancestryWorthShowing } from "@/lib/registry/ancestry-text"
import { NONE } from "@/lib/registry/catalog-adapter"
import { getTaskThumbnail } from "@/lib/registry-data"
import { firstSentence, type TrainModelCard } from "@/lib/training/model-cards"
import { cn } from "@/lib/utils"

// 1단계 모델 카드 한 장(9월 판 SelectableModelCard). 고를 수 없는 카드(blockReason)는 눌러도 선택되지 않고 까닭 한 줄을 보인다.
export function SelectableModelCard({
  card,
  selected,
  onSelect,
}: {
  card: TrainModelCard
  selected: boolean
  onSelect: () => void
}) {
  const { model, blockReason } = card
  const blocked = blockReason !== null
  const summary = firstSentence(model.description)
  const framework: string = model.framework // toModel 이 진짜 이름(CatBoost 등)이나 「—」 를 넣는다
  const press = () => {
    if (!blocked) onSelect()
  }

  return (
    <div
      role="button"
      tabIndex={blocked ? -1 : 0}
      onClick={press}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          press()
        }
      }}
      aria-pressed={selected}
      aria-disabled={blocked}
      data-testid={`train-model-card-${model.id}`}
      data-composition={card.composition ?? undefined}
      className={cn(
        "group flex h-full flex-col overflow-hidden rounded-xl border bg-card text-left outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-primary/40",
        blocked && "cursor-not-allowed opacity-60",
        !blocked && "cursor-pointer",
        selected
          ? "border-primary ring-2 ring-primary/30"
          : "border-border",
        !selected && !blocked && "hover:-translate-y-0.5 hover:shadow-md hover:shadow-foreground/5",
      )}
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-muted">
        <Image
          src={getTaskThumbnail(model.task) || "/placeholder.svg"}
          alt={`${model.name} 대표 이미지`}
          fill
          sizes="(max-width: 768px) 100vw, 33vw"
          className="object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute left-3 top-3">
          <TaskBadge task={model.task} className="bg-background/90 text-foreground backdrop-blur-sm" />
        </div>
        {selected && (
          <span className="absolute right-3 top-3 flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
            <Check className="size-4" />
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 truncate font-heading text-base font-semibold leading-snug" title={model.name}>
            {model.name}
          </h3>
          {model.version !== NONE && (
            <Badge variant="outline" className="shrink-0 font-mono">
              {model.version}
            </Badge>
          )}
        </div>
        {summary && <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">{summary}</p>}
        {card.ancestry && ancestryWorthShowing(card.ancestry) && <AncestryLine ancestry={card.ancestry} compact />}
        {framework !== NONE && (
          <div className="flex items-start gap-2 border-t border-border pt-3 text-xs">
            <span className="shrink-0 text-muted-foreground">프레임워크</span>
            <span className="min-w-0 flex-1 text-right font-medium text-foreground">{framework}</span>
          </div>
        )}
        <DatasetBlock card={card} />
        {blocked && (
          <p className="text-xs text-destructive" data-testid="train-model-card-block">
            {blockReason}
          </p>
        )}
      </div>
    </div>
  )
}

function DatasetBlock({ card }: { card: TrainModelCard }) {
  const router = useRouter()
  const { datasetName, datasetHref } = card
  return (
    <div className="mt-auto rounded-lg bg-muted/40 px-3 py-2.5">
      <p className="text-[11px] text-muted-foreground">기존 학습 데이터셋</p>
      {datasetName && datasetHref ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            router.push(datasetHref)
          }}
          className="mt-0.5 flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          <Database className="size-3.5 shrink-0" />
          <span className="truncate">{datasetName}</span>
        </button>
      ) : (
        <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
          <Database className="size-3.5 shrink-0" />
          연결된 데이터셋 없음
        </p>
      )}
    </div>
  )
}
