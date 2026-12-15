"use client"

import { ChevronRight, Database, Download, Folder, HardDrive, RefreshCw } from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  bucketObjectDownloadUrl,
  formatBytes,
  formatTime,
  listBucketObjects,
  listBuckets,
  listStorageObjects,
  storageObjectDownloadUrl,
  type BucketListing,
  type StorageBucket,
  type StorageObject,
} from "@/lib/api/storage"
import { cn } from "@/lib/utils"
import { EmptyState, ErrorState, LoadingState } from "@/components/states"

type View = "records" | "buckets"
type Load<T> = { kind: "loading" } | { kind: "ok"; data: T } | { kind: "error"; message: string }

/**
 * 관리 화면의 저장소 둘러보기. 읽기만 한다.
 *  - 저장 기록: AI Works 테이블 storage_object 행과 그 파일을 쓰는 행(모델 묶음 · 데이터셋 판 · 추론 입력 …)
 *  - RustFS 버킷: 버킷 · 객체를 직접 나열(DB 에 기록되지 않은 객체도 보인다 — 예: dataset-orchestration 단계 파일)
 */
export function StorageBrowser() {
  const [view, setView] = useState<View>("records")
  return (
    <section className="mt-10 rounded-xl bg-card ring-1 ring-foreground/10">
      <div className="flex flex-col gap-4 border-b border-border p-5 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-0.5">
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <HardDrive className="size-4.5 text-primary" />
            저장소 (RustFS)
          </h2>
          <p className="text-sm text-muted-foreground">
            AI Works 테이블에 기록된 파일과 RustFS 버킷의 객체를 봅니다. 읽기 · 내려받기만 합니다.
          </p>
        </div>
        <Tabs value={view} onValueChange={(v) => v && setView(v as View)}>
          <TabsList>
            <TabsTrigger value="records">저장 기록</TabsTrigger>
            <TabsTrigger value="buckets">RustFS 버킷</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {view === "records" ? <RecordsView /> : <BucketsView />}
    </section>
  )
}

function Status({ load, empty, onRetry }: { load: Load<unknown>; empty: boolean; onRetry?: () => void }) {
  if (load.kind === "loading") return <LoadingState label="읽는 중" className="p-5" />
  if (load.kind === "error")
    return <ErrorState title="읽지 못했습니다" message={load.message} onRetry={onRetry} className="m-5 w-auto" />
  if (empty) return <EmptyState title="항목이 없습니다" className="m-5" />
  return null
}

function RecordsView() {
  const [load, setLoad] = useState<Load<StorageObject[]>>({ kind: "loading" })
  const [bucket, setBucket] = useState<string>("all")

  const read = useCallback(() => {
    setLoad({ kind: "loading" })
    listStorageObjects({ limit: 500 }).then((r) => setLoad(r.ok ? { kind: "ok", data: r.data.items } : { kind: "error", message: r.message }))
  }, [])
  useEffect(read, [read])

  const items = load.kind === "ok" ? load.data : []
  const buckets = useMemo(() => Array.from(new Set(items.map((o) => o.bucket_name))).sort(), [items])
  const shown = bucket === "all" ? items : items.filter((o) => o.bucket_name === bucket)

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
        <Button variant={bucket === "all" ? "default" : "outline"} size="sm" onClick={() => setBucket("all")}>
          전체 {items.length}
        </Button>
        {buckets.map((b) => (
          <Button key={b} variant={bucket === b ? "default" : "outline"} size="sm" onClick={() => setBucket(b)}>
            {b} {items.filter((o) => o.bucket_name === b).length}
          </Button>
        ))}
        <Button variant="ghost" size="icon" className="ml-auto" aria-label="다시 읽기" onClick={read}>
          <RefreshCw data-icon="inline-start" />
        </Button>
      </div>
      <Status load={load} empty={shown.length === 0} onRetry={read} />
      {shown.length > 0 && (
        <div className="overflow-x-auto p-5">
          <Table className="w-full border-collapse text-sm">
            <TableHeader>
              <TableRow className="border-b border-border text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <TableHead className="px-3 py-2.5 font-medium whitespace-normal">#</TableHead>
                <TableHead className="px-3 py-2.5 font-medium whitespace-normal">파일</TableHead>
                <TableHead className="px-3 py-2.5 font-medium whitespace-normal">위치</TableHead>
                <TableHead className="px-3 py-2.5 font-medium whitespace-normal">크기</TableHead>
                <TableHead className="px-3 py-2.5 font-medium whitespace-normal">쓰는 곳</TableHead>
                <TableHead className="px-3 py-2.5 font-medium whitespace-normal">기록 시각</TableHead>
                <TableHead className="px-3 py-2.5 text-right font-medium whitespace-normal">받기</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((o) => (
                <TableRow key={o.storage_object_id} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                  <TableCell className="px-3 py-3 font-mono text-xs text-muted-foreground whitespace-normal">{o.storage_object_id}</TableCell>
                  <TableCell className="px-3 py-3 whitespace-normal">
                    <div className="flex flex-col">
                      <span className="font-medium">{o.file_name}</span>
                      <span className="text-xs text-muted-foreground">{o.content_type ?? "형식 모름"}</span>
                    </div>
                  </TableCell>
                  <TableCell className="max-w-72 px-3 py-3 whitespace-normal">
                    <span className="block truncate font-mono text-xs text-muted-foreground" title={`${o.bucket_name}/${o.object_key}`}>
                      {o.bucket_name}/{o.object_key}
                    </span>
                  </TableCell>
                  <TableCell className="px-3 py-3 tabular-nums text-muted-foreground whitespace-normal">{formatBytes(o.size_bytes)}</TableCell>
                  <TableCell className="px-3 py-3 whitespace-normal">
                    <div className="flex flex-wrap gap-1">
                      {o.used_by.length === 0 ? (
                        <span className="text-xs text-muted-foreground">—</span>
                      ) : (
                        o.used_by.map((r) => (
                          <Badge key={`${r.table}-${r.column}-${r.id}`} variant="secondary" className="font-normal" title={`${r.table}.${r.column} = ${r.id}`}>
                            {r.label} #{r.id}
                          </Badge>
                        ))
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="px-3 py-3 text-xs tabular-nums text-muted-foreground whitespace-normal">{formatTime(o.created_at)}</TableCell>
                  <TableCell className="px-3 py-3 text-right whitespace-normal">
                    <a href={storageObjectDownloadUrl(o.storage_object_id)} download className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="내려받기">
                      <Download data-icon="inline-start" />
                    </a>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}

function BucketsView() {
  const [buckets, setBuckets] = useState<Load<StorageBucket[]>>({ kind: "loading" })
  const [open, setOpen] = useState<{ bucket: string; prefix: string } | null>(null)
  const [listing, setListing] = useState<Load<BucketListing> | null>(null)

  const readBuckets = useCallback(() => {
    setBuckets({ kind: "loading" })
    listBuckets().then((r) => setBuckets(r.ok ? { kind: "ok", data: r.data.items } : { kind: "error", message: r.message }))
  }, [])
  useEffect(readBuckets, [readBuckets])

  useEffect(() => {
    if (!open) return
    const ctrl = new AbortController()
    setListing({ kind: "loading" })
    listBucketObjects(open.bucket, open.prefix, ctrl.signal)
      .then((r) => setListing(r.ok ? { kind: "ok", data: r.data } : { kind: "error", message: r.message }))
      .catch(() => {})
    return () => ctrl.abort()
  }, [open])

  // 한 단계 아래 「폴더」(접두어)와 파일로 나눠 보인다
  const entries = useMemo(() => {
    if (!open || listing?.kind !== "ok") return { folders: [] as string[], files: [] as BucketListing["items"] }
    const folders = new Set<string>()
    const files: BucketListing["items"] = []
    for (const item of listing.data.items) {
      const rest = item.key.slice(open.prefix.length)
      const slash = rest.indexOf("/")
      if (slash >= 0) folders.add(open.prefix + rest.slice(0, slash + 1))
      else files.push(item)
    }
    return { folders: [...folders].sort(), files }
  }, [open, listing])

  const crumbs = open ? open.prefix.split("/").filter(Boolean) : []

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-2 px-5 pt-4">
        {buckets.kind === "ok" &&
          buckets.data.map((b) => (
            <Button
              key={b.name}
              variant={open?.bucket === b.name ? "default" : "outline"}
              size="sm"
              onClick={() => setOpen({ bucket: b.name, prefix: "" })}
              title={`${b.object_count.toLocaleString("ko-KR")}개 · ${formatBytes(b.size_bytes)}`}
            >
              <Database data-icon="inline-start" />
              {b.name}
              <span className="text-xs opacity-70">
                {b.object_count.toLocaleString("ko-KR")}
                {b.truncated ? "+" : ""}
              </span>
            </Button>
          ))}
        <Button variant="ghost" size="icon" className="ml-auto" aria-label="다시 읽기" onClick={readBuckets}>
          <RefreshCw data-icon="inline-start" />
        </Button>
      </div>
      <Status load={buckets} empty={buckets.kind === "ok" && buckets.data.length === 0} onRetry={readBuckets} />

      {!open ? (
        buckets.kind === "ok" && buckets.data.length > 0 && <p className="p-5 text-sm text-muted-foreground">버킷을 고르면 객체를 봅니다.</p>
      ) : (
        <div className="flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-center gap-1 text-sm">
            <button type="button" className="font-medium text-primary hover:underline" onClick={() => setOpen({ bucket: open.bucket, prefix: "" })}>
              {open.bucket}
            </button>
            {crumbs.map((c, i) => (
              <span key={i} className="flex items-center gap-1">
                <ChevronRight className="size-3.5 text-muted-foreground" />
                <button
                  type="button"
                  className="font-mono text-xs hover:underline"
                  onClick={() => setOpen({ bucket: open.bucket, prefix: crumbs.slice(0, i + 1).join("/") + "/" })}
                >
                  {c}
                </button>
              </span>
            ))}
          </div>
          {listing && <Status load={listing} empty={listing.kind === "ok" && entries.folders.length + entries.files.length === 0} />}
          {listing?.kind === "ok" && entries.folders.length + entries.files.length > 0 && (
            <div className="overflow-x-auto">
              <Table className="w-full border-collapse text-sm">
                <TableHeader>
                  <TableRow className="border-b border-border text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    <TableHead className="px-3 py-2.5 font-medium whitespace-normal">이름</TableHead>
                    <TableHead className="px-3 py-2.5 font-medium whitespace-normal">크기</TableHead>
                    <TableHead className="px-3 py-2.5 font-medium whitespace-normal">바뀐 시각</TableHead>
                    <TableHead className="px-3 py-2.5 font-medium whitespace-normal">DB 기록</TableHead>
                    <TableHead className="px-3 py-2.5 text-right font-medium whitespace-normal">받기</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.folders.map((f) => (
                    <TableRow key={f} className="border-b border-border/60 hover:bg-muted/40">
                      <TableCell className="px-3 py-2.5 whitespace-normal" colSpan={5}>
                        <button type="button" className="flex items-center gap-2 font-mono text-xs hover:underline" onClick={() => setOpen({ bucket: open.bucket, prefix: f })}>
                          <Folder className="size-4 text-primary" />
                          {f.slice(open.prefix.length)}
                        </button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {entries.files.map((o) => (
                    <TableRow key={o.key} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                      <TableCell className="max-w-96 px-3 py-2.5 whitespace-normal">
                        <span className="block truncate font-mono text-xs" title={o.key}>
                          {o.key.slice(open.prefix.length)}
                        </span>
                      </TableCell>
                      <TableCell className="px-3 py-2.5 tabular-nums text-muted-foreground whitespace-normal">{formatBytes(o.size_bytes)}</TableCell>
                      <TableCell className="px-3 py-2.5 text-xs tabular-nums text-muted-foreground whitespace-normal">{formatTime(o.last_modified)}</TableCell>
                      <TableCell className="px-3 py-2.5 text-xs text-muted-foreground whitespace-normal">{o.storage_object_id ? `#${o.storage_object_id}` : "—"}</TableCell>
                      <TableCell className="px-3 py-2.5 text-right whitespace-normal">
                        <a href={bucketObjectDownloadUrl(open.bucket, o.key)} download className={cn(buttonVariants({ variant: "ghost", size: "icon" }))} aria-label="내려받기">
                          <Download data-icon="inline-start" />
                        </a>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {listing.data.truncated && <p className="pt-3 text-xs text-muted-foreground">앞의 500개만 보입니다. 아래 폴더로 들어가면 더 좁혀 봅니다.</p>}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
