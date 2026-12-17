"use client"

import { cn } from "@/lib/utils"

const TRAINING_STAGES = [
  { label: "모델 선택", first: 1, last: 1 },
  { label: "데이터 업로드", first: 2, last: 2 },
  { label: "자동 전처리", first: 3, last: 5 },
  { label: "추가 학습", first: 6, last: 6 },
  { label: "학습 결과", first: 7, last: 7 },
] as const

const PREPARATION_STEPS = ["열 맞추기", "데이터 검증", "자동 전처리"] as const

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
    <div className="rounded-2xl border border-border bg-card p-5">
    <ol aria-label="학습 단계" className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-5">
      {TRAINING_STAGES.map(({ label, first, last }, i) => {
        const current = currentStep >= first && currentStep <= last
        const done = currentStep > last && !pending.some((step) => step >= first && step <= last)
        return (
          <li key={label}>
            <button
              type="button"
              onClick={() => onStepClick(current ? currentStep : first)}
              aria-current={current ? "step" : undefined}
              className={cn(
                "flex w-full flex-col items-start gap-1 border-t-4 pt-3 text-left",
                current ? "border-primary text-primary" : done ? "border-success" : "border-border text-muted-foreground",
              )}
            >
              <span className="text-xs tabular-nums">STEP {i + 1}</span>
              <span className="text-[15px] font-semibold">{label}</span>
            </button>
          </li>
        )
      })}
    </ol>
    {currentStep >= 3 && currentStep <= 5 && (
      <ol aria-label="자동 전처리 세부 단계" className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
        {PREPARATION_STEPS.map((label, i) => (
          <li key={label}>
            <button
              type="button"
              onClick={() => onStepClick(i + 3)}
              aria-current={currentStep === i + 3 ? "step" : undefined}
              className={cn(
                "rounded-full px-3 py-1.5 text-sm",
                currentStep === i + 3 ? "bg-primary/10 font-semibold text-primary" : "bg-muted text-muted-foreground",
              )}
            >
              {label}
            </button>
          </li>
        ))}
      </ol>
    )}
    </div>
  )
}
