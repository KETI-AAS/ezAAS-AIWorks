"use client"

import { SUB_STEPS, type SubStep } from "@/lib/training/run-steps"
import { cn } from "@/lib/utils"

// 설정 차례 줄(누르면 그 차례로)과 지금 차례의 「왜」 한 줄.
export function RunSubSteps({ current, onPick }: { current: SubStep; onPick: (key: SubStep) => void }) {
  const why = SUB_STEPS.find((s) => s.key === current)?.why
  return (
    <div className="border-b border-border px-5 py-4">
      <ol className="flex flex-wrap gap-2" data-testid="train-sub-steps">
        {SUB_STEPS.map((s, i) => {
          const on = s.key === current
          return (
            <li key={s.key}>
              <button
                type="button"
                data-testid={`train-sub-${s.key}`}
                aria-current={on ? "step" : undefined}
                onClick={() => onPick(s.key)}
                className={cn(
                  "whitespace-nowrap rounded-full border px-3 py-1 text-xs transition-colors",
                  on ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border text-muted-foreground hover:bg-muted/40",
                )}
              >
                {i + 1}. {s.name}
              </button>
            </li>
          )
        })}
      </ol>
      <p className="mt-3 text-sm text-muted-foreground" data-testid="train-sub-why">
        {why}
      </p>
    </div>
  )
}
