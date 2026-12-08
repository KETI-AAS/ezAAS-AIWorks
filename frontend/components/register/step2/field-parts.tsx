"use client"

// 등록 2 단계 물음들이 같이 쓰는 칸 부품(칸 틀 · 칸 아래 한 줄 · 키워드 · 점선 파일 상자 · 잠긴 값). register-workflow 에 있던 것을 그대로 옮겼다(카드 0224).
import { CircleAlert, CircleCheck, Clock, Lock, Tag, UploadCloud, X } from "lucide-react"
import { useRef, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { formatBytes } from "@/lib/inference/checks"
import { FILL_WORDS } from "@/lib/register/question-text"
import { cn } from "@/lib/utils"

/** 칸 곁 한 줄: 저장 상한. 넘으면 지금 값이 왜 안 되는지(이때 다음 단계 단추가 막힌다). */
export function FieldRule({ gap, rule }: { gap: string | null; rule: string }) {
  return <p className={cn("text-xs", gap ? "text-destructive" : "text-muted-foreground")} role={gap ? "alert" : undefined}>{gap ?? rule}</p>
}

/** 값이 어디서 왔는지 · 못 뽑았으면 무엇을 해야 하는지 — 칸 아래 한 줄. 2 단계의 모든 칸이 이 부품으로 그린다(0231). */
export function SourceLine({ text, testId }: { text: string | null | undefined; testId?: string }) {
  if (!text) return null
  return (
    <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]" data-testid={testId}>
      {text}
    </p>
  )
}

/** 칸 이름 오른쪽의 「제대로 들어갔다」 표시(카드 0253). 색만으로 말하지 않게 아이콘 + 글. */
export function OkMark({ word }: { word: string }) {
  return (
    <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs font-medium text-success" data-testid="field-ok">
      <CircleCheck className="size-3.5" aria-hidden="true" />
      {word}
    </span>
  )
}

export function Field({
  label,
  children,
  className,
  source,
  required,
  mark,
}: {
  /** 칸이 통과했을 때의 낱말(없으면 표시도 없다) */
  mark?: string | null
  label: string
  children: React.ReactNode
  className?: string
  /** 값이 온 곳(lib/register/field-names 의 SOURCE_WORDS) */
  source?: string
  required?: boolean
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-center gap-2">
        <label className="text-sm font-semibold text-foreground">
          {label}
          {required && <span className="ml-1 text-destructive" aria-hidden="true">*</span>}
        </label>
        {mark && <OkMark word={mark} />}
      </div>
      {children}
      <SourceLine text={source} />
    </div>
  )
}

export function KeywordField({
  fieldId,
  value,
  suggestions,
  onChange,
  onRegister,
}: {
  fieldId?: string // 시험이 칸을 짚는 표시
  value: string
  suggestions: string[]
  onChange: (value: string) => void
  onRegister: (keyword: string) => void
}) {
  const [draft, setDraft] = useState("")
  const [open, setOpen] = useState(false)
  const keywords = value.split(",").map((keyword) => keyword.trim()).filter(Boolean)
  const available = suggestions.filter((keyword) => !keywords.includes(keyword))

  function addKeyword(rawKeyword: string) {
    const keyword = rawKeyword.trim().replace(/^#/, "")
    if (!keyword) return
    if (!keywords.includes(keyword)) onChange([...keywords, keyword].join(", "))
    onRegister(keyword)
    setDraft("")
  }

  function removeKeyword(keyword: string) {
    onChange(keywords.filter((item) => item !== keyword).join(", "))
  }

  return (
    <div className="relative">
      <div className="flex min-h-11 flex-wrap items-center gap-2 rounded-lg border border-input bg-background px-3 py-2 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
        {keywords.map((keyword) => (
          <Badge key={keyword} variant="secondary" className="gap-1.5 rounded-full px-2.5 py-1 text-sm font-medium">
            <Tag className="size-3.5" />
            {keyword}
            <button type="button" aria-label={`${keyword} 키워드 삭제`} onClick={() => removeKeyword(keyword)}>
              <X className="size-3.5 text-muted-foreground" />
            </button>
          </Badge>
        ))}
        <input
          data-reg-field={fieldId}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (["Enter", ",", " "].includes(event.key)) {
              event.preventDefault()
              addKeyword(draft)
            } else if (event.key === "Backspace" && !draft && keywords.length > 0) {
              removeKeyword(keywords[keywords.length - 1])
            }
          }}
          placeholder={keywords.length > 0 ? "키워드 추가" : "단어를 입력하거나 기존 키워드를 선택해 주세요"}
          className="h-7 min-w-48 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          aria-label="키워드 추가"
        />
      </div>
      {open && available.length > 0 && (
        <div className="mt-1.5 flex w-full flex-wrap gap-2 rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-md">
          <p className="w-full text-xs font-medium text-muted-foreground">기존에 등록된 키워드</p>
          {available.map((keyword) => (
            <button
              key={keyword}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => addKeyword(keyword)}
              className="rounded-full bg-muted px-2.5 py-1 text-xs transition-colors hover:bg-primary/10 hover:text-primary"
            >
              #{keyword}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// 9월 판 파일 고르기 칸(점선 상자 · 「찾아보기」). 끌어 놓기 · 보내는 동안 막힘은 그대로 두고, 「제거」 는 파일을 고른 뒤에만 보인다.
// 칸 규칙을 어긴 파일은 상자 바로 아래 한 줄로 까닭을 말한다(파일을 막지는 않는다 — 막는 것은 3 단계의 문 판정).
export function AssetFileField({
  testId,
  fieldKey,
  accept,
  file,
  onChange,
  problem,
  disabled = false,
  checking = false,
  contentChecked = true,
}: {
  checking?: boolean // 파일을 읽는 중 — 점검이 끝나기 전에는 「확인됨」 이라 하지 않는다
  contentChecked?: boolean // false 면 고른 것만 말한다(내용을 점검하지 않는 칸)
  testId: string
  fieldKey?: string // 시험이 칸을 짚는 표시(고르기 단추에 붙는다)
  accept: string
  file: File | null
  onChange: (file: File | null) => void
  problem: string | null // fileProblem 의 결과
  disabled?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const message = file && !disabled ? problem : null
  // 보이는 상태: 빔 · 오류 · 읽는 중 · 통과. data-status 는 앞의 셋(empty · error · picked) 그대로다.
  const look = !file ? "empty" : problem ? "error" : checking ? "checking" : "ok"
  const Icon = { empty: UploadCloud, error: CircleAlert, checking: Clock, ok: CircleCheck }[look]
  const word = look === "error" ? FILL_WORDS.error : look === "checking" ? FILL_WORDS.checking : contentChecked ? FILL_WORDS.checked : FILL_WORDS.picked

  return (
    <>
    <div
      data-testid={testId}
      data-status={!file ? "empty" : message ? "error" : "picked"}
      onDragOver={(event) => {
        if (disabled) return
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        if (disabled) return
        event.preventDefault()
        setDragging(false)
        onChange(event.dataTransfer.files[0] ?? null)
      }}
      className={cn(
        "flex min-h-12 w-full items-center rounded-xl border-2 transition-colors duration-150",
        look === "empty" && "border-dashed border-border hover:border-primary/50 hover:bg-primary/5",
        look === "checking" && "border-dashed border-border bg-muted/40",
        look === "ok" && "border-solid border-success/60 bg-success/10",
        look === "error" && "border-solid border-destructive/60 bg-destructive/10",
        dragging && "border-primary/50 bg-primary/5",
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        disabled={disabled}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => onChange(event.target.files?.[0] ?? null)}
      />
      <button
        type="button"
        data-reg-field={fieldKey}
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 self-stretch rounded-xl px-4 text-left"
      >
        <Icon
          aria-hidden="true"
          className={cn("size-5 shrink-0", { empty: "text-primary", checking: "text-muted-foreground", ok: "text-success", error: "text-destructive" }[look])}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{file?.name || "파일을 선택해 주세요"}</span>
          {file && (
            <span className="block text-xs text-muted-foreground" data-testid={`${testId}-state`}>
              {formatBytes(file.size)} · <span className={cn("font-medium", look === "ok" && "text-success", look === "error" && "text-destructive")}>{word}</span>
            </span>
          )}
        </span>
        <span className="shrink-0 text-sm text-muted-foreground">찾아보기</span>
      </button>
      {file && !disabled && (
        <button
          type="button"
          onClick={() => {
            if (inputRef.current) inputRef.current.value = "" // 같은 파일을 다시 골라도 바뀜이 잡히게
            onChange(null)
          }}
          className="mr-2 shrink-0 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          제거
        </button>
      )}
    </div>
    {message && (
      <p className="text-xs text-destructive" role="alert" data-testid={`${testId}-message`}>
        {message}
      </p>
    )}
    </>
  )
}

/** Read-only display for values extracted from the AAS template. */
export function LockedBox({ value }: { value: string }) {
  return (
    <div
      className="flex min-h-10 min-w-0 items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground"
      title={value || undefined}
    >
      <Lock className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{value || "—"}</span>
    </div>
  )
}
