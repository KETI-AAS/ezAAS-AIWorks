import { LoaderCircle } from "lucide-react"

import { SearchInput } from "@/components/ui/search-input"
import { LIVE_SEARCH_DELAY_MS } from "@/lib/search/live-search"
import { HOME_QUERY_MAX, readHomeQuery } from "@/lib/registry/home-search"

// 홈 찾기 칸(9월 자리). 치는 대로(멈춤 뒤 한 번) 서버가 이름 · 태그로 찾는다. 단추는 없다 — Enter 는 결과 자리로 내려간다.
export function HomeSearchBox({
  value,
  pending,
  onSearch,
  onEnter,
}: {
  value: string
  pending: boolean
  onSearch: (next: string) => void
  onEnter: () => void
}) {
  return (
    <div className="flex w-full max-w-2xl flex-col gap-2">
      <form
        role="search"
        onSubmit={(event) => event.preventDefault()}
        className="flex w-full items-center gap-2 rounded-2xl border border-border bg-card p-2 ring-1 ring-foreground/5"
      >
        <SearchInput
          name="q"
          value={value}
          maxLength={HOME_QUERY_MAX}
          normalize={readHomeQuery}
          aria-label="찾는 글"
          onSearch={onSearch}
          delayMs={LIVE_SEARCH_DELAY_MS}
          onEnter={onEnter}
          placeholder="데이터셋 · 모델 · 태그로 찾아보세요"
          wrapperClassName="flex-1"
          className="h-11 border-0 bg-transparent text-sm shadow-none focus-visible:ring-0"
        />
        {pending && <LoaderCircle className="mr-2 size-4 shrink-0 animate-spin text-muted-foreground" aria-label="찾는 중" />}
      </form>
      <p className="text-xs text-muted-foreground">모델 · 데이터셋의 이름과 태그에서 찾습니다.</p>
    </div>
  )
}
