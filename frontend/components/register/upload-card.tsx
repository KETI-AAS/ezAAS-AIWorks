"use client"

import { AlertTriangle, Check, LoaderCircle, UploadCloud } from "lucide-react"
import { useRef, useState } from "react"

import type { UploadStatus, UploadView } from "@/lib/register/upload-card"
import { cn } from "@/lib/utils"

// ver2 올리기 카드(FileField)의 겉모양: 빈 칸 · 고름 · 보내는 중 · 오류 넷. 상태는 lib/register/upload-card 가 정하고 여기는 그리기만 한다.
// 파일 입력은 카드 하나에 하나(sr-only)이고 고르기 · 끌어 놓기 동작은 예전 파일 칸과 같다. 진행률 막대는 없다(보내는 중은 돌아가는 표시 + 글자).

const TILE: Record<UploadStatus, string> = {
  empty: "bg-primary/10 text-primary",
  picked: "bg-success text-success-foreground",
  sending: "bg-secondary text-primary",
  error: "bg-destructive/10 text-destructive",
}

const FRAME: Record<UploadStatus, string> = {
  empty: "border-dashed border-border bg-card",
  picked: "border-success/40 bg-success/5",
  sending: "border-dashed border-primary bg-primary/5",
  error: "border-dashed border-destructive/60 bg-destructive/5",
}

const STATUS_WORD: Record<UploadStatus, string> = { empty: "빈 칸", picked: "고름", sending: "보내는 중", error: "오류" }

export function UploadCard({
  testId,
  fieldKey,
  accept,
  typesLabel,
  view,
  onChange,
  readOnly = false,
}: {
  testId: string
  // 오른쪽 패널이 눌러 찾아오는 자리 표시(고르기 단추에 붙는다)
  fieldKey?: string
  accept: string
  // 칸 밑에 보이는 받는 형식 안내 글(없으면 안 보인다)
  typesLabel?: string
  view: UploadView
  onChange?: (file: File | null) => void
  // 3 단계처럼 보기만 하는 카드: 고르기 · 끌어 놓기 없음
  readOnly?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const { status } = view
  const Icon = status === "picked" ? Check : status === "sending" ? LoaderCircle : status === "error" ? AlertTriangle : UploadCloud
  const canPick = !readOnly && status !== "sending"

  return (
    <div
      data-testid={testId}
      data-status={status}
      onDragOver={(e) => {
        if (!canPick) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        if (!canPick) return
        e.preventDefault()
        setDragging(false)
        onChange?.(e.dataTransfer.files[0] ?? null)
      }}
      className={cn(
        "flex flex-col gap-3 rounded-xl border-2 p-4 transition-colors sm:flex-row sm:items-center",
        FRAME[status],
        dragging && "border-primary bg-primary/5",
      )}
    >
      {!readOnly && (
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          disabled={status === "sending"}
          className="sr-only"
          tabIndex={-1}
          onChange={(event) => onChange?.(event.target.files?.[0] ?? null)}
        />
      )}
      <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", TILE[status])}>
        <Icon aria-hidden className={cn("size-5", status === "sending" && "animate-spin")} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5" aria-live="polite">
        <p className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 truncate text-sm font-semibold">{dragging ? "여기에 놓으세요" : view.title}</span>
          <span className="sr-only"> ({STATUS_WORD[status]})</span>
        </p>
        {view.detail && <p className="text-sm tabular-nums text-muted-foreground">{view.detail}</p>}
        {view.message && (
          <p className="text-sm font-medium text-destructive" role="alert" data-testid={`${testId}-message`}>
            {view.message}
          </p>
        )}
        {!view.message && status === "empty" && typesLabel && <p className="text-xs text-muted-foreground">{typesLabel}</p>}
      </div>
      {canPick && (
        <button
          type="button"
          data-reg-field={fieldKey}
          onClick={() => inputRef.current?.click()}
          className={cn(
            "shrink-0 self-start rounded-lg px-4 py-2 text-sm font-semibold sm:self-center focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            status === "empty" ? "bg-primary text-primary-foreground hover:bg-primary/90" : "border border-border bg-card hover:bg-muted",
          )}
        >
          {status === "empty" ? "파일 고르기" : "다른 파일로 바꾸기"}
        </button>
      )}
    </div>
  )
}
