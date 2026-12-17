"use client"

import { ArrowRight, Check, Database, Search } from "lucide-react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"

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
import { getDataset, getTaskThumbnail, models as registryModels, type Model } from "@/lib/registry-data"
import { cn } from "@/lib/utils"
import { EmptyState } from "@/components/states"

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
  datasetNames?: Record<string, string>
  /** 라이브: 모델이 하나도 없을 때 보일 글. */
  emptyText?: string
}) {
  const models = useMemo(() => onlyModels ?? [...extraModels, ...registryModels], [onlyModels, extraModels])
  const [query, setQuery] = useState("")
  const [task, setTask] = useState<string>(ALL)
  const [dataType, setDataType] = useState<string>(ALL)

  const tasks = useMemo(
    () => [ALL, ...Array.from(new Set(models.map((m) => m.task)))],
    [models],
  )
  const dataTypes = useMemo(
    () => [ALL, ...Array.from(new Set(models.map((m) => m.dataType)))],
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
      const matchesDataType = dataType === ALL || m.dataType === dataType
      return matchesQuery && matchesTask && matchesDataType
    })
  }, [models, query, task, dataType])

  return (
    <Card>
      <CardContent className="flex flex-col gap-6 py-2">
        <h2 className="text-2xl font-bold">학습할 AI 모델을 선택해 주세요.</h2>

        {/* Filters */}
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="모델명 또는 키워드 검색"
              aria-label="모델 찾기"
              className="pl-9"
            />
          </div>
          <Select value={task} onValueChange={(v) => setTask(v ?? ALL)}>
            <SelectTrigger className="h-9 w-full sm:w-40" aria-label="적용 Task">
              <SelectValue placeholder="적용 Task 전체" />
            </SelectTrigger>
            <SelectContent>
              {tasks.map((t) => (
                <SelectItem key={t} value={t}>
                  {t === ALL ? "적용 Task 전체" : t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={dataType} onValueChange={(v) => setDataType(v ?? ALL)}>
            <SelectTrigger className="h-9 w-full sm:w-40" aria-label="데이터 유형">
              <SelectValue placeholder="데이터 유형 전체" />
            </SelectTrigger>
            <SelectContent>
              {dataTypes.map((f) => (
                <SelectItem key={f} value={f}>
                  {f === ALL ? "데이터 유형 전체" : f}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Model grid */}
        {filtered.length === 0 ? (
          <EmptyState
            title={models.length === 0 && emptyText ? "등록된 모델이 없습니다" : "검색 결과가 없습니다"}
            description={models.length === 0 && emptyText ? emptyText : "검색어나 필터를 변경해 보세요."}
          />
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
            다음: 데이터 업로드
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
  datasetName?: string
}) {
  const router = useRouter()
  const sample = getDataset(model.datasetId)
  const dataset = sample ?? (datasetName && model.datasetId ? { id: model.datasetId, name: datasetName } : undefined)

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
        "group relative flex h-full cursor-pointer items-start gap-3 rounded-2xl border bg-card p-3 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-primary/40",
        selected
          ? "border-primary ring-2 ring-primary/30"
          : "border-border hover:-translate-y-0.5 hover:shadow-md hover:shadow-foreground/5",
      )}
    >
      <div className="relative aspect-[3/2] w-20 shrink-0 overflow-hidden rounded-lg bg-muted md:w-24">
        <Image
          src={getTaskThumbnail(model.task) || "/placeholder.svg"}
          alt={`${model.name} 대표 이미지`}
          fill
          sizes="96px"
          className="object-cover"
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-sm font-medium text-primary">{model.task}</p>
        <div className="flex items-start justify-between gap-2">
          <h3
            className="min-w-0 font-heading text-base font-semibold leading-snug"
            title={model.name}
          >
            {model.name}
          </h3>
          <Badge variant="outline" className="shrink-0 font-mono">
            {model.version}
          </Badge>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">기존 학습 데이터셋</p>
          {dataset ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                router.push(`/datasets/${dataset.id}`)
              }}
              className="mt-0.5 flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              <Database className="size-3.5 shrink-0" />
              <span className="truncate">{dataset.name}</span>
            </button>
          ) : (
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
              <Database className="size-3.5 shrink-0" />
              연결된 데이터셋 없음
            </p>
          )}
        </div>
      </div>
      {selected && <Check aria-hidden className="size-5 shrink-0 text-primary" />}
    </div>
  )
}
