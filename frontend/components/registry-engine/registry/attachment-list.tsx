"use client"

// 모델 상세 「기술 정보」 안의 「첨부파일 (Attachments) n개」 목록(쓰기 6). 등록한 AASX 꾸러미 안의 파일을 보고 내려받는다.
import { useState } from "react"

import { AttachmentPreview, FileActions, useAttachments, type ViewTarget } from "@/components/registry-engine/registry/attachment-parts"
import { attachmentRows, baseName, previewKind } from "@/lib/aas/attachment-view"
import { fileSizeText } from "@/lib/works/admin-review"

export function AttachmentList({ versionId }: { versionId: number }) {
  const state = useAttachments(versionId)
  const [view, setView] = useState<ViewTarget | null>(null)
  const rows = state?.kind === "ok" ? attachmentRows(state.items) : null

  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-[15px] font-semibold">{rows ? rows.title : "첨부파일 (Attachments)"}</h3>
      <p className="text-sm text-muted-foreground">등록한 AASX 꾸러미(Package) 안에 들어 있는 파일이에요.</p>
      {state?.kind === "loading" ? <p className="text-[15px] text-muted-foreground">첨부 목록을 읽는 중이에요</p> : null}
      {state?.kind === "error" ? <p className="text-[15px] text-muted-foreground">{state.message}</p> : null}
      {state?.kind === "no_package" ? <p className="text-[15px] text-muted-foreground">이 모델은 AASX 꾸러미 기록이 없어 첨부를 볼 수 없어요.</p> : null}
      {rows && rows.stored.length === 0 && rows.missing.length === 0 ? <p className="text-[15px] text-muted-foreground">꾸러미에 첨부가 없어요.</p> : null}
      {rows && rows.stored.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {rows.stored.map((item) => (
            <li key={item.path} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{baseName(item.path)}</span>
              <span className="text-xs tabular-nums text-muted-foreground">{fileSizeText(item.size)}</span>
              <span className="text-xs text-muted-foreground">{item.referencedBy.length > 0 ? `${item.referencedBy[0]}${item.referencedBy.length > 1 ? ` 외 ${item.referencedBy.length - 1}곳` : ""}` : "가리키는 요소 없음"}</span>
              <FileActions action={{ kind: "stored", path: item.path, contentType: item.contentType, size: item.size, preview: previewKind(item.contentType, item.path) }} versionId={versionId} onView={setView} />
            </li>
          ))}
        </ul>
      ) : null}
      {rows && rows.missing.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {rows.missing.map((item) => (
            <li key={item.path} className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
              <span className="min-w-0 truncate">{item.referencedBy[0] ?? baseName(item.path)}</span>
              <FileActions action={{ kind: "missing", path: item.path }} versionId={versionId} onView={setView} />
            </li>
          ))}
        </ul>
      ) : null}
      {view ? <AttachmentPreview versionId={versionId} target={view} onClose={() => setView(null)} /> : null}
    </div>
  )
}
