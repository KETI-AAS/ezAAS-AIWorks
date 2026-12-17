"use client"

import { Check, type LucideIcon } from "lucide-react"

import { DisabledReason } from "@/components/disabled-reason"
import { cn } from "@/lib/utils"

/** todo: 아직 · current: 지금 · done: 끝남 · pending: 아직 연결 전(지나가도 끝남으로 찍지 않는다) */
export type StepState = "todo" | "current" | "done" | "pending"

export type StepItem = {
  label: string
  state: StepState
  icon?: LucideIcon
  disabled?: boolean
  disabledReason?: string
}

/**
 * 모든 단계 진행 화면(등록 · 학습)이 같이 쓰는 단계 줄.
 * 지금 단계는 파랑 바탕 + 테두리 고리, 끝난 단계는 초록 체크, 아직인 단계는 회색 번호로 구별한다.
 */
export function Stepper({
  steps,
  onStepClick,
  ariaLabel,
  className,
  variant = "default",
}: {
  steps: StepItem[]
  onStepClick?: (step: number) => void
  ariaLabel: string
  className?: string
  variant?: "default" | "pills"
}) {
  return (
    <ol aria-label={ariaLabel} className={cn("flex w-full items-center overflow-x-auto", className)}>
      {steps.map((s, i) => {
        const n = i + 1
        const Icon = s.icon
        const last = i === steps.length - 1
        const button = (
          <button
            type="button"
            onClick={() => onStepClick?.(n)}
            disabled={s.disabled}
            aria-current={s.state === "current" ? "step" : undefined}
            data-state={s.state}
            className={cn(
              "flex shrink-0 items-center text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60",
              variant === "pills"
                ? cn("gap-2 rounded-full px-4 py-2 text-sm font-semibold", s.state === "current" ? "bg-primary text-primary-foreground" : s.state === "done" ? "bg-success/10 text-success" : "bg-muted text-muted-foreground")
                : "gap-2.5 rounded-lg px-1.5 py-1 hover:bg-muted/60 disabled:hover:bg-transparent",
            )}
          >
            {variant === "pills" ? (
              <>
                <span aria-hidden>{s.state === "done" ? <Check className="size-4" /> : `${n}.`}</span>
                <span className="whitespace-nowrap">{s.label}</span>
              </>
            ) : <>
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold transition-colors",
                s.state === "current" && "bg-primary text-primary-foreground ring-4 ring-primary/15",
                s.state === "done" && "bg-success text-success-foreground",
                (s.state === "todo" || s.state === "pending") && "border border-border bg-card text-muted-foreground",
              )}
            >
              {s.state === "done" ? <Check className="size-4 stroke-[2.6]" aria-hidden /> : Icon ? <Icon className="size-4" aria-hidden /> : n}
            </span>
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="text-[11px] text-muted-foreground">
                {n}단계{s.state === "pending" ? " · 연결 전" : ""}
              </span>
              <span
                className={cn(
                  "whitespace-nowrap text-sm",
                  s.state === "current" ? "font-semibold text-foreground" : s.state === "done" ? "font-medium text-foreground" : "text-muted-foreground",
                )}
              >
                {s.label}
              </span>
            </span>
            </>}
          </button>
        )
        return (
          <li key={s.label} className={cn("flex min-w-max items-center", !last && "flex-1")}>
            <DisabledReason reason={s.disabled ? s.disabledReason : null}>{button}</DisabledReason>
            {!last && (
              <span
                aria-hidden
                className={cn("mx-3 hidden h-0.5 min-w-4 flex-1 rounded-full lg:block", s.state === "done" ? "bg-success/50" : "bg-border")}
              />
            )}
          </li>
        )
      })}
    </ol>
  )
}
