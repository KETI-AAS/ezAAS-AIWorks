"use client"

import { Download, FileArchive, HardDrive, LoaderCircle } from "lucide-react"
import { useEffect, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  formatBytes,
  formatTime,
  listStorageObjects,
  storageObjectDownloadUrl,
  type StorageObject,
} from "@/lib/api/storage"
import { cn } from "@/lib/utils"

type Source = { refTable: string; refId: number }

/**
 * 상세 화면의 「저장된 파일」 칸. 이 자산(모델 버전 · 데이터셋 판 등)을 가리키는 storage_object 행을 읽어
 * RustFS 의 버킷 · 객체 키 · 크기 · 해시를 보이고 내려받게 한다. 읽기만 한다.
 */
export function StorageFiles({
  sources,
  title = "저장된 파일",
  description = "RustFS(객체 저장소)에 저장되고 AI Works 테이블(storage_object)에 기록된 파일입니다.",
}: {
  sources: Source[]
  title?: string
  description?: string
}) {
  const [state, setState] = useState<{ kind: "loading" } | { kind: "ok"; items: StorageObject[] } | { kind: "error"; message: string }>({
    kind: "loading",
  })
  const key = sources.map((s) => `${s.refTable}:${s.refId}`).join(",")

  useEffect(() => {
    const ctrl = new AbortController()
    setState({ kind: "loading" })
    Promise.all(sources.map((s) => listStorageObjects({ refTable: s.refTable, refId: s.refId }, ctrl.signal)))
      .then((results) => {
        const failed = results.find((r) => !r.ok)
        if (failed && !failed.ok) {
          setState({ kind: "error", message: failed.message })
          return
        }
        const seen = new Map<number, StorageObject>()
        for (const r of results) if (r.ok) for (const o of r.data.items) seen.set(o.storage_object_id, o)
        setState({ kind: "ok", items: [...seen.values()] })
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setState({ kind: "error", message: "저장소 서비스에 연결하지 못했습니다." })
      })
    return () => ctrl.abort()
    // sources 는 key 로 비교한다(배열이 매번 새로 만들어져도 다시 읽지 않게)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HardDrive className="size-4 text-primary" />
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {state.kind === "loading" ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" /> 저장 기록을 읽는 중…
          </p>
        ) : state.kind === "error" ? (
          <p className="text-sm text-destructive">{state.message}</p>
        ) : state.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">기록된 파일이 없습니다.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {state.items.map((o) => (
              <div key={o.storage_object_id} className="flex flex-col gap-3 rounded-xl border border-border p-4 md:flex-row md:items-center">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <FileArchive className="size-5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium">{o.file_name}</span>
                    {o.used_by.map((r) => (
                      <Badge key={`${r.table}-${r.column}-${r.id}`} variant="secondary" className="font-normal">
                        {r.label}
                      </Badge>
                    ))}
                  </div>
                  <span className="truncate font-mono text-xs text-muted-foreground" title={`${o.bucket_name}/${o.object_key}`}>
                    s3://{o.bucket_name}/{o.object_key}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatBytes(o.size_bytes)} · {o.content_type ?? "형식 모름"} · {formatTime(o.created_at)} · 기록 번호 {o.storage_object_id}
                  </span>
                </div>
                <a
                  href={storageObjectDownloadUrl(o.storage_object_id)}
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }), "shrink-0")}
                  download
                >
                  <Download data-icon="inline-start" />
                  내려받기
                </a>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
