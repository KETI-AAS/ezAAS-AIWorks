"use client"

import { AlertTriangle, Loader2, RotateCcw, Search } from "lucide-react"

import type { HubItem } from "@/lib/register/hub-client"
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

/** 고를 수는 있다(막지 않는다). 모르면(null · 옛 응답) 아무것도 보이지 않는다. */
function RegisteredMark() {
  return <span className="self-start rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">이미 등록됨</span>
}

/** 목록 한 줄. `open` = AAS 를 이 줄로 열어 둠, `fetched` = 그 AAS 를 읽어 옴. */
export function HubRow({ item, open, fetched, onFetch }: { item: Pick<HubItem, "name" | "updated_at" | "already_registered">; open: boolean; fetched: boolean; onFetch?: () => void }) {
  return (
    <li className={cn("rounded-xl border bg-card p-3", open ? "border-primary" : "border-border")}>
      <p className="text-sm font-semibold leading-snug">{item.name}</p>
      {item.already_registered === true ? <RegisteredMark /> : null}
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{item.updated_at?.slice(0, 10)}</span>
        <button type="button" onClick={onFetch} className="rounded-lg border border-primary px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10">
          {fetched ? "가져옴 ✓" : "가져오기 →"}
        </button>
      </div>
    </li>
  )
}

/** 넓은 목록 한 줄 — 아직 아무 AAS 도 열지 않은 첫 화면에서 쓴다. 값이 없으면 「—」. */
export function HubWideRow({ item, onFetch }: { item: HubItem; onFetch: () => void }) {
  return (
    <li className="grid grid-cols-1 items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:border-primary/60 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_7rem_6.5rem] md:gap-4">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="truncate text-[15px] font-semibold leading-snug" title={item.name}>
          {item.name}
        </p>
        {item.already_registered === true ? <RegisteredMark /> : null}
        {item.product_uri_missing ? (
          <p className="flex items-center gap-1 text-xs font-medium text-destructive">
            <AlertTriangle aria-hidden className="size-3.5 shrink-0" /> 제품 주소(URIOfTheProduct) 없음 — 등록 때 거절돼요
          </p>
        ) : null}
      </div>
      <p className="min-w-0 truncate text-sm text-muted-foreground">
        <span className="md:sr-only">작성자 </span>
        {item.uploader_login || "—"}
      </p>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
        {item.contains.map((c) => (
          <span key={c} className="rounded-md bg-primary/10 px-2 py-0.5 font-semibold text-primary">
            {c}
          </span>
        ))}
        <span className="text-muted-foreground">서브모델 {item.submodel_count ?? "—"}</span>
      </div>
      <p className="text-sm tabular-nums text-muted-foreground">
        <span className="md:sr-only">최종 수정일 </span>
        {item.updated_at?.slice(0, 10) || "—"}
      </p>
      <button type="button" onClick={onFetch} className="justify-self-start rounded-lg border border-primary px-3 py-1.5 text-sm font-semibold text-primary hover:bg-primary/10 md:justify-self-end">
        가져오기 →
      </button>
    </li>
  )
}

type HubListProps = {
  /** 첫 화면의 넓은 목록(정보 칸이 더 붙음). 기본은 왼쪽 좁은 목록. */
  wide?: boolean
  query: string
  view: ListView
  openKey: number | null
  fetchedKey: number | null
  onQuery: (query: string) => void
  onFetch: (item: HubItem) => void
  onRetry: () => void
}

/** 찾기 칸 + Hub 목록. 받은 상태를 그리기만 한다. */
export function HubList({ wide = false, query, view, openKey, fetchedKey, onQuery, onFetch, onRetry }: HubListProps) {
  return (
    <>
      <label className={cn("relative", wide && "md:max-w-md")}>
        <span className="sr-only">instance 이름 또는 ID로 찾기</span>
        <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="이름 또는 Instance ID" className="h-11 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      </label>
      {view.kind === "ok" && wide ? (
        <div className="flex flex-col gap-2">
          <div aria-hidden className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_7rem_6.5rem] gap-4 px-4 text-xs font-semibold text-muted-foreground md:grid">
            <span>이름</span>
            <span>작성자</span>
            <span>포함 서브모델</span>
            <span>최종 수정일</span>
            <span />
          </div>
          <ul className="flex flex-col gap-2">
            {view.items.map((item) => (
              <HubWideRow key={item.instance_key} item={item} onFetch={() => onFetch(item)} />
            ))}
          </ul>
        </div>
      ) : null}
      {view.kind === "ok" && !wide ? (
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
