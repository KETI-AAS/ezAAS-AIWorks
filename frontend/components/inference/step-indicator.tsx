import { Check } from "lucide-react"

import { cn } from "@/lib/utils"

const STEPS = ["입력값 작성", "추론 실행", "결과 확인"] as const

// 걸음 표시(v1 그대로). 지금 걸음은 채운 동그라미, 지난 걸음은 확인 표시.
export function StepIndicator({ currentStep }: { currentStep: number }) {
  return (
    <ol className="grid grid-cols-3 items-center gap-2 sm:gap-4" data-testid="step-indicator" data-step={currentStep}>
      {STEPS.map((label, index) => {
        const stepNumber = index + 1
        const isComplete = stepNumber < currentStep
        const isCurrent = stepNumber === currentStep
        const state = isCurrent ? "current" : isComplete ? "done" : "todo"
        return (
          <li key={label} className="relative flex min-w-0 items-center" data-state={state}>
            <div className="relative z-10 flex min-w-0 items-center gap-2 bg-background pr-2 sm:gap-2.5 sm:pr-4">
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold transition-colors",
                  isCurrent && "border-primary bg-primary text-primary-foreground",
                  isComplete && "border-primary/20 bg-primary/10 text-primary",
                  !isComplete && !isCurrent && "border-border bg-muted/60 text-muted-foreground",
                )}
              >
                {isComplete ? <Check className="size-3.5" /> : stepNumber}
              </span>
              <span
                className={cn(
                  "truncate text-xs sm:text-sm",
                  isCurrent ? "font-semibold text-foreground" : isComplete ? "font-medium text-foreground/80" : "font-medium text-muted-foreground",
                )}
              >
                {label}
              </span>
            </div>
            {index < STEPS.length - 1 && <span className="absolute left-6 right-0 top-1/2 h-px -translate-y-1/2 bg-border" />}
          </li>
        )
      })}
    </ol>
  )
}
