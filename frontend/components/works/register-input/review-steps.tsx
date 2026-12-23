"use client"

import { AlertTriangle, Check, Info, Loader2, Minus, X } from "lucide-react"

import { cn } from "@/lib/utils"
import type { ReviewStep, StepState } from "@/lib/register/model-review"

const MARK: Record<StepState, { icon: typeof Check; tile: string; word: string }> = {
  wait: { icon: Minus, tile: "bg-muted text-muted-foreground", word: "대기" },
  run: { icon: Loader2, tile: "bg-primary/10 text-primary", word: "진행 중" },
  ok: { icon: Check, tile: "bg-success text-success-foreground", word: "완료" },
  info: { icon: Info, tile: "bg-primary/10 text-primary", word: "참고" },
  warn: { icon: AlertTriangle, tile: "bg-warning/20 text-warning-foreground", word: "확인 필요" },
  fail: { icon: X, tile: "bg-destructive text-destructive-foreground", word: "실패" },
  skip: { icon: Minus, tile: "bg-muted text-muted-foreground", word: "건너뜀" },
}

/** 「검수 중」 단계 목록. 각 줄은 실제로 한 읽기의 결과다(lib/register/model-review). */
export function ReviewSteps({ steps, reading }: { steps: ReviewStep[]; reading: boolean }) {
  return (
    <div data-review-steps className="flex flex-col gap-2">
      <h4 className="text-[15px] font-semibold">{reading ? "검수 중" : "검수 결과"}</h4>
      <ol aria-label="검수 단계" className="flex flex-col gap-1.5">
        {steps.map((step) => {
          const { icon: Icon, tile, word } = MARK[step.state]
          return (
            <li key={step.key} data-step={step.key} data-step-state={step.state} className="flex items-center gap-2.5 text-sm">
              <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full", tile)}>
                <Icon aria-hidden className={cn("size-3", step.state === "run" && "animate-spin")} />
              </span>
              <span className={cn("font-medium", (step.state === "wait" || step.state === "skip") && "text-muted-foreground")}>
                {step.label}
                <span className="sr-only"> ({word})</span>
              </span>
              {step.note ? <span className={cn("min-w-0 truncate", step.state === "fail" ? "text-destructive" : "text-muted-foreground")}>{step.note}</span> : null}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
