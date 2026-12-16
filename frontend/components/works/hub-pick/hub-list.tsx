"use client"

import { AlertTriangle, Loader2, RotateCcw, Search } from "lucide-react"

import type { HubItem } from "@/lib/data-source/contract"
import type { ListView } from "@/lib/works/hub-pick"
import { cn } from "@/lib/utils"

export function HubLoadError({ title, message, onRetry }: { title: string; message: string | null; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-xl bg-destructive/10 p-4">
      <p className="flex items-start gap-2 text-sm font-semibold text-destructive">
        <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" /> {title}
      </p>
      {message ? <p className="text-sm leading-relaxed">{message}</p> : null}
      <button type="button" onClick={onRetry} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-semibold hover:bg-muted">
        <RotateCcw aria-hidden className="size-3.5" /> 다시 시도
      </button>
    </div>
  )
}

export function HubLoading({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 aria-hidden className="size-4 animate-spin" /> {children}
    </p>
  )
}

/** 목록 한 줄. `open` = AAS 를 이 줄로 열어 둠, `fetched` = 그 AAS 를 읽어 옴. */
export function HubRow({ item, open, fetched, onFetch }: { item: HubItem; open: boolean; fetched: boolean; onFetch?: () => void }) {
  return (
    <li className={cn("rounded-xl border bg-card p-3", open ? "border-primary" : "border-border")}>
      <p className="text-sm font-semibold leading-snug">{item.name}</p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{item.updated_at?.slice(0, 10)}</span>
        <button type="button" onClick={onFetch} className="rounded-lg border border-primary px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10">
          {fetched ? "가져옴 ✓" : "가져오기 →"}
        </button>
      </div>
    </li>
  )
}

type HubListProps = {
  query: string
  view: ListView
  openKey: number | null
  fetchedKey: number | null
  onQuery: (query: string) => void
  onFetch: (item: HubItem) => void
  onRetry: () => void
}

/** 찾기 칸 + Hub 목록. 받은 상태를 그리기만 한다. */
export function HubList({ query, view, openKey, fetchedKey, onQuery, onFetch, onRetry }: HubListProps) {
  return (
    <>
      <label className="relative">
        <span className="sr-only">instance 이름 또는 ID로 찾기</span>
        <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="이름 또는 Instance ID" className="h-11 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      </label>
      {view.kind === "ok" ? (
        <ul className="flex flex-col gap-2">
          {view.items.map((item) => (
            <HubRow key={item.instance_key} item={item} open={item.instance_key === openKey} fetched={item.instance_key === fetchedKey} onFetch={() => onFetch(item)} />
          ))}
        </ul>
      ) : null}
      {view.kind === "loading" ? <HubLoading>Hub 목록을 불러오는 중이에요</HubLoading> : null}
      {view.kind === "empty" ? <p className="text-sm text-muted-foreground">{query.trim() ? "검색 결과가 없어요." : "가져올 Instance가 없어요."}</p> : null}
      {view.kind === "error" ? <HubLoadError title="Hub 목록을 불러오지 못했어요" message={view.message} onRetry={onRetry} /> : null}
    </>
  )
}
