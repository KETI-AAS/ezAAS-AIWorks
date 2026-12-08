"use client"

// 2 단계 위 띠: 묶음 셋(AAS · 모델 · 데이터셋)의 끝남 · 지금(몇 번째 물음) · 아직. 필수 칸 수는 세지 않는다(0214).
// 끝낸 묶음 이름을 누르면 그 묶음의 첫 물음으로 간다.
import { ArrowRight, Check } from "lucide-react"
import { Fragment } from "react"

import { bandOf, firstOf, type GroupId, type Question, type QuestionId } from "@/lib/register/question-flow"
import { bandText } from "@/lib/register/question-text"
import { cn } from "@/lib/utils"

export function QuestionBand({ current, list, onOpen }: { current: QuestionId; list: readonly Question[]; onOpen: (id: QuestionId) => void }) {
  const band = bandOf(current, list)
  return (
    <ol data-testid="step2-band" className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/20 px-3 py-2 text-sm">
      {band.map((b, i) => {
        const group: GroupId = b.group
        const label = bandText(b)
        const cls = cn(
          "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium whitespace-nowrap",
          b.state === "current" && "border-primary bg-primary/10 text-primary",
          b.state === "done" && "border-chart-2/50 bg-chart-2/10 text-chart-2",
          b.state === "later" && "border-border bg-card text-muted-foreground",
        )
        return (
          <Fragment key={group}>
            {i > 0 && <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" />}
            <li>
              {b.state === "done" ? (
                <button type="button" data-testid={`band-${group}`} data-state={b.state} className={cls} onClick={() => onOpen(firstOf(group))}>
                  <Check className="size-3.5" aria-hidden="true" />
                  {label}
                </button>
              ) : (
                <span data-testid={`band-${group}`} data-state={b.state} aria-current={b.state === "current" ? "step" : undefined} className={cls}>
                  {label}
                </span>
              )}
            </li>
          </Fragment>
        )
      })}
    </ol>
  )
}
