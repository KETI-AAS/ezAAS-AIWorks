"use client"

import { Search } from "lucide-react"
import { useId, useMemo, useState } from "react"

import { HubLoadError, HubLoading } from "@/components/works/hub-pick/hub-list"
import { AasTree } from "@/components/registry-engine/registry/aas-tree"
import type { HubItem } from "@/lib/register/hub-client"
import { filterTree, openToSubmodels } from "@/lib/aas/filter-tree"
import { parseAasTree } from "@/lib/aas/parse-aas-tree"
import { blockReason, pickedOf, type PickedHub, type TreeView } from "@/lib/works/hub-pick"

/** 가져온 Hub 항목의 AAS 트리와 「이 항목으로 계속」. 받은 상태를 그리기만 한다. */
export function HubTree({ item, view, onRetry, onContinue }: { item: HubItem; view: TreeView; onRetry: () => void; onContinue: (picked: PickedHub) => void }) {
  const titleId = useId()
  const reasonId = useId()
  const root = useMemo(() => (view.kind === "ok" ? parseAasTree(view.environment) : null), [view])
  const [query, setQuery] = useState("")
  const found = useMemo(() => (root ? filterTree(root, query) : null), [root, query])
  const searching = query.trim() !== ""
  const reason = blockReason(item)
  const picked = pickedOf(item, view)

  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-5 self-start rounded-2xl bg-card p-5 ring-1 ring-border md:p-7">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold text-muted-foreground">AAS 구조</p>
        <h2 id={titleId} className="text-2xl font-bold tracking-tight text-balance">
          {item.name}
        </h2>
      </div>

      {item.already_registered === true ? (
        <p role="alert" className="rounded-xl bg-muted p-4 text-[15px] font-medium">
          이미 등록된 Instance예요. 이대로 등록하면 거절될 수 있어요. 다시 등록하려면 관리자에게 먼저 등록한 것을 지워 달라고 해 주세요.
        </p>
      ) : null}

      {view.kind === "loading" ? <HubLoading>AAS를 불러오는 중이에요</HubLoading> : null}
      {view.kind === "empty" ? <p className="text-[15px] text-muted-foreground">이 AAS에는 내용이 없어요</p> : null}
      {view.kind === "too_large" ? <p role="alert" className="text-[15px] font-medium text-destructive">AAS 구조가 너무 커서 화면에 불러오지 못했어요</p> : null}
      {view.kind === "error" ? <HubLoadError title="AAS를 불러오지 못했어요" message={view.message} onRetry={onRetry} /> : null}
      {root && found ? (
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="relative w-full sm:max-w-sm">
              <span className="sr-only">AAS 구조에서 찾기</span>
              <Search aria-hidden className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="이름 · idShort · 값으로 찾기"
                className="h-10 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
            {searching ? (
              <p role="status" className="text-sm text-muted-foreground">
                {found.hits > 0 ? `${found.hits}개 찾음` : "찾는 말이 든 항목이 없어요"}
              </p>
            ) : null}
          </div>
          {found.root ? (
            <div className="min-w-0 overflow-x-auto">
              <AasTree
                key={`${item.instance_key}:${query.trim().toLowerCase()}`}
                root={found.root}
                openAt={searching ? (node) => found.open.has(node.id) : openToSubmodels}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-3 border-t border-border pt-5 md:flex-row md:items-center md:justify-end">
        {reason ? (
          <p id={reasonId} className="text-sm font-medium text-muted-foreground md:mr-auto">
            {reason}
          </p>
        ) : null}
        <button
          type="button"
          disabled={!picked}
          aria-describedby={reason ? reasonId : undefined}
          onClick={picked ? () => onContinue(picked) : undefined}
          className="h-12 shrink-0 rounded-lg bg-primary px-6 text-base font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground"
        >
          이 항목으로 계속 →
        </button>
      </div>
    </section>
  )
}
