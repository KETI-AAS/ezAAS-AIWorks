"use client"

import { AlertTriangle, Check } from "lucide-react"

import { cn } from "@/lib/utils"
import type { GuideLine, SectionKey } from "@/lib/register/step-sections"

type Props = {
  scope: number
  sectionKey: SectionKey
  index: number
  title: string
  done: boolean
  open: boolean
  /** 접혔을 때 보이는 한 줄 */
  summary: string
  /** 머리 아래 세 줄: 이 단계에서 올리는 것 · 올리면 무엇이 되나 · 다음 단계 */
  guide?: readonly GuideLine[]
  /** 이 단계 칸에 오류가 있으면 그 까닭 — 완료 대신 「문제 있음」, 「다음」 은 막힌다 */
  problem?: string | null
  /** 막지는 않지만 놓치면 안 될 것(예: 파이썬이 아닌 AAS — 등록은 되고 추론만 안 된다). 「확인할 것」 표와 접힌 줄에 보이고 「다음」 은 막지 않는다 */
  warning?: string | null
  onOpen: () => void
  /** 없으면(맨 끝 단계) 「다음」 단추를 두지 않는다 — 그 단계는 자기 끝 단추가 있다 */
  onNext?: () => void
  children: React.ReactNode
}

export const stepDomId = (scope: number, key: SectionKey) => `register-${scope}-step-${key}`

/**
 * 세로 단계 하나. 닫혀도 안의 칸은 지우지 않고 숨기기만 한다(입력한 값 · 읽은 결과가 남는다).
 * `section` 이 아니라 `div` 인 것은 맨 끝 공개 범위 칸이 마지막 section 뒤에 오는 기존 짜임을 지키려는 것이다.
 */
export function StepSection({ scope, sectionKey, index, title, done, open, summary, guide, problem, warning, onOpen, onNext, children }: Props) {
  const caution = !problem && warning ? warning : null
  const domId = stepDomId(scope, sectionKey)
  const titleId = `${domId}-title`
  const bodyId = `${domId}-body`
  return (
    <div id={domId} role="group" aria-labelledby={titleId} data-step-section={sectionKey} data-step-open={open} data-step-done={done} data-step-problem={problem ? "true" : undefined} data-step-warning={caution ? "true" : undefined} className={cn("scroll-mt-24 flex flex-col overflow-hidden rounded-2xl bg-card ring-1", problem ? "ring-destructive/70" : caution ? "ring-warning/70" : open ? "ring-primary/60" : "ring-border")}>
      <div className="flex flex-wrap items-center gap-3 px-5 py-4 md:px-7">
        <span aria-hidden className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold", problem ? "bg-destructive text-destructive-foreground" : done ? "bg-success text-success-foreground" : "bg-primary text-primary-foreground")}>
          {problem ? "!" : done ? <Check className="size-4" /> : index + 1}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 id={titleId} className="text-lg font-bold tracking-tight">
            {title}
          </h3>
          {open ? null : (
            <p data-step-summary className={cn("truncate text-sm", problem ? "font-medium text-destructive" : caution ? "font-medium text-foreground" : "text-muted-foreground")}>
              {problem ?? caution ?? summary}
            </p>
          )}
        </div>
        {caution ? (
          <span data-step-caution className="inline-flex shrink-0 items-center gap-1 rounded-full border border-warning/60 bg-warning/10 px-2.5 py-1 text-[13px] font-semibold text-foreground">
            <AlertTriangle aria-hidden className="size-3.5" /> 확인할 것
          </span>
        ) : null}
        {problem ? (
          <span data-step-badge className="inline-flex shrink-0 items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-1 text-[13px] font-semibold text-destructive">✕ 문제 있음</span>
        ) : done ? (
          <span data-step-badge className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success/10 px-2.5 py-1 text-[13px] font-semibold text-success">✓ 완료</span>
        ) : (
          <span data-step-badge className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-[13px] font-medium text-muted-foreground">필수</span>
        )}
        {open ? null : (
          <button type="button" onClick={onOpen} aria-expanded={false} aria-controls={bodyId} className="shrink-0 rounded-lg border border-border bg-card px-3.5 py-1.5 text-sm font-semibold hover:bg-muted">
            수정<span className="sr-only"> — {title}</span>
          </button>
        )}
      </div>
      <div id={bodyId} hidden={!open}>
        <div className="flex flex-col gap-8 border-t border-border px-5 py-6 md:px-7">
          {guide ? (
            <dl data-step-guide className="-mb-3 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5 rounded-lg bg-muted/40 px-3.5 py-2.5 text-sm leading-relaxed">
              {guide.map(([label, text]) => (
                <div key={label} className="contents">
                  <dt className="font-semibold text-foreground">{label}</dt>
                  <dd className="text-muted-foreground">{text}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {children}
          {onNext ? (
            <div className="flex flex-wrap items-center justify-end gap-3">
              {problem ? (
                <p data-step-blocked role="alert" className="flex items-center gap-1.5 text-sm font-medium text-destructive">
                  <AlertTriangle aria-hidden className="size-4 shrink-0" />
                  위 문제를 고쳐야 다음으로 갈 수 있어요
                </p>
              ) : null}
              <button type="button" data-step-next onClick={onNext} disabled={!!problem} className="h-11 rounded-lg bg-primary px-6 text-[15px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50">
                다음
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
