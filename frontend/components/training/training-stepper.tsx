"use client"

import { Check } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { TRAINING_STEP_NAMES } from "@/lib/training/korean-names"
import { cn } from "@/lib/utils"

export function TrainingStepper({
  currentStep,
  onStepClick,
  // 0128 고침: 아직 연결되지 않은 단계 번호. 건너뛰어 지나가도 ✓(끝남)을 찍지 않고 「연결 전」 으로 보인다. 안 넘기면 9월 그대로.
  pending = [],
}: {
  currentStep: number
  onStepClick: (step: number) => void
  pending?: readonly number[]
}) {
  return (
    <Card size="sm">
      <CardContent className="py-1">
        <ol className="flex items-center gap-1 overflow-x-auto">
          {TRAINING_STEP_NAMES.map((label, index) => {
            const stepNumber = index + 1
            const isPending = pending.includes(stepNumber)
            const isComplete = stepNumber < currentStep && !isPending
            const isCurrent = stepNumber === currentStep
            return (
              <li key={label} className="flex shrink-0 grow items-center gap-1 last:grow-0">
                <button
                  type="button"
                  onClick={() => onStepClick(stepNumber)}
                  className="flex shrink-0 items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-muted/60"
                  aria-current={isCurrent ? "step" : undefined}
                  title={isPending ? "학습 데이터 서비스 연결 전" : undefined}
                  data-pending={isPending ? "true" : undefined}
                >
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                      isComplete && "bg-primary text-primary-foreground",
                      isCurrent && "bg-primary text-primary-foreground",
                      !isComplete &&
                        !isCurrent &&
                        "border border-border bg-muted text-muted-foreground",
                    )}
                  >
                    {isComplete ? <Check className="size-3.5" /> : stepNumber}
                  </span>
                  <span
                    className={cn(
                      "whitespace-nowrap text-sm",
                      isCurrent
                        ? "font-medium text-foreground"
                        : isComplete
                          ? "text-foreground"
                          : "text-muted-foreground",
                    )}
                  >
                    {label}
                  </span>
                  {isPending && <span className="whitespace-nowrap text-xs text-muted-foreground">연결 전</span>}
                </button>
                {index < TRAINING_STEP_NAMES.length - 1 && (
                  // 선은 남는 자리만 채운다. 폭이 w-full 로 남으면 선이 다음 단계 글자를 가로질러 지운 글처럼 보인다
                  <Separator className="hidden min-w-0 flex-1 data-horizontal:w-auto lg:block" />
                )}
              </li>
            )
          })}
        </ol>
      </CardContent>
    </Card>
  )
}
