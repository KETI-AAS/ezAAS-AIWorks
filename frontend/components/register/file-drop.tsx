"use client"

// 파일 놓는 자리(0121 시안). 진짜 <input type="file"> 하나를 투명하게 덮어 쓴다 —
// 누르기 · 끌어 놓기 · 고른 파일 · change 이벤트가 지금까지와 똑같다(값은 e.target.files[0]).
import { FileArchive, FileText, Upload } from "lucide-react"

import { cn } from "@/lib/utils"

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function FileDrop({
  accept,
  file,
  onFile,
  disabled,
  invalid,
  compact,
  emptyText,
  ariaLabel,
}: {
  accept: string
  file: File | null
  onFile: (file: File | null) => void
  disabled?: boolean
  invalid?: boolean
  compact?: boolean
  emptyText: string
  ariaLabel: string
}) {
  const KindIcon = accept === ".zip" ? FileArchive : FileText
  return (
    <div
      data-testid={`file-drop-${accept.slice(1)}`}
      data-state={file ? "picked" : "empty"}
      className={cn(
        "relative focus-within:ring-[3px] focus-within:ring-[color:var(--reg-ring)]/40",
        file
          ? cn(
              "flex items-center gap-3 rounded-xl border-[1.5px] bg-card px-3.5 py-3",
              invalid ? "border-[color:var(--reg-err-bd)] bg-[color:var(--reg-err-bg)]" : "border-border",
            )
          : cn(
              "flex flex-col items-center gap-2 rounded-xl border-2 border-dashed text-center",
              compact ? "gap-1 px-4 py-4" : "px-5 py-6",
              invalid ? "border-[color:var(--reg-err-bd)] bg-[color:var(--reg-err-bg)]" : "border-border bg-[color:var(--reg-zone-bg)]",
            ),
        disabled && "opacity-60",
      )}
    >
      {file ? (
        <>
          <span
            className={cn(
              "flex size-10 flex-none items-center justify-center rounded-[10px] bg-accent text-[color:var(--reg-ink)]",
              invalid && "bg-[color:var(--reg-err-bg)] text-[color:var(--reg-err-fg)]",
            )}
          >
            <KindIcon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <div className="break-all font-semibold">{file.name}</div>
            <div className="text-[13.5px] text-muted-foreground">{formatSize(file.size)}</div>
          </div>
          <span className="inline-flex h-9 items-center rounded-[9px] border-[1.5px] border-primary bg-card px-3.5 text-sm font-semibold text-[color:var(--reg-ink)]">
            바꾸기
          </span>
        </>
      ) : (
        <>
          <span
            className={cn(
              "flex items-center justify-center rounded-full bg-accent text-[color:var(--reg-ink)]",
              compact ? "size-[38px]" : "size-12",
            )}
          >
            {accept === ".zip" ? <FileArchive className={compact ? "size-5" : "size-6"} aria-hidden /> : <Upload className={compact ? "size-5" : "size-6"} aria-hidden />}
          </span>
          <b className={compact ? "text-[14.5px]" : "text-[15.5px]"}>{emptyText}</b>
          {!compact && (
            <span className="mt-0.5 inline-flex h-9 items-center rounded-[9px] border-[1.5px] border-primary bg-card px-4 text-sm font-semibold text-[color:var(--reg-ink)]">
              파일 고르기
            </span>
          )}
        </>
      )}
      <input
        type="file"
        accept={accept}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        title=""
        className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
      />
    </div>
  )
}
