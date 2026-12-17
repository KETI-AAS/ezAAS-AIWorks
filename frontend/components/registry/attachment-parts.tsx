"use client"

// 첨부(쓰기 6)의 화면 조각 셋: 목록을 읽는 훅 · 파일 단추 · 작은 미리보기 칸. 규칙은 lib/aas/attachment-view.ts 에 있고 여기는 그리기만 한다.
// 「보기」 는 글자(<pre>) 와 그림(<img>)으로만 그린다 — 받은 내용을 마크업으로 넣지 않는다.
import { X } from "lucide-react"
import { useEffect, useState } from "react"

import {
  baseName,
  PREVIEW_CAP_BYTES,
  previewText,
  readCapped,
  type AttachmentItem,
  type AttachmentsBody,
  type FileNodeAction,
  type PreviewKind,
} from "@/lib/aas/attachment-view"
import { koreanOr } from "@/lib/text/plain-issue"
import { fileSizeText } from "@/lib/works/admin-review"

export const attachmentListUrl = (versionId: number) => `/api/model-versions/${versionId}/attachments`
export const attachmentFileUrl = (versionId: number, path: string) => `${attachmentListUrl(versionId)}/file?path=${encodeURIComponent(path)}`

export type AttachmentsState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "no_package" }
  | { kind: "ok"; items: AttachmentItem[] }

const READ_FAILED = "첨부 목록을 읽지 못했어요"

/** 판의 첨부 목록을 한 번 읽는다. versionId 가 null 이면(견본 줄) 읽지 않는다. */
export function useAttachments(versionId: number | null): AttachmentsState | null {
  const [state, setState] = useState<AttachmentsState>({ kind: "loading" })
  useEffect(() => {
    if (versionId === null) return
    const ctl = new AbortController()
    ;(async () => {
      try {
        const res = await fetch(attachmentListUrl(versionId), { signal: ctl.signal })
        const body = (await res.json().catch(() => null)) as (Partial<AttachmentsBody> & { error?: { message?: unknown } }) | null
        if (!res.ok) {
          const message = koreanOr(typeof body?.error?.message === "string" ? body.error.message : null, READ_FAILED)
          setState({ kind: "error", message })
        } else if (body?.state === "no_package") setState({ kind: "no_package" })
        else if (body?.state === "ok" && Array.isArray(body.items)) setState({ kind: "ok", items: body.items })
        else setState({ kind: "error", message: READ_FAILED })
      } catch {
        if (!ctl.signal.aborted) setState({ kind: "error", message: READ_FAILED })
      }
    })()
    return () => ctl.abort()
  }, [versionId])
  return versionId === null ? null : state
}

export type ViewTarget = { path: string; contentType: string; size: number; kind: PreviewKind }

const buttonClass = "rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-muted"

/** 노드 · 목록 줄 하나의 단추. 꾸러미에 있으면 보기(열 수 있는 형식만) · 내려받기, 없으면 흐린 안내. */
export function FileActions({ action, versionId, onView }: { action: FileNodeAction; versionId: number; onView: (target: ViewTarget) => void }) {
  if (action.kind === "none") return null
  if (action.kind === "missing") return <span className="shrink-0 text-[11px] text-muted-foreground">꾸러미에 파일 없음</span>
  const { path, contentType, size, preview } = action
  return (
    <span className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {preview ? (
        <button type="button" className={buttonClass} onClick={() => onView({ path, contentType, size, kind: preview })}>
          보기
        </button>
      ) : null}
      <a className={buttonClass} href={attachmentFileUrl(versionId, path)} download>
        내려받기
      </a>
    </span>
  )
}

const IMAGE_CAP_BYTES = 5 * 1024 * 1024

type Shown = { kind: "loading" } | { kind: "error" } | { kind: "text"; text: string; truncated: boolean } | { kind: "image"; src: string } | { kind: "too_big" }

/** 첨부 하나의 작은 미리보기. 글은 앞 64 KB 까지(JSON 은 다 읽었을 때 들여써 정리) · 그림은 5 MB 까지. */
export function AttachmentPreview({ versionId, target, onClose }: { versionId: number; target: ViewTarget; onClose: () => void }) {
  const [shown, setShown] = useState<Shown>({ kind: "loading" })
  const { path, kind, size } = target
  useEffect(() => {
    const ctl = new AbortController()
    let objectUrl: string | null = null
    setShown({ kind: "loading" })
    ;(async () => {
      try {
        if (kind === "image" && size > IMAGE_CAP_BYTES) return setShown({ kind: "too_big" })
        const res = await fetch(attachmentFileUrl(versionId, path), { signal: ctl.signal })
        if (!res.ok || !res.body) return setShown({ kind: "error" })
        if (kind === "image") {
          objectUrl = URL.createObjectURL(await res.blob())
          return setShown({ kind: "image", src: objectUrl })
        }
        const { bytes, truncated } = await readCapped(res.body, PREVIEW_CAP_BYTES)
        setShown({ kind: "text", text: previewText(new TextDecoder().decode(bytes), kind, truncated), truncated })
      } catch {
        if (!ctl.signal.aborted) setShown({ kind: "error" })
      }
    })()
    return () => {
      ctl.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [versionId, path, kind, size])

  return (
    <section aria-label="첨부 미리보기" className="flex flex-col gap-2 rounded-xl border border-border bg-muted/30 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-sm font-medium">
          {baseName(path)} <span className="font-normal text-muted-foreground">· {fileSizeText(size)}</span>
        </p>
        <button type="button" aria-label="미리보기 닫기" className="flex size-6 shrink-0 items-center justify-center rounded-md hover:bg-muted" onClick={onClose}>
          <X aria-hidden className="size-4" />
        </button>
      </div>
      {shown.kind === "loading" ? <p className="text-xs text-muted-foreground">불러오는 중이에요</p> : null}
      {shown.kind === "error" ? <p className="text-xs text-destructive">파일을 불러오지 못했어요. 내려받기로 받아 보세요.</p> : null}
      {shown.kind === "too_big" ? <p className="text-xs text-muted-foreground">그림이 커서 보기로 열지 않아요. 내려받기로 받아 보세요.</p> : null}
      {shown.kind === "text" ? (
        <>
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-border bg-card p-3 font-mono text-xs leading-relaxed">{shown.text}</pre>
          {shown.truncated ? <p className="text-xs text-muted-foreground">앞 64 KB 만 보여요. 전체는 내려받기로 받아 보세요.</p> : null}
        </>
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {shown.kind === "image" ? <img src={shown.src} alt={baseName(path)} className="max-h-72 max-w-full self-start rounded-lg border border-border bg-card object-contain" /> : null}
    </section>
  )
}
