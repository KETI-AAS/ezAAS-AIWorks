"use client"

// 자산 등록 입력 부품. 겉모양은 ver2 등록 화면(components/works/register-form)에서 왔고,
// 값 · 파일은 실제 등록(register-workflow)이 쓰는 것을 그대로 받는다(파일은 고른 File 을 그대로 보관한다 — 올리기는 「등록하기」 때).
import { AlertTriangle, Boxes, Check, Database, FileUp, Plus, X } from "lucide-react"
import { useId, useState } from "react"

import { cn } from "@/lib/utils"
import { KEYWORD_MAX_CHARS, KEYWORDS_MAX, KEYWORD_SUGGESTIONS, SUMMARY_MAX, VISIBILITY_OPTIONS, type Visibility } from "@/lib/works/register-fields"

export type Group = "model" | "dataset"

export const GROUP_LABEL: Record<Group, string> = { model: "모델", dataset: "데이터셋" }
export const GROUP_ICON = { model: Boxes, dataset: Database }
export const GROUP_TILE = { model: "bg-primary text-primary-foreground", dataset: "bg-accent text-accent-foreground" }

/** 칸으로 옮겨 가기(작성 현황의 남은 칸 단추)에 쓰는 요소 번호. */
export const fieldId = (group: Group, key: string) => `register-${group}-${key}`

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`
}

const controlClass = (invalid: boolean) =>
  cn(
    "w-full rounded-lg border bg-card px-3.5 text-[15px] outline-none transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/40",
    invalid ? "border-destructive bg-destructive/5" : "border-border",
  )

const describedBy = (id: string, error?: string, hint?: unknown) => (error ? `${id}-error` : hint ? `${id}-hint` : undefined)

/** 필수 · 선택 · 완료 표시. required 가 아니면 「선택」(채우면 완료). */
function RequiredState({ done, required }: { done: boolean; required: boolean }) {
  if (done)
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-success">
        <Check aria-hidden className="size-3.5" /> 완료
      </span>
    )
  return (
    <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[13px] font-medium text-muted-foreground">
      {required ? "필수" : "선택"}
    </span>
  )
}

function FieldHead({
  id,
  htmlFor,
  label,
  done,
  required = true,
}: {
  id?: string
  htmlFor?: string
  label: string
  done: boolean
  required?: boolean
}) {
  const content = (
    <>
      {label}
      <span className="sr-only"> ({required ? "필수" : "선택"}{done ? ", 완료" : ""})</span>
    </>
  )
  return (
    <div className="flex items-center justify-between gap-3">
      {htmlFor ? (
        <label id={id} htmlFor={htmlFor} className="text-[15px] font-semibold">
          {content}
        </label>
      ) : (
        <span id={id} className="text-[15px] font-semibold">
          {content}
        </span>
      )}
      <RequiredState done={done} required={required} />
    </div>
  )
}

function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} className="flex items-start gap-1.5 text-sm font-medium leading-relaxed text-destructive">
      <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      {children}
    </p>
  )
}

function Field({
  id,
  label,
  done,
  error,
  hint,
  note,
  children,
  className,
}: {
  id: string
  label: string
  done: boolean
  error?: string
  hint?: React.ReactNode
  /** 라벨 바로 밑에 보이는 설명(값이 어디서 왔는지 등). hint 는 입력 칸 밑에 보인다. */
  note?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      <FieldHead htmlFor={id} label={label} done={done} />
      {note ? (
        <p id={`${id}-note`} className="-mt-1 text-sm leading-relaxed text-muted-foreground">
          {note}
        </p>
      ) : null}
      {children}
      {error ? (
        <FieldError id={`${id}-error`}>{error}</FieldError>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-sm leading-relaxed text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

export function TextField({
  id,
  label,
  value,
  placeholder,
  error,
  locked = false,
  className,
  onBlur,
  onChange,
}: {
  id: string
  label: string
  value: string
  placeholder: string
  error?: string
  /** 고칠 수 없는 값(이미 등록된 데이터셋의 이름) */
  locked?: boolean
  className?: string
  onBlur: () => void
  onChange: (v: string) => void
}) {
  return (
    <Field id={id} label={label} done={!!value.trim() && !error} error={error} className={className}>
      <input
        id={id}
        value={value}
        readOnly={locked}
        maxLength={120}
        placeholder={placeholder}
        aria-invalid={!!error}
        aria-describedby={describedBy(id, error)}
        onBlur={onBlur}
        onChange={(e) => onChange(e.target.value)}
        className={cn(controlClass(!!error), "h-11", locked && "bg-muted text-muted-foreground")}
      />
    </Field>
  )
}

export function SelectField({
  id,
  label,
  value,
  options,
  labelOf = (option) => option,
  hint,
  note,
  error,
  className,
  onBlur,
  onChange,
}: {
  id: string
  label: string
  value: string
  options: readonly string[]
  /** 화면에 보일 글자. 없으면 값 그대로. */
  labelOf?: (option: string) => string
  hint?: string
  /** 라벨 바로 밑 설명 */
  note?: string
  error?: string
  className?: string
  onBlur: () => void
  onChange: (v: string) => void
}) {
  const described = [note ? `${id}-note` : undefined, describedBy(id, error, hint)].filter(Boolean).join(" ") || undefined
  return (
    <Field id={id} label={label} done={!!value && !error} error={error} hint={hint} note={note} className={className}>
      <select
        id={id}
        value={value}
        aria-invalid={!!error}
        aria-describedby={described}
        onBlur={onBlur}
        onChange={(e) => onChange(e.target.value)}
        className={cn(controlClass(!!error), "h-11", !value && "text-muted-foreground")}
      >
        <option value="" disabled>
          선택해 주세요
        </option>
        {options.map((o) => (
          <option key={o} value={o} className="text-foreground">
            {labelOf(o)}
          </option>
        ))}
      </select>
    </Field>
  )
}

export function SummaryField({
  id,
  value,
  placeholder,
  error,
  className,
  onBlur,
  onChange,
}: {
  id: string
  value: string
  placeholder: string
  error?: string
  className?: string
  onBlur: () => void
  onChange: (v: string) => void
}) {
  return (
    <Field id={id} label="개요" done={!!value.trim() && !error} error={error} hint={`${value.trim().length}/${SUMMARY_MAX}자`} className={className}>
      <textarea
        id={id}
        value={value}
        rows={3}
        placeholder={placeholder}
        aria-invalid={!!error}
        aria-describedby={describedBy(id, error, true)}
        onBlur={onBlur}
        onChange={(e) => onChange(e.target.value)}
        className={cn(controlClass(!!error), "resize-y py-3 leading-relaxed")}
      />
    </Field>
  )
}

export function KeywordField({
  id,
  value,
  error,
  onBlur,
  onChange,
}: {
  id: string
  value: string[]
  error?: string
  onBlur: () => void
  onChange: (v: string[]) => void
}) {
  const [draft, setDraft] = useState("")
  const full = value.length >= KEYWORDS_MAX
  const add = (word: string) => {
    const w = word.trim().replace(/,$/, "").slice(0, KEYWORD_MAX_CHARS)
    if (w && !value.includes(w) && !full) onChange([...value, w])
    setDraft("")
  }
  const suggestions = full ? [] : KEYWORD_SUGGESTIONS.filter((s) => !value.includes(s))
  return (
    <Field id={id} label="키워드" done={value.length > 0 && !error} error={error} hint={`입력 후 Enter로 추가해요. 최대 ${KEYWORDS_MAX}개 · 낱말당 ${KEYWORD_MAX_CHARS}자.`}>
      <div className={cn(controlClass(!!error), "flex min-h-11 flex-wrap items-center gap-1.5 px-2 py-1.5 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/40")}>
        {value.map((k) => (
          <span key={k} className="inline-flex items-center gap-1 rounded-md bg-primary/10 py-1 pl-2.5 pr-1 text-sm font-medium text-primary">
            {k}
            <button type="button" onClick={() => onChange(value.filter((v) => v !== k))} aria-label={`키워드 ${k} 빼기`} className="rounded p-0.5 hover:bg-primary/15">
              <X aria-hidden className="size-3.5" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          maxLength={KEYWORD_MAX_CHARS}
          disabled={full}
          aria-invalid={!!error}
          aria-describedby={describedBy(id, error, true)}
          placeholder={value.length ? "" : "예: 검사, 불량"}
          onBlur={() => {
            if (draft.trim()) add(draft)
            onBlur()
          }}
          onChange={(e) => (e.target.value.endsWith(",") ? add(e.target.value) : setDraft(e.target.value))}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return
            if (e.key === "Enter") {
              e.preventDefault()
              add(draft)
            } else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1))
          }}
          className="h-8 min-w-24 flex-1 bg-transparent px-1.5 text-[15px] outline-none"
        />
      </div>
      {suggestions.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {suggestions.map((s) => (
            <button key={s} type="button" onClick={() => onChange([...value, s])} className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-sm hover:bg-muted">
              <Plus aria-hidden className="size-3" /> {s}
            </button>
          ))}
        </div>
      ) : null}
    </Field>
  )
}

export function VisibilityField({ id, value, onChange }: { id: string; value: Visibility; onChange: (v: Visibility) => void }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="sr-only">공개 범위 (필수, 완료)</legend>
      <div aria-hidden>
        <FieldHead label="공개 범위" done />
      </div>
      <div className="grid h-11 grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {VISIBILITY_OPTIONS.map((o) => (
          <label
            key={o}
            className={cn(
              "flex cursor-pointer items-center justify-center rounded-md text-[15px] font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
              value === o ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            <input type="radio" name={id} value={o} checked={value === o} onChange={() => onChange(o)} className="sr-only" />
            {o}
          </label>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{value === "공개" ? "누구나 찾아보고 쓸 수 있어요." : "나와 관리자만 볼 수 있어요."}</p>
    </fieldset>
  )
}

/** 파일 고르기. 고른 File 을 그대로 넘긴다(올리기는 등록 때). required 가 아니면 「선택」 칸이다. */
export function FileField({
  id,
  label,
  accept,
  file,
  error,
  hint,
  required = true,
  onChange,
}: {
  id: string
  label: string
  accept: string
  file: File | null
  error?: string
  hint?: React.ReactNode
  required?: boolean
  onChange: (f: File) => void
}) {
  const pickerId = useId()
  const [dragging, setDragging] = useState(false)
  const status = error ? "error" : file ? "done" : "empty"

  const tile = {
    empty: "bg-primary/10 text-primary",
    done: "bg-success text-success-foreground",
    error: "bg-destructive/10 text-destructive",
  }[status]
  const TileIcon = status === "done" ? Check : status === "error" ? AlertTriangle : FileUp

  return (
    <div role="group" aria-labelledby={`${id}-label`} className="flex flex-col gap-2">
      <FieldHead id={`${id}-label`} label={label} done={status === "done"} required={required} />
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          const f = e.dataTransfer.files[0]
          if (f) onChange(f)
        }}
        className={cn(
          "flex flex-col gap-4 rounded-xl border-2 p-4 transition-colors sm:flex-row sm:items-center md:p-5",
          status === "done"
            ? "border-success/40 bg-success/5"
            : status === "error"
              ? "border-dashed border-destructive/60 bg-destructive/5"
              : dragging
                ? "border-dashed border-primary bg-primary/5"
                : "border-dashed border-border bg-card",
        )}
      >
        <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-xl", tile)}>
          <TileIcon aria-hidden className="size-6" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1" aria-live="polite">
          <p className="truncate text-base font-semibold">{file ? file.name : dragging ? "여기에 놓으세요" : "아직 고른 파일이 없어요"}</p>
          {file ? <p className="text-sm text-muted-foreground tabular-nums">{formatSize(file.size)} · 등록할 때 올려요</p> : null}
        </div>
        <div className="flex shrink-0 gap-2 self-start sm:self-center">
          <label
            htmlFor={id}
            className={cn(
              "cursor-pointer rounded-lg px-4 py-2.5 text-[15px] font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2",
              file ? "border border-border bg-card hover:bg-muted" : "bg-primary text-primary-foreground hover:bg-primary/90",
            )}
          >
            {file ? "다른 파일로 바꾸기" : "파일 고르기"}
            <input
              id={id}
              type="file"
              accept={accept}
              className="sr-only"
              aria-labelledby={`${id}-label ${pickerId}`}
              aria-invalid={!!error}
              aria-describedby={error ? `${id}-error` : undefined}
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) onChange(f)
                e.target.value = ""
              }}
            />
            <span id={pickerId} className="sr-only">
              파일 고르기
            </span>
          </label>
        </div>
      </div>
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : hint ? <div className="text-sm leading-relaxed text-muted-foreground">{hint}</div> : null}
    </div>
  )
}

/** 모델 · 데이터셋 묶음 카드(머리: 아이콘 · 이름 · 필수 n/n). */
export function GroupCard({
  group,
  done,
  total,
  meta,
  children,
}: {
  group: Group
  done: number
  total: number
  meta?: React.ReactNode
  children: React.ReactNode
}) {
  const Icon = GROUP_ICON[group]
  const titleId = `register-${group}-card-title`
  return (
    <section aria-labelledby={titleId} className="flex flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-border">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 md:px-7">
        <div className="flex items-center gap-3">
          <span className={cn("flex size-10 items-center justify-center rounded-xl", GROUP_TILE[group])}>
            <Icon aria-hidden className="size-5" />
          </span>
          <div className="flex flex-col">
            <h3 id={titleId} className="text-xl font-bold tracking-tight">
              {GROUP_LABEL[group]} 정보
            </h3>
            <p className={cn("text-sm tabular-nums", done === total ? "font-semibold text-success" : "text-muted-foreground")}>
              {done === total ? "필수 칸을 모두 채웠어요" : `필수 ${done}/${total}개 완료`}
            </p>
          </div>
        </div>
        {meta}
      </header>
      <div className="grid gap-x-6 gap-y-6 px-5 py-6 md:grid-cols-2 md:px-7">{children}</div>
    </section>
  )
}
