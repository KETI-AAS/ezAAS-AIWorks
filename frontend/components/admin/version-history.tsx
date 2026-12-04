"use client"

import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { AasRow } from "@/lib/admin/admin-rows"
import { versionLines, type VersionLine } from "@/lib/admin/version-lines"

type Loaded = { kind: "loading" } | { kind: "ok"; lines: VersionLine[] } | { kind: "failed" }

// 「버전 기록」 창: 등록 서비스 읽기 길(GET /catalog/{models|datasets}/{번호})의 versions 를 그대로 보인다. 모델 · 데이터셋 줄만 연다.
export function VersionHistoryDialog({ row, onClose }: { row: AasRow | null; onClose: () => void }) {
  const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" })

  useEffect(() => {
    if (!row) return
    let alive = true
    setLoaded({ kind: "loading" })
    const path = row.type === "dataset" ? "datasets" : "models"
    void fetch(`/api/catalog/${path}/${row.id}`, { cache: "no-store" })
      .then(async (res) => {
        const lines = res.ok ? versionLines(await res.json()) : null
        if (alive) setLoaded(lines ? { kind: "ok", lines } : { kind: "failed" })
      })
      .catch(() => {
        if (alive) setLoaded({ kind: "failed" })
      })
    return () => {
      alive = false
    }
  }, [row])

  return (
    <Dialog open={row !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent showCloseButton={false} data-testid="version-dialog">
        <DialogHeader>
          <DialogTitle className="break-all">버전 기록{row ? ` — ${row.name}` : ""}</DialogTitle>
          <DialogDescription>등록 서버에 남은 버전입니다. 새 버전이 위에 있습니다.</DialogDescription>
        </DialogHeader>
        {loaded.kind === "loading" && <p className="text-sm text-muted-foreground">불러오는 중입니다.</p>}
        {loaded.kind === "failed" && (
          <p role="alert" className="text-sm text-destructive">
            버전 기록을 불러오지 못했습니다.
          </p>
        )}
        {loaded.kind === "ok" && (
          <ul className="flex max-h-72 flex-col divide-y divide-border overflow-y-auto text-sm">
            {loaded.lines.map((v) => (
              <li key={v.key} className="flex items-center justify-between gap-4 py-2" data-testid="version-line">
                <span className="break-all font-medium">{v.version}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{v.date}</span>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            닫기
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
