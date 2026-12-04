import { ChevronDown, SlidersHorizontal, X } from "lucide-react"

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
import type { FacetGroup } from "@/lib/registry-facets"

// 홈 필터 줄(9월 자리): 위 드롭다운 · 고른 값 · 찾은 수 · 초기화. 선택지는 받은 줄에 실제로 있는 값만(부르는 쪽이 준다).
export function HomeFilters({
  groups,
  selected,
  summary,
  onToggle,
  onReset,
}: {
  groups: readonly FacetGroup[]
  selected: Record<string, string[]>
  /** 찾는 중이면 찾은 수 한 줄, 아니면 null. */
  summary: string | null
  onToggle: (groupId: string, option: string) => void
  onReset: () => void
}) {
  const chips = Object.entries(selected).flatMap(([groupId, values]) => values.map((value) => ({ groupId, value })))
  return (
    <section
      data-testid="home-filters"
      className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 ring-1 ring-foreground/5 md:p-5"
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <SlidersHorizontal className="size-4 self-center text-primary" />
          필터
        </span>
        <span className="text-xs text-muted-foreground">고른 값에 맞는 모델 · 데이터셋만 아래에 보입니다.</span>
      </div>

      {groups.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {groups.map((g) => (
            <FilterDropdown
              key={g.id}
              label={g.label}
              options={g.options}
              selected={selected[g.id] ?? []}
              onToggle={(option) => onToggle(g.id, option)}
            />
          ))}
        </div>
      )}

      {summary !== null && (
        <div className="flex flex-col gap-3 border-t border-border pt-4">
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {chips.map(({ groupId, value }) => (
                <button
                  key={`${groupId}-${value}`}
                  type="button"
                  onClick={() => onToggle(groupId, value)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 text-sm font-medium text-primary transition-colors hover:bg-primary/15"
                  aria-label={`${value} 필터 제거`}
                >
                  {value}
                  <X className="size-3.5" />
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-muted-foreground" data-testid="home-found">
              {summary}
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={onReset}>
              <X data-icon="inline-start" />
              필터 초기화
            </Button>
          </div>
        </div>
      )}
    </section>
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
              onSelect={(event) => event.preventDefault()}
            >
              {option}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
