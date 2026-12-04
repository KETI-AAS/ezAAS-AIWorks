import { ArrowRight, Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { HOME_QUERY_MAX } from "@/lib/registry/home-search"

// 홈 찾기 칸(9월 자리). 누르거나 Enter 로 보내면 서버가 이름 · 태그로 찾는다 — 치는 동안 화면에서 거르지 않는다.
export function HomeSearchBox({
  value,
  pending,
  onChange,
  onSubmit,
}: {
  value: string
  pending: boolean
  onChange: (next: string) => void
  onSubmit: () => void
}) {
  return (
    <div className="flex w-full max-w-2xl flex-col gap-2">
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
        className="flex w-full flex-col gap-3 rounded-2xl border border-border bg-card p-2 ring-1 ring-foreground/5 sm:flex-row sm:items-center"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            name="q"
            value={value}
            maxLength={HOME_QUERY_MAX}
            aria-label="찾는 글"
            onChange={(event) => onChange(event.target.value)}
            placeholder="데이터셋 · 모델 · 태그로 찾아보세요"
            className="h-11 border-0 bg-transparent pl-9 text-sm shadow-none focus-visible:ring-0"
          />
        </div>
        <Button type="submit" className="h-11 shrink-0" aria-busy={pending}>
          {pending ? "찾는 중" : "찾아보기"}
          <ArrowRight data-icon="inline-end" />
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">모델 · 데이터셋의 이름과 태그에서 찾습니다.</p>
    </div>
  )
}
