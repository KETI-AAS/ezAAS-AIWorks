"use client"

import { ChevronDown, Search, SlidersHorizontal, X } from "lucide-react"
import { useMemo, useState } from "react"

import { PairCard } from "@/components/pairs/pair-card"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { toAssetPairs } from "@/lib/registry/catalog-adapter"
import type { CatalogDataset, CatalogModel, CatalogPairLine } from "@/lib/registry/catalog-types"
import { pairFacetValues, pairFilterGroups, presentFilterGroups } from "@/lib/registry-facets"
import { availableSorts, pairSortValue } from "@/lib/registry/list-sort"
import { isCatalogId } from "@/lib/registry/catalog-ids"
import { sortByValueDesc } from "@/lib/registry/model-sort"
import { assetPairs as samplePairs, type AssetPair } from "@/lib/registry-data"
import { cn } from "@/lib/utils"
import { SHOW_SAMPLE_DATA } from "@/lib/visibility"
import { taskWord } from "@/lib/register/code-words"

type SortKey = "latest" | "downloads" | "performance" | "used"

const sortOptions: { key: SortKey; label: string }[] = [
  { key: "latest", label: "최신순" },
  { key: "downloads", label: "내려받기순" },
  { key: "performance", label: "성능순" },
  { key: "used", label: "사용량순" },
]

// catalog: 등록 서비스 읽기 길의 진짜 짝 · 모델 · 데이터셋 줄. 진짜 줄이 앞에 오고, 예시 자료를 보이는 판(lib/visibility.ts)에서만 예시 줄이 뒤따르며 「예시」 표시가 붙는다.
// 예시를 숨긴 판에서 진짜 줄이 없으면 아무것도 그리지 않는다 — 아래 「등록한 짝」 칸이 빈 상태 안내를 말한다.
export type PairsCatalog = { pairs: CatalogPairLine[]; models: CatalogModel[]; datasets: CatalogDataset[] }

// 화면 모양은 v1(982659c) 짝 목록 그대로: 머리(검색 · 숫자 칩) → 위 드롭다운 셋 필터 → 정렬 → 한 줄에 하나씩 짝 카드.
export function PairsExplorer({ catalog }: { catalog?: PairsCatalog }) {
  const assetPairs = useMemo(
    () => [...(catalog ? toAssetPairs(catalog.pairs, catalog.models, catalog.datasets) : []), ...(SHOW_SAMPLE_DATA ? samplePairs : [])],
    [catalog],
  )

  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<SortKey>("latest")
  const [selected, setSelected] = useState<Record<string, string[]>>({})

  const selectedEntries = Object.entries(selected).flatMap(([groupId, values]) => values.map((value) => ({ groupId, value })))

  const toggle = (groupId: string, option: string) =>
    setSelected((prev) => {
      const current = prev[groupId] ?? []
      return { ...prev, [groupId]: current.includes(option) ? current.filter((o) => o !== option) : [...current, option] }
    })

  const reset = () => {
    setSelected({})
    setQuery("")
  }

  const validatedCount = useMemo(() => assetPairs.filter((p) => p.validation === "Validated").length, [assetPairs])
  const downloadableCount = useMemo(() => assetPairs.filter((p) => p.downloadable).length, [assetPairs])
  // 내려받기 가능 · 내려받기순 · 사용량순은 값이 있는 줄이 있을 때만(진짜 DB 줄에는 칸이 없다)
  const hasSamples = assetPairs.some((p) => !isCatalogId(p.id))
  const sorts = useMemo(() => availableSorts(sortOptions, assetPairs, pairSortValue), [assetPairs])
  const groups = useMemo(() => presentFilterGroups(pairFilterGroups, assetPairs.map(pairFacetValues)), [assetPairs])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const result = assetPairs.filter((p) => {
      if (q && !`${p.title} ${p.description} ${p.task} ${taskWord(p.task)} ${p.framework} ${p.tags.join(" ")}`.toLowerCase().includes(q)) return false
      const values = pairFacetValues(p)
      return groups.every((g) => {
        const wanted = selected[g.id] ?? []
        return wanted.length === 0 || wanted.some((w) => values[g.id].includes(w))
      })
    })
    // 최신순은 읽기 길이 준 순서(짝 번호 큰 것부터) 그대로다. 값이 없는 줄은 뒤로 간다.
    return sort === "latest" ? result : sortByValueDesc(result, (p) => pairSortValue(p, sort))
  }, [assetPairs, groups, query, sort, selected])

  const hasFilters = query.length > 0 || selectedEntries.length > 0

  if (assetPairs.length === 0) return null
  return (
    <div className="flex flex-col">
      <section className="border-b border-border bg-muted/30 px-4 py-8 md:px-8 md:py-10">
        <div className="mx-auto flex max-w-7xl flex-col gap-5">
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">AI 페어</h1>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground text-pretty md:text-base">
              표준화된 데이터셋–모델 페어를 살펴보세요. 각 페어는 하나의 AI 데이터셋과 하나의 AI 모델을
              AAS 메타데이터로 연결하며, 검증된 학습 기록을 함께 제공합니다.
            </p>
          </div>

          <div className="relative max-w-2xl">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="AI 페어를 이름, 태스크, 프레임워크, 태그로 찾아보세요"
              className="h-11 rounded-xl pl-9 text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <StatChip label="전체 AI 페어" value={assetPairs.length} />
            <StatChip label="검증 완료" value={validatedCount} />
            {hasSamples && <StatChip label="내려받기 가능" value={downloadableCount} />}
          </div>
        </div>
      </section>

      <section className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 md:px-8">
        <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 ring-1 ring-foreground/5 md:p-5" data-testid="pair-filters">
          <div className="flex items-center gap-1.5 text-sm font-medium">
            <SlidersHorizontal className="size-4 text-primary" />
            AI 페어 필터
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {groups.map((g) => (
              <FilterDropdown
                key={g.id}
                label={g.label}
                options={g.options}
                selected={selected[g.id] ?? []}
                onToggle={(option) => toggle(g.id, option)}
              />
            ))}
          </div>

          {hasFilters && (
            <div className="flex flex-col gap-3 border-t border-border pt-4">
              <div className="flex flex-wrap gap-2">
                {selectedEntries.map(({ groupId, value }) => (
                  <SelectedFilterChip key={`${groupId}-${value}`} label={value} onRemove={() => toggle(groupId, value)} />
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{filtered.length}</span>개 AI 페어를 찾았습니다
                </span>
                <Button type="button" variant="ghost" size="sm" onClick={reset}>
                  <X data-icon="inline-start" />
                  필터 초기화
                </Button>
              </div>
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-muted-foreground" data-testid="pair-count">
              <span className="font-semibold text-foreground">{filtered.length}</span>개의 AI 페어
            </span>
            <div className="flex flex-wrap rounded-lg border border-border bg-card p-1">
              {sorts.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => setSort(o.key)}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors",
                    sort === o.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          {filtered.length > 0 ? (
            <div className="flex flex-col gap-4">
              {filtered.map((pair, i) => (
                <PairCard key={pair.id} pair={pair} index={i} variant="featured" />
              ))}
            </div>
          ) : (
            <Empty className="rounded-2xl border border-dashed border-border py-16">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Search className="size-5" />
                </EmptyMedia>
                <EmptyTitle>조건에 맞는 AI 페어가 없습니다</EmptyTitle>
                <EmptyDescription>필터를 조정하거나 검색어를 변경해 보세요.</EmptyDescription>
              </EmptyHeader>
              {hasFilters && (
                <Button variant="outline" onClick={reset}>
                  필터 초기화
                </Button>
              )}
            </Empty>
          )}
        </div>
      </section>
    </div>
  )
}

function FilterDropdown({
  label,
  options,
  selected,
  onToggle,
}: {
  label: string
  options: readonly string[]
  selected: string[]
  onToggle: (option: string) => void
}) {
  const buttonLabel = selected.length === 0 ? label : selected.length === 1 ? selected[0] : `${label} ${selected.length}개 선택`

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="outline" className="h-11 w-full justify-between font-normal" />}>
        <span className="truncate">{buttonLabel}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" className="w-(--anchor-width) min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {options.map((option) => (
            <DropdownMenuCheckboxItem
              key={option}
              checked={selected.includes(option)}
              onCheckedChange={() => onToggle(option)}
              closeOnClick={false}
            >
              {option}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function SelectedFilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 text-sm font-medium text-primary transition-colors hover:bg-primary/15"
      aria-label={`${label} 필터 제거`}
    >
      {label}
      <X className="size-3.5" />
    </button>
  )
}

function StatChip({ label, value }: { label: string; value: number }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold tabular-nums">{value.toLocaleString()}</span>
    </span>
  )
}
