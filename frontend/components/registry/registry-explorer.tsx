"use client"

import { Search, SlidersHorizontal, X } from "lucide-react"
import { useMemo, useState, type ReactNode } from "react"
import { Badge } from "@astryxdesign/core/Badge"
import { Button as AstryxButton } from "@astryxdesign/core/Button"
import { Card } from "@astryxdesign/core/Card"
import { CheckboxList, CheckboxListItem } from "@astryxdesign/core/CheckboxList"
import { Collapsible } from "@astryxdesign/core/Collapsible"
import { EmptyState } from "@astryxdesign/core/EmptyState"
import { Heading } from "@astryxdesign/core/Heading"
import { HStack } from "@astryxdesign/core/HStack"
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl"
import { Text } from "@astryxdesign/core/Text"
import { TextInput } from "@astryxdesign/core/TextInput"
import { Token } from "@astryxdesign/core/Token"
import { VStack } from "@astryxdesign/core/VStack"

import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet"

// 0078: 목록 머리말 · 검색 · 정렬 · 선택 칩 · 빈 결과 · 필터 패널을 Astryx 로. 걸러내기 · 정렬 · 개수 계산 논리는 그대로.
// 그대로 둔 것: 바깥 배치(Tailwind 격자) · 모바일 필터 Sheet 와 그 열기 단추(Base UI 의 render 로 단추를 받는 구조).

export interface FilterGroup {
  id: string
  label: string
  options: readonly string[]
}

export interface SortOption {
  key: string
  label: string
}

interface RegistryExplorerProps<T> {
  title: string
  description: string
  searchPlaceholder: string
  items: T[]
  groups: readonly FilterGroup[]
  sortOptions: SortOption[]
  defaultSort: string
  countNoun: string
  getId: (item: T) => string
  getFacetValues: (item: T) => Record<string, string[]>
  getSearchText: (item: T) => string
  sortItems: (items: T[], sortKey: string) => T[]
  renderCard: (item: T, index: number) => ReactNode
}

type Selected = Record<string, string[]>

export function RegistryExplorer<T>({
  title,
  description,
  searchPlaceholder,
  items,
  groups,
  sortOptions,
  defaultSort,
  countNoun,
  getId,
  getFacetValues,
  getSearchText,
  sortItems,
  renderCard,
}: RegistryExplorerProps<T>) {
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState(defaultSort)
  const [selected, setSelected] = useState<Selected>({})

  // Precompute facet values + option counts once per item set.
  const facetsById = useMemo(() => {
    const map = new Map<string, Record<string, string[]>>()
    for (const item of items) map.set(getId(item), getFacetValues(item))
    return map
  }, [items, getId, getFacetValues])

  const counts = useMemo(() => {
    const result: Record<string, Record<string, number>> = {}
    for (const g of groups) {
      result[g.id] = {}
      for (const opt of g.options) result[g.id][opt] = 0
    }
    for (const item of items) {
      const fv = facetsById.get(getId(item)) ?? {}
      for (const g of groups) {
        const vals = fv[g.id] ?? []
        for (const opt of g.options) {
          if (vals.includes(opt)) result[g.id][opt] += 1
        }
      }
    }
    return result
  }, [items, groups, facetsById, getId])

  const toggle = (groupId: string, option: string) => {
    setSelected((prev) => {
      const current = prev[groupId] ?? []
      const next = current.includes(option)
        ? current.filter((o) => o !== option)
        : [...current, option]
      return { ...prev, [groupId]: next }
    })
  }

  const clearAll = () => {
    setSelected({})
    setQuery("")
  }

  const selectedEntries = useMemo(
    () =>
      Object.entries(selected).flatMap(([groupId, opts]) =>
        opts.map((option) => ({ groupId, option })),
      ),
    [selected],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const result = items.filter((item) => {
      if (q && !getSearchText(item).toLowerCase().includes(q)) return false
      const fv = facetsById.get(getId(item)) ?? {}
      for (const g of groups) {
        const sel = selected[g.id] ?? []
        if (sel.length === 0) continue
        const vals = fv[g.id] ?? []
        if (!sel.some((s) => vals.includes(s))) return false
      }
      return true
    })
    return sortItems(result, sort)
  }, [items, query, selected, sort, groups, facetsById, getId, getSearchText, sortItems])

  const hasFilters = selectedEntries.length > 0 || query.length > 0

  const filterPanel = (
    <FilterPanel groups={groups} selected={selected} counts={counts} onToggle={toggle} />
  )

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 md:px-8 md:py-10">
      {/* Header */}
      <div className="flex flex-col gap-4 pb-6">
        <VStack gap={2}>
          <Heading level={1}>{title}</Heading>
          <div className="max-w-2xl">
            <Text type="body" color="secondary" display="block">
              {description}
            </Text>
          </div>
        </VStack>
        <div className="max-w-2xl">
          <TextInput
            type="search"
            label="검색"
            isLabelHidden
            value={query}
            onChange={(value) => setQuery(value)}
            placeholder={searchPlaceholder}
            startIcon={Search}
            hasClear
          />
        </div>
      </div>

      {/* Selected filter chips */}
      <div className="flex flex-wrap items-center gap-2 border-t border-border py-4">
        <Text type="label" color="secondary">
          선택된 필터
        </Text>
        {selectedEntries.length > 0 ? (
          selectedEntries.map(({ groupId, option }) => (
            <Token
              key={`${groupId}-${option}`}
              label={option}
              size="sm"
              color="blue"
              onRemove={() => toggle(groupId, option)}
            />
          ))
        ) : (
          <Text type="supporting" color="disabled">
            없음
          </Text>
        )}
        {hasFilters && (
          <div className="ml-auto">
            <AstryxButton
              label="전체 초기화"
              variant="ghost"
              size="sm"
              icon={<X className="size-4" />}
              onClick={clearAll}
            />
          </div>
        )}
      </div>

      {/* Body: filter sidebar + results */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        {/* Desktop sidebar */}
        <aside className="hidden w-60 shrink-0 lg:block">
          <div className="sticky top-6">
            <Card padding={4}>{filterPanel}</Card>
          </div>
        </aside>

        {/* Results */}
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {/* Mobile filter trigger */}
              <Sheet>
                <SheetTrigger
                  render={
                    <Button type="button" variant="outline" size="sm" className="lg:hidden" />
                  }
                >
                  <SlidersHorizontal data-icon="inline-start" />
                  필터
                  {selectedEntries.length > 0 && (
                    <span className="ml-1 inline-flex size-5 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
                      {selectedEntries.length}
                    </span>
                  )}
                </SheetTrigger>
                <SheetContent side="left" className="w-80 overflow-y-auto p-4">
                  <div className="pt-2">{filterPanel}</div>
                </SheetContent>
              </Sheet>
              <Text type="supporting">
                <Text weight="semibold" color="primary">
                  {filtered.length}
                </Text>
                개의 {countNoun}
              </Text>
            </div>

            <SegmentedControl label="정렬" size="sm" value={sort} onChange={setSort}>
              {sortOptions.map((o) => (
                <SegmentedControlItem key={o.key} value={o.key} label={o.label} />
              ))}
            </SegmentedControl>
          </div>

          {filtered.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((item, i) => (
                <div key={getId(item)}>{renderCard(item, i)}</div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-border py-8">
              <EmptyState
                title="조건에 맞는 결과가 없습니다"
                description="필터를 조정하거나 검색어를 변경해 보세요."
                icon={<Search className="size-6" />}
                actions={
                  hasFilters ? (
                    <AstryxButton label="전체 초기화" variant="secondary" onClick={clearAll} />
                  ) : undefined
                }
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Filter panel                                                        */
/* ------------------------------------------------------------------ */

function FilterPanel({
  groups,
  selected,
  counts,
  onToggle,
}: {
  groups: readonly FilterGroup[]
  selected: Selected
  counts: Record<string, Record<string, number>>
  onToggle: (groupId: string, option: string) => void
}) {
  return (
    <VStack gap={2}>
      <HStack gap={1.5} align="center">
        <SlidersHorizontal className="size-4 text-primary" />
        <Text type="label" weight="semibold">
          필터
        </Text>
      </HStack>
      {groups.map((group) => (
        <FilterGroupSection
          key={group.id}
          group={group}
          selected={selected[group.id] ?? []}
          counts={counts[group.id] ?? {}}
          onToggle={(option) => onToggle(group.id, option)}
        />
      ))}
    </VStack>
  )
}

function FilterGroupSection({
  group,
  selected,
  counts,
  onToggle,
}: {
  group: FilterGroup
  selected: string[]
  counts: Record<string, number>
  onToggle: (option: string) => void
}) {
  return (
    <div className="border-t border-border pt-2">
      <Collapsible
        trigger={
          <HStack gap={1.5} align="center">
            <Text type="label">{group.label}</Text>
            {selected.length > 0 && <Badge variant="blue" label={String(selected.length)} />}
          </HStack>
        }
      >
        <CheckboxList
          label={group.label}
          isLabelHidden
          density="compact"
          value={selected}
          onChange={(values) => {
            // 바뀐 옵션(하나)만 상위의 토글로 알린다 — 상위는 옵션 하나씩 켜고 끄는 약속이다.
            const changed = [
              ...values.filter((v) => !selected.includes(v)),
              ...selected.filter((v) => !values.includes(v)),
            ]
            changed.forEach(onToggle)
          }}
        >
          {group.options.map((option) => (
            <CheckboxListItem
              key={option}
              value={option}
              label={option}
              endContent={<Text type="supporting">{counts[option] ?? 0}</Text>}
            />
          ))}
        </CheckboxList>
      </Collapsible>
    </div>
  )
}
