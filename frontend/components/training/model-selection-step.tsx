"use client"

import { ArrowRight, Search } from "lucide-react"
import { useMemo, useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  ALL,
  filterCards,
  frameworkOptions,
  taskLabel,
  taskOptions,
  type TrainModelCard,
} from "@/lib/training/model-cards"
import type { TaskType } from "@/lib/registry-data"

import { SelectableModelCard } from "./model-selection-card"

// 학습 1단계 「모델 고르기」(9월 판 model-selection-step 을 되살림). 값은 서버가 읽어 넘긴 cards 뿐이다.
// 고른 값 = 짝 번호 글자(selected). 학습할 수 있는지 보는 부품(contractSlot)은 단계 틀이 넣는다.
export function ModelSelectionStep({
  cards,
  loadError,
  selected,
  onSelect,
  onNext,
  contractSlot,
}: {
  cards: TrainModelCard[]
  loadError: string | null
  selected: string | null
  onSelect: (composition: string) => void
  onNext: () => void
  contractSlot?: ReactNode
}) {
  const [query, setQuery] = useState("")
  const [task, setTask] = useState<string>(ALL)
  const [framework, setFramework] = useState<string>(ALL)
  const filtered = useMemo(() => filterCards(cards, query, task, framework), [cards, query, task, framework])
  const chosen = cards.find((c) => c.blockReason === null && c.composition !== null && String(c.composition) === selected) ?? null

  return (
    <Card>
      <CardContent className="flex flex-col gap-6 py-2">
        <StepHeader />
        {loadError === null && (
          <FilterBar
            cards={cards}
            query={query}
            task={task}
            framework={framework}
            onQuery={setQuery}
            onTask={setTask}
            onFramework={setFramework}
          />
        )}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <ModelGrid cards={filtered} loadError={loadError} selected={chosen} onSelect={onSelect} />
          <SelectedPanel card={chosen} contractSlot={contractSlot} />
        </div>
        <div className="flex justify-end border-t border-border pt-5">
          <Button onClick={onNext} disabled={chosen === null} data-testid="train-model-next">
            선택한 모델로 진행하기
            <ArrowRight />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function StepHeader() {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
        1
      </span>
      <div>
        <h2 className="text-lg font-semibold">모델 고르기</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          내 데이터와 같은 일을 하는 모델을 고르세요. 학습은 그 모델의 꼴(피처 열 · 타깃 열)을 그대로 씁니다.
        </p>
      </div>
    </div>
  )
}

function FieldLine({ label, help, children }: { label: string; help: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      {children}
      <span className="text-xs leading-5 text-muted-foreground">{help}</span>
    </div>
  )
}

function FilterBar({
  cards,
  query,
  task,
  framework,
  onQuery,
  onTask,
  onFramework,
}: {
  cards: TrainModelCard[]
  query: string
  task: string
  framework: string
  onQuery: (v: string) => void
  onTask: (v: string) => void
  onFramework: (v: string) => void
}) {
  const tasks = useMemo(() => taskOptions(cards), [cards])
  const frameworks = useMemo(() => frameworkOptions(cards), [cards])
  const taskText = (v: string) => (v === ALL ? ALL : taskLabel(v as TaskType))
  return (
    <div className="flex flex-col gap-4 sm:flex-row">
      <FieldLine label="찾기" help="모델 이름이나 태그에 들어 있는 낱말로 목록을 좁힙니다.">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="모델 이름 · 태그로 찾기"
            aria-label="모델 이름 · 태그로 찾기"
            className="pl-9"
          />
        </div>
      </FieldLine>
      <FieldLine label="문제 유형 (Problem type)" help="분류는 정해진 값 가운데 하나를, 회귀는 숫자를 맞힙니다. 내 데이터의 타깃 열과 같은 유형을 고르세요.">
        <FilterSelect value={task} values={tasks} text={taskText} onChange={onTask} label="문제 유형 (Problem type)" />
      </FieldLine>
      <FieldLine label="프레임워크" help="모델을 만든 도구입니다. 특별한 까닭이 없으면 전체로 두세요.">
        <FilterSelect value={framework} values={frameworks} text={(v) => v} onChange={onFramework} label="프레임워크" />
      </FieldLine>
    </div>
  )
}

function FilterSelect({
  value,
  values,
  text,
  onChange,
  label,
}: {
  value: string
  values: string[]
  text: (v: string) => string
  onChange: (v: string) => void
  label: string
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v ?? ALL)}>
      <SelectTrigger className="h-9 w-full" aria-label={label}>
        <SelectValue placeholder={`${label} 전체`}>{(v: string) => text(v)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {[ALL, ...values].map((v) => (
          <SelectItem key={v} value={v}>
            {text(v)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function ModelGrid({
  cards,
  loadError,
  selected,
  onSelect,
}: {
  cards: TrainModelCard[]
  loadError: string | null
  selected: TrainModelCard | null
  onSelect: (composition: string) => void
}) {
  if (loadError !== null) {
    return (
      <div
        className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-destructive/40 bg-muted/20 py-12 text-center"
        data-testid="train-model-load-error"
      >
        <p className="text-sm font-medium">모델 목록을 불러오지 못했습니다.</p>
        <p className="text-xs text-muted-foreground">{loadError}</p>
      </div>
    )
  }
  if (cards.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border bg-muted/20 py-12 text-center">
        <p className="text-sm font-medium">조건에 맞는 모델이 없습니다</p>
        <p className="text-xs text-muted-foreground">찾는 낱말이나 거르개를 바꿔 보세요.</p>
      </div>
    )
  }
  return (
    <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
      {cards.map((card) => (
        <SelectableModelCard
          key={card.model.id}
          card={card}
          selected={selected !== null && selected.model.id === card.model.id}
          onSelect={() => card.composition !== null && onSelect(String(card.composition))}
        />
      ))}
    </div>
  )
}

function SelectedPanel({ card, contractSlot }: { card: TrainModelCard | null; contractSlot?: ReactNode }) {
  return (
    <aside className="flex flex-col gap-3" data-testid="train-model-selected">
      <section className="rounded-lg border border-border p-3 text-sm">
        <h3 className="font-medium">고른 모델</h3>
        {card === null ? (
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            왼쪽 목록에서 모델 하나를 누르면 여기에 그 모델의 정보가 나옵니다.
          </p>
        ) : (
          <dl className="mt-2 flex flex-col gap-1 text-xs">
            <Row name="모델" value={card.model.name} />
            <Row name="모델 버전 (Version)" value={card.model.version} />
            <Row name="AI 페어 번호" value={String(card.composition)} />
            <Row name="기존 학습 데이터셋" value={card.datasetName ?? "연결된 데이터셋 없음"} />
          </dl>
        )}
      </section>
      {contractSlot}
    </aside>
  )
}

function Row({ name, value }: { name: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <dt className="shrink-0 text-muted-foreground">{name}</dt>
      <dd className="min-w-0 break-words text-right font-medium text-foreground">{value}</dd>
    </div>
  )
}
