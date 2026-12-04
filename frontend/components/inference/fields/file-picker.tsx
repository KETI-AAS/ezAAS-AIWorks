"use client"

import { FileUp, X } from "lucide-react"
import { useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { formatBytes } from "@/lib/inference/checks"
import { checkFileFormat } from "@/lib/inference/file-input"
import { cn } from "@/lib/utils"

import type { FilePartProps } from "./types"

const acceptOf = (formats: string[] | undefined) =>
  (formats ?? []).map((f) => (f.includes("/") || f.startsWith(".") ? f : `.${f}`)).join(",")

// 고르거나 끌어다 놓는 칸. 이름 · 크기 · 지우기 · 형식 검사를 맡고, 미리보기는 children 이 그린다.
export function FilePicker({
  field,
  file,
  onChange,
  ariaLabel,
  invalid,
  disabled,
  look = "row",
  children,
}: FilePartProps & { look?: "row" | "card"; children?: React.ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const check = file ? checkFileFormat(field, file) : null

  const take = (list: FileList | null) => {
    const f = list?.[0]
    if (f) onChange(f)
  }

  return (
    <div className="flex flex-col gap-2" data-testid="file-field" data-dtype={field.dtype}>
      <div
        onDragOver={(e) => {
          e.preventDefault()
          if (!disabled) setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          if (!disabled) take(e.dataTransfer.files)
        }}
        data-look={look}
        className={cn(
          look === "card"
            ? "flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-4 py-10 text-center text-sm"
            : "flex flex-wrap items-center gap-3 rounded-lg border border-dashed px-3 py-3 text-sm",
          over ? "border-primary bg-primary/5" : "border-border bg-muted/30",
          invalid && "border-destructive",
        )}
      >
        {look === "card" ? (
          <span aria-hidden className="flex size-12 items-center justify-center rounded-full bg-secondary text-primary">
            <FileUp className="size-5" />
          </span>
        ) : (
          <FileUp className="size-4 shrink-0 text-muted-foreground" />
        )}
        <input
          ref={input}
          type="file"
          className="sr-only"
          aria-label={ariaLabel}
          accept={acceptOf(field.fileFormats)}
          disabled={disabled}
          onChange={(e) => {
            take(e.target.files)
            e.target.value = ""
          }}
        />
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => input.current?.click()}>
          파일 고르기
        </Button>
        <span className="text-xs text-muted-foreground">
          {look === "card" ? "이미지를 여기로 끌어 놓으세요." : "여기로 끌어다 놓아도 됩니다."}
          {field.fileFormats?.length ? ` 받는 형식: ${field.fileFormats.join(", ")}` : ""}
        </span>
      </div>

      {file ? (
        <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="file-chosen">
          <span className="break-all font-mono text-xs">{file.name}</span>
          <span className="text-xs text-muted-foreground">{formatBytes(file.size)}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="고른 파일 지우기"
            disabled={disabled}
            onClick={() => onChange(null)}
          >
            <X />
          </Button>
        </div>
      ) : null}

      {check && !check.ok ? (
        <p role="alert" data-testid="file-format-error" className="text-xs text-destructive">
          {check.message}
        </p>
      ) : (
        children
      )}
    </div>
  )
}
