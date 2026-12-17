"use client"

import { AlertTriangle, Check, FileText, FileUp, Loader2 } from "lucide-react"
import { useId, useState } from "react"

import { TermTip } from "@/components/ui/term-tip"
import { cn } from "@/lib/utils"
import { glossaryKeyOfLabel } from "@/lib/register/glossary"
import { formatSize } from "@/lib/data-source/view"
import { sourceLine, type Origin } from "@/lib/register/source-line"
import type { FileFieldState } from "@/lib/register/step2-choice"

export const fieldId = (scope: string | number, key: string) => `register-${scope}-${key.replace(".", "-")}`

export const controlClass = (invalid: boolean) =>
  cn(
    "w-full rounded-lg border bg-card px-3.5 text-[15px] outline-none transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/40",
    invalid ? "border-destructive bg-destructive/5" : "border-border",
  )

export const describedBy = (id: string, error?: string) => (error ? `${id}-error` : `${id}-source`)

function RequiredState({ done }: { done: boolean }) {
  return done ? (
    <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-success">
      <Check aria-hidden className="size-3.5" /> 완료
    </span>
  ) : (
    <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[13px] font-medium text-muted-foreground">필수</span>
  )
}

/**
 * `done` 을 주면 필수 칸이다. 칸 이름에 용어 풀이가 있으면(`glossary.ts`, 이름 글자로 찾는다) 이름 바로 뒤에 ⓘ 가 붙는다.
 * `decorative` 는 같은 이름을 다른 곳(legend)이 읽어 주는 칸 — 이름과 필수 표시만 화면 읽기에서 빼고 ⓘ 는 남긴다.
 */
export function FieldHead({ id, htmlFor, label, done, decorative }: { id?: string; htmlFor?: string; label: string; done?: boolean; decorative?: boolean }) {
  const content = (
    <>
      {label}
      {done === undefined ? null : <span className="sr-only"> (필수{done ? ", 완료" : ""})</span>}
    </>
  )
  const tipKey = glossaryKeyOfLabel(label)
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-1">
        {htmlFor ? (
          <label id={id} htmlFor={htmlFor} aria-hidden={decorative || undefined} className="text-[15px] font-semibold">
            {content}
          </label>
        ) : (
          <span id={id} aria-hidden={decorative || undefined} className="text-[15px] font-semibold">
            {content}
          </span>
        )}
        {tipKey ? <TermTip k={tipKey} /> : null}
      </div>
      {done === undefined ? null : decorative ? (
        <span aria-hidden>
          <RequiredState done={done} />
        </span>
      ) : (
        <RequiredState done={done} />
      )}
    </div>
  )
}

export function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} className="flex items-start gap-1.5 text-sm font-medium leading-relaxed text-destructive">
      <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      {children}
    </p>
  )
}

/** 값 칸 하나: 이름 · 입력 · 오류 · 출처 줄. */
export function ValueField({ id, label, done, error, origin, control = true, className, children }: { id: string; label: string; done?: boolean; error?: string; origin: Origin; control?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div data-value-field className={cn("flex min-w-0 flex-col gap-2", className)}>
      <FieldHead htmlFor={control ? id : undefined} label={label} done={done} />
      {children}
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
      <p data-source-line id={`${id}-source`} className="text-sm leading-relaxed text-muted-foreground">
        {sourceLine(origin)}
      </p>
    </div>
  )
}

/** 파일 칸. 상태 셋(빔 · 확인됨 · 오류)과 읽는 동안의 「확인 중」. */
export function FileSlot({ id, label, why, file, state, done, error, emptyText = "아직 올린 파일이 없어요", okText, chip, extra, fileIcon, onChange }: { id: string; label: string; why: string; file: File | null; state: FileFieldState; done?: boolean; error?: string; emptyText?: string; okText?: string; chip?: string | null; extra?: string | null; fileIcon?: boolean; onChange: (file: File | null) => void }) {
  const pickerId = useId()
  const [dragging, setDragging] = useState(false)
  const kind = state.kind
  const message = state.kind === "error" ? state.message : error

  const tile = {
    empty: message ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary",
    checking: "bg-primary/10 text-primary",
    ok: "bg-success text-success-foreground",
    error: "bg-destructive/10 text-destructive",
  }[kind]
  const TileIcon = kind === "checking" ? Loader2 : kind === "ok" ? (fileIcon ? FileText : Check) : message ? AlertTriangle : FileUp

  return (
    <div role="group" aria-labelledby={`${id}-label`} data-file-state={kind} className="flex flex-col gap-2">
      <FieldHead id={`${id}-label`} label={label} done={done} />
      <p className="text-sm leading-relaxed text-muted-foreground">{why}</p>
      <div
        onDragOver={(e) => {
          e.preventDefault()
          if (!file) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          const dropped = e.dataTransfer.files[0]
          if (!file && dropped) onChange(dropped)
        }}
        className={cn(
          "flex flex-col gap-4 rounded-xl border-2 p-4 transition-colors sm:flex-row sm:items-center md:p-5",
          kind === "ok"
            ? "border-success/40 bg-success/5"
            : message
              ? "border-dashed border-destructive/60 bg-destructive/5"
              : dragging || kind === "checking"
                ? "border-dashed border-primary bg-primary/5"
                : "border-dashed border-border bg-card",
        )}
      >
        <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-xl", tile)}>
          <TileIcon aria-hidden className={cn("size-6", kind === "checking" && "animate-spin")} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1" aria-live="polite">
          <p className="flex min-w-0 items-center gap-2 text-base font-semibold">
            <span className="truncate">{file ? file.name : dragging ? "여기에 놓으세요" : kind === "ok" && okText ? okText : emptyText}</span>
            {file && chip ? <span data-tool-chip className="shrink-0 rounded-md bg-primary/10 px-2 py-0.5 text-[13px] font-semibold text-primary">{chip}</span> : null}
          </p>
          {kind === "checking" ? (
            <p className="text-sm text-muted-foreground">확인 중…</p>
          ) : file && kind === "ok" ? (
            <p className="text-sm text-muted-foreground tabular-nums">{formatSize(file.size)} · 확인됨{extra ? ` · ${extra}` : ""}</p>
          ) : null}
        </div>
        {file ? (
          <button id={id} type="button" onClick={() => onChange(null)} className="shrink-0 self-start rounded-lg border border-border bg-card px-4 py-2 text-[15px] font-semibold hover:bg-muted sm:self-center">
            다른 파일로 바꾸기
          </button>
        ) : (
          <label htmlFor={id} className="shrink-0 cursor-pointer self-start rounded-lg bg-primary px-4 py-2.5 text-[15px] font-semibold text-primary-foreground hover:bg-primary/90 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 sm:self-center">
            파일 고르기
            <input
              id={id}
              type="file"
              className="sr-only"
              aria-labelledby={`${id}-label ${pickerId}`}
              aria-invalid={!!message}
              aria-describedby={message ? `${id}-error` : undefined}
              onChange={(e) => {
                const picked = e.target.files?.[0]
                if (picked) onChange(picked)
                e.target.value = ""
              }}
            />
            <span id={pickerId} className="sr-only">
              파일 고르기
            </span>
          </label>
        )}
      </div>
      {message ? <FieldError id={`${id}-error`}>{message}</FieldError> : null}
    </div>
  )
}
