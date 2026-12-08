"use client"

import { Check } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"

export const TRAINING_STEPS = [
  "AI Model 선택",
  "데이터 업로드",
  "Semantic Mapping",
  "데이터 검증",
  "자동 전처리",
  "AI Training",
  "결과 확인",
] as const

export function TrainingStepper({
  currentStep,
  onStepClick,
  // 아직 연결되지 않은 단계 번호. 지나가도 ✓(끝남)를 찍지 않고 「연결 전」으로 보인다. 안 넘기면 그대로.
  pending = [],
}: {
  currentStep: number
  onStepClick: (step: number) => void
  pending?: readonly number[]
}) {
  return (
    <Card size="sm">
      <CardContent className="py-1">
        <ol className="flex w-full items-center overflow-x-auto">
          {TRAINING_STEPS.map((label, index) => {
            const stepNumber = index + 1
            const isPending = pending.includes(stepNumber)
            const isComplete = stepNumber < currentStep && !isPending
            const isCurrent = stepNumber === currentStep

            return (
              <li
                key={label}
                className={cn(
                  "flex min-w-max items-center",
                  index < TRAINING_STEPS.length - 1 && "flex-1",
                )}
              >
                <button
                  type="button"
                  onClick={() => onStepClick(stepNumber)}
                  className="flex shrink-0 items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-muted/60"
                  aria-current={isCurrent ? "step" : undefined}
                  title={isPending ? "연결 전" : undefined}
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

                {index < TRAINING_STEPS.length - 1 && (
                  <Separator className="mx-3 hidden min-w-4 flex-1 lg:block" />
                )}
              </li>
            )
          })}
        </ol>
      </CardContent>
    </Card>
  )
}