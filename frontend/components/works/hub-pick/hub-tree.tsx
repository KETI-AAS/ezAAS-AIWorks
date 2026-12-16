"use client"

import { useId, useMemo } from "react"

import { HubLoadError, HubLoading } from "@/components/works/hub-pick/hub-list"
import { AasTree } from "@/components/registry/aas-tree"
import type { HubItem } from "@/lib/data-source/contract"
import { parseAasTree } from "@/lib/aas/parse-aas-tree"
import { blockReason, pickedOf, type PickedHub, type TreeView } from "@/lib/works/hub-pick"

/** 가져온 Hub 항목의 AAS 트리와 「이 항목으로 계속」. 받은 상태를 그리기만 한다. */
export function HubTree({ item, view, onRetry, onContinue }: { item: HubItem; view: TreeView; onRetry: () => void; onContinue: (picked: PickedHub) => void }) {
  const titleId = useId()
  const reasonId = useId()
  const root = useMemo(() => (view.kind === "ok" ? parseAasTree(view.environment) : null), [view])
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

      {view.kind === "loading" ? <HubLoading>AAS를 불러오는 중이에요</HubLoading> : null}
      {view.kind === "empty" ? <p className="text-[15px] text-muted-foreground">이 AAS에는 내용이 없어요</p> : null}
      {view.kind === "too_large" ? <p role="alert" className="text-[15px] font-medium text-destructive">AAS 구조가 너무 커서 화면에 불러오지 못했어요</p> : null}
      {view.kind === "error" ? <HubLoadError title="AAS를 불러오지 못했어요" message={view.message} onRetry={onRetry} /> : null}
      {root ? (
        <div className="min-w-0 overflow-x-auto">
          <AasTree key={item.instance_key} root={root} />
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
