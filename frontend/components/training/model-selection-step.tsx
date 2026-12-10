"use client"

import { ArrowRight, Boxes, Check, Database, Search, Sparkles, Target, TrendingUp } from "lucide-react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"

import { DatasetName } from "@/components/registry/dataset-name"
import { TaskBadge } from "@/components/registry/task-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { DatasetNameParts } from "@/lib/registry/dataset-name"
import { FRAMEWORK_DIFFERS_BADGE, frameworkNoteText } from "@/lib/registry/framework-source"
import { getDataset, getTaskThumbnail, models as registryModels, type Model } from "@/lib/registry-data"
import { cn } from "@/lib/utils"

/** First sentence of a description, for compact card summaries. */
function firstSentence(text: string): string {
  const match = text.match(/^.*?[.!?。](\s|$)/)
  return (match ? match[0] : text).trim()
}

const ALL = "전체"

export function ModelSelectionStep({
  selectedModelId,
  onSelect,
  onNext,
  extraModels = [],
  onlyModels,
  datasetNames = {},
  emptyText,
}: {
  selectedModelId: string | null
  onSelect: (id: string) => void
  onNext: () => void
  /** 실제 연결 모드에서 목록 앞에 추가로 보여 줄 모델 (예: AAS 기반 PCB 에칭률 예측) */
  extraModels?: Model[]
  /** 라이브(DB 연결): 이 모델만 보인다(예시 모델 없음). */
  onlyModels?: Model[]
  /** 라이브: 모델 번호 → 학습 데이터셋 이름(예시 데이터에서 찾을 수 없으므로 페이지가 넘긴다). */
  datasetNames?: Record<string, DatasetNameParts>
  /** 라이브: 모델이 하나도 없을 때 보일 글. */
  emptyText?: string
}) {
  const models = useMemo(() => onlyModels ?? [...extraModels, ...registryModels], [onlyModels, extraModels])
  const [query, setQuery] = useState("")
  const [task, setTask] = useState<string>(ALL)
  const [framework, setFramework] = useState<string>(ALL)

  const tasks = useMemo(
    () => [ALL, ...Array.from(new Set(models.map((m) => m.task)))],
    [models],
  )
  const frameworks = useMemo(
    () => [ALL, ...Array.from(new Set(models.map((m) => m.framework)))],
    [models],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return models.filter((m) => {
      const matchesQuery =
        q.length === 0 ||
        `${m.name} ${m.task} ${m.framework} ${m.tags.join(" ")}`
          .toLowerCase()
          .includes(q)
      const matchesTask = task === ALL || m.task === task
      const matchesFramework = framework === ALL || m.framework === framework
      return matchesQuery && matchesTask && matchesFramework
    })
  }, [models, query, task, framework])

  return (
    <Card>
      <CardContent className="flex flex-col gap-6 py-2">
        <div className="flex items-start gap-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
            1
          </span>
          <div>
            <h2 className="text-lg font-semibold">AI Model 선택</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              추가 학습에 사용할 등록된 모델을 선택하세요.
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="모델명, 태스크, 키워드 검색"
              className="pl-9"
            />
          </div>
          <Select value={task} onValueChange={(v) => setTask(v ?? ALL)}>
            <SelectTrigger className="h-9 w-full sm:w-40">
              <SelectValue placeholder="태스크 전체" />
            </SelectTrigger>
            <SelectContent>
              {tasks.map((t) => (
                <SelectItem key={t} value={t}>
                  {t === ALL ? "태스크 전체" : t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={framework} onValueChange={(v) => setFramework(v ?? ALL)}>
            <SelectTrigger className="h-9 w-full sm:w-40">
              <SelectValue placeholder="프레임워크 전체" />
            </SelectTrigger>
            <SelectContent>
              {frameworks.map((f) => (
                <SelectItem key={f} value={f}>
                  {f === ALL ? "프레임워크 전체" : f}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Model grid */}
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border bg-muted/20 py-12 text-center">
            <p className="text-sm font-medium">{models.length === 0 && emptyText ? "등록된 모델이 없습니다" : "검색 결과가 없습니다"}</p>
            <p className="text-xs text-muted-foreground">
              {models.length === 0 && emptyText ? emptyText : "검색어나 필터를 변경해 보세요."}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((model) => (
              <SelectableModelCard
                key={model.id}
                model={model}
                selected={selectedModelId === model.id}
                onSelect={() => onSelect(model.id)}
                datasetName={datasetNames[model.id]}
              />
            ))}
          </div>
        )}

        <div className="flex justify-end border-t border-border pt-5">
          <Button onClick={onNext} disabled={!selectedModelId}>
            선택한 모델로 진행하기
            <ArrowRight />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function SelectableModelCard({
  model,
  selected,
  onSelect,
  datasetName,
}: {
  model: Model
  selected: boolean
  onSelect: () => void
  datasetName?: DatasetNameParts
}) {
  const router = useRouter()
  const sample = getDataset(model.datasetId)
  // 예시 줄은 이름 하나, 등록 줄은 제목 앞 · 저장 이름 작게(0296)
  const dataset = sample
    ? { id: sample.id, parts: { main: sample.name } }
    : datasetName && model.datasetId ? { id: model.datasetId, parts: datasetName } : undefined
  const summary = firstSentence(model.description)

  const infoRows = [
    { icon: Target, label: "적용 분야", value: model.application },
    { icon: Sparkles, label: "주요 기능", value: model.mainFunction },
    { icon: TrendingUp, label: "기대 효과", value: model.expectedEffect },
  ]

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onSelect()
        }
      }}
      aria-pressed={selected}
      className={cn(
        "group flex h-full cursor-pointer flex-col overflow-hidden rounded-xl border bg-card text-left outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-primary/40",
        selected
          ? "border-primary ring-2 ring-primary/30"
          : "border-border hover:-translate-y-0.5 hover:shadow-md hover:shadow-foreground/5",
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
          <TaskBadge
            task={model.task}
            className="bg-background/90 text-foreground backdrop-blur-sm"
          />
        </div>
        {selected && (
          <span className="absolute right-3 top-3 flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
            <Check className="size-4" />
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-2">
          <h3
            className="min-w-0 truncate font-heading text-base font-semibold leading-snug"
            title={model.name}
          >
            {model.name}
          </h3>
          <Badge variant="outline" className="shrink-0 font-mono">
            {model.version}
          </Badge>
        </div>
        <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
          {summary}
        </p>

        <div className="flex flex-col gap-2 border-t border-border pt-3">
          {infoRows.map((row) => (
            <div key={row.label} className="flex items-start gap-2 text-xs">
              <row.icon className="mt-0.5 size-3.5 shrink-0 text-primary" />
              <span className="shrink-0 text-muted-foreground">{row.label}</span>
              <span className="min-w-0 flex-1 text-right font-medium text-foreground">
                {row.value}
              </span>
            </div>
          ))}
          {/* 0284: 프레임워크는 모델 파일에서 읽은 값이 먼저다. AAS 와 다르면 짧은 표시만(설명 한 줄은 모델 상세에) */}
          <div className="flex items-start gap-2 text-xs" data-testid="select-card-framework">
            <Boxes className="mt-0.5 size-3.5 shrink-0 text-primary" />
            <span className="shrink-0 text-muted-foreground">프레임워크</span>
            <span className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1.5 text-right font-medium text-foreground">
              {model.framework || "—"}
              {model.frameworkNote?.kind === "differs" && (
                <Badge
                  variant="outline"
                  className="border-amber-500/40 px-1.5 py-0 text-[10px] font-normal text-amber-700 dark:text-amber-400"
                  title={frameworkNoteText(model.frameworkNote)}
                >
                  {FRAMEWORK_DIFFERS_BADGE}
                </Badge>
              )}
            </span>
          </div>
        </div>

        <div className="mt-auto rounded-lg bg-muted/40 px-3 py-2.5">
          <p className="text-[11px] text-muted-foreground">기존 학습 데이터셋</p>
          {dataset ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                router.push(`/datasets/${dataset.id}`)
              }}
              className="mt-0.5 flex min-w-0 max-w-full items-center gap-1.5 text-left text-sm font-medium text-primary hover:underline"
            >
              <Database className="size-3.5 shrink-0" />
              <DatasetName parts={dataset.parts} mainClassName="truncate" subClassName="truncate" />
            </button>
          ) : (
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
              <Database className="size-3.5 shrink-0" />
              연결된 데이터셋 없음
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
