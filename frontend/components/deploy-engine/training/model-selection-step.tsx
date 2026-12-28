"use client"

import { ArrowRight, Check, Database, Search, Sparkles, Target, TrendingUp } from "lucide-react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"

import { TaskBadge } from "@/components/registry-engine/registry/task-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import type { TrainGate } from "@/hooks/use-train-contract"
import type { Model } from "@/lib/registry-data"
import { cn } from "@/lib/utils"
import { taskLabel } from "@/lib/works/plain"
import { DATA_CATEGORY_BY_TYPE } from "@/lib/works/register-fields"
import { EmptyState } from "@/components/states"

import { TrainBlockNotice } from "./train-model-section"

/** First sentence of a description, for compact card summaries. */
function firstSentence(text: string): string {
  const match = text.match(/^.*?[.!?。](\s|$)/)
  return (match ? match[0] : text).trim()
}

const ALL = "전체"

/** 모델의 데이터 유형 — AI 학습 조합 화면의 「유형」 거름과 같은 낱말(표 · 이미지 데이터 …) */
const dataKind = (m: Model) => DATA_CATEGORY_BY_TYPE[m.dataType] ?? "기타 데이터"

/** 값마다 모델 수. 처음 나온 순서대로. */
function countBy(models: Model[], key: (m: Model) => string): [string, number][] {
  const counts = new Map<string, number>()
  for (const m of models) counts.set(key(m), (counts.get(key(m)) ?? 0) + 1)
  return [...counts.entries()]
}

export function ModelSelectionStep({
  selectedModelId,
  onSelect,
  onNext,
  onlyModels,
  datasetNames = {},
  emptyText,
  gate = { kind: "open" },
}: {
  selectedModelId: string | null
  onSelect: (id: string) => void
  onNext: () => void
  /** 등록 모델(DB). 이 모델만 보인다. */
  onlyModels: Model[]
  /** 모델 번호 → 학습 데이터셋 이름(페이지가 넘긴다). */
  datasetNames?: Record<string, string>
  /** 라이브: 모델이 하나도 없을 때 보일 글. */
  emptyText?: string
  /** 고른 모델의 학습 가능 판정 */
  gate?: TrainGate
}) {
  const models = onlyModels
  const [query, setQuery] = useState("")
  const [task, setTask] = useState<string>(ALL)
  const [kind, setKind] = useState<string>(ALL)

  const tasks = useMemo(() => countBy(models, (m) => m.task), [models])
  const kinds = useMemo(() => countBy(models, dataKind), [models])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return models.filter((m) => {
      const matchesQuery =
        q.length === 0 ||
        `${m.name} ${taskLabel(m.task)} ${dataKind(m)} ${m.tags.join(" ")}`
          .toLowerCase()
          .includes(q)
      const matchesTask = task === ALL || m.task === task
      const matchesKind = kind === ALL || dataKind(m) === kind
      return matchesQuery && matchesTask && matchesKind
    })
  }, [models, query, task, kind])

  return (
    <Card>
      <CardContent className="flex flex-col gap-6 py-2">
        <div className="flex items-start gap-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
            1
          </span>
          <div>
            <h2 className="text-lg font-semibold">모델 선택</h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              추가 학습에 사용할 등록된 모델을 선택하세요.
            </p>
          </div>
        </div>

        {/* Filters — 고를 수 있는 값을 누르기 전에도 다 보이게 칩으로 늘어놓는다 */}
        <div className="flex flex-col gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="모델 이름, 적용 Task, 키워드로 찾기"
              aria-label="모델 찾기"
              className="pl-9"
            />
          </div>
          <ChipFilter label="적용 Task" total={models.length} options={tasks} value={task} onChange={setTask} labelOf={taskLabel} />
          <ChipFilter label="데이터 유형" total={models.length} options={kinds} value={kind} onChange={setKind} />
        </div>

        {/* Model grid */}
        {filtered.length === 0 ? (
          <EmptyState
            title={models.length === 0 && emptyText ? "등록된 모델이 없습니다" : "검색 결과가 없습니다"}
            description={models.length === 0 && emptyText ? emptyText : "검색어나 필터를 변경해 보세요."}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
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

        {selectedModelId && gate.kind === "blocked" && <TrainBlockNotice block={gate} />}

        <div className="flex justify-end border-t border-border pt-5">
          <Button onClick={onNext} disabled={!selectedModelId || gate.kind !== "open"}>
            {selectedModelId && gate.kind === "checking" ? "확인하는 중" : "선택한 모델로 진행하기"}
            <ArrowRight />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

/** 한 줄 거름: 이름표 + 「전체」와 값마다 칩(모델 수 포함). 하나만 고른다. */
function ChipFilter({
  label,
  total,
  options,
  value,
  onChange,
  labelOf = (v) => v,
}: {
  label: string
  total: number
  options: [string, number][]
  value: string
  onChange: (v: string) => void
  labelOf?: (v: string) => string
}) {
  const chips: [string, string, number][] = [[ALL, "전체", total], ...options.map(([v, n]) => [v, labelOf(v), n] as [string, string, number])]
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="w-20 shrink-0 text-sm font-semibold text-muted-foreground">{label}</span>
      {chips.map(([v, text, n]) => {
        const on = value === v
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(v)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors",
              on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:border-primary/40 hover:text-primary",
            )}
          >
            {text}
            <span className={cn("tabular-nums text-xs", on ? "text-primary-foreground/80" : "text-muted-foreground")}>{n}</span>
          </button>
        )
      })}
    </div>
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
  const dataset = datasetName && model.datasetId ? { id: model.datasetId, name: datasetName } : undefined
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
      <div className="relative aspect-[16/9] overflow-hidden bg-muted">
        <Image
          src={model.image || "/images/aiworks-thumbnails/model/other.png"} // 카탈로그와 같은 기본 썸네일(작업 유형별)
          alt={`${model.name} 대표 이미지`}
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 1280px) 33vw, 25vw"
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
      <div className="flex flex-1 flex-col gap-2.5 p-4">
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
    </div>
  )
}
