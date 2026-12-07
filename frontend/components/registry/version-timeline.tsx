"use client"

import { GitCommitVertical } from "lucide-react"

import { useRowLimit } from "@/components/registry/detail-values"
import { Badge } from "@/components/ui/badge"
import type { VersionEntry } from "@/lib/registry-data"

// 값이 「—」 인 줄(바뀐 것 · 작성자)은 그리지 않는다. 20판이 넘으면 앞 다섯 판만 먼저 보인다.
export function VersionTimeline({ versions }: { versions: VersionEntry[] }) {
  const { shown, toggle } = useRowLimit(versions, versions.length > 20 ? 5 : undefined)
  return (
    <div className="flex flex-col gap-2">
    <ol className="relative flex flex-col">
      {shown.map((entry, i) => (
        <li key={entry.version} className="relative flex gap-4 pb-6 last:pb-0">
          {i < shown.length - 1 && (
            <span
              aria-hidden
              className="absolute left-[15px] top-8 h-[calc(100%-2rem)] w-px bg-border"
            />
          )}
          <span className="z-10 flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-card text-primary">
            <GitCommitVertical className="size-4" />
          </span>
          <div className="flex flex-1 flex-col gap-1.5 rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge variant={i === 0 ? "default" : "secondary"} className="font-mono">
                  {entry.version}
                </Badge>
                {i === 0 && (
                  <Badge variant="outline" className="text-emerald-600 dark:text-emerald-400">
                    최신
                  </Badge>
                )}
              </div>
              <span className="text-xs text-muted-foreground">{entry.date}</span>
            </div>
            {entry.changes !== "—" && <p className="text-sm text-foreground [overflow-wrap:anywhere]">{entry.changes}</p>}
            {entry.author !== "—" && <span className="text-xs text-muted-foreground">작성자 · {entry.author}</span>}
          </div>
        </li>
      ))}
    </ol>
    {toggle}
    </div>
  )
}
