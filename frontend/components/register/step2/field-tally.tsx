"use client"

// 2 단계 위 띠 아래 접힘 줄(카드 0250): 칸 단위로 찬 것 · 남은 것. 접으면 한 줄(필수 칸 n 개 중 m 개), 펴면 묶음마다 칸 이름 · 상태.
// 어느 칸을 세나 · 칸 상태는 lib/register/step2-fields.ts(countedFields · fieldStatesOf), 글은 question-text.ts(FIELD_LABEL · TALLY_TEXT).
import { Check, Circle, Minus } from "lucide-react"

import { GROUPS, questionOf } from "@/lib/register/question-flow"
import { GROUP_LABEL, tallyLabel, TALLY_TEXT } from "@/lib/register/question-text"
import type { FieldDef, FieldState } from "@/lib/register/step2-fields"
import { cn } from "@/lib/utils"

export type FieldTallyRow = { field: FieldDef; state: FieldState }

const WORD: Record<FieldState, string> = { filled: TALLY_TEXT.filled, missing: TALLY_TEXT.missing, skipped: TALLY_TEXT.skippedWord }

export function FieldTally({ rows, packaged }: { rows: readonly FieldTallyRow[]; packaged: boolean }) {
  const filled = rows.filter((r) => r.state === "filled").length
  const missing = rows.filter((r) => r.state === "missing").length
  const skipped = rows.filter((r) => r.state === "skipped").length
  const total = filled + missing
  return (
    <details data-testid="field-tally" data-filled={filled} data-missing={missing} data-skipped={skipped} className="group rounded-xl border border-border bg-card px-3 py-2 text-sm">
      <summary className="cursor-pointer list-inside select-none">
        <span className="font-medium" data-testid="field-tally-head">{TALLY_TEXT.head(filled, total)}</span>
        <span className={cn("ml-2", missing > 0 ? "text-foreground" : "text-muted-foreground")}>· {TALLY_TEXT.left(missing)}</span>
        {skipped > 0 && <span className="ml-2 text-muted-foreground">· {TALLY_TEXT.skipped(skipped)}</span>}
      </summary>
      <p className="mt-2 text-xs text-muted-foreground">{TALLY_TEXT.help}</p>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {GROUPS.map((g) => {
          const mine = rows.filter((r) => questionOf(r.field.question).group === g)
          if (mine.length === 0) return null
          return (
            <div key={g} className="flex min-w-0 flex-col gap-1">
              <span className="text-xs font-medium text-muted-foreground">{GROUP_LABEL[g]}</span>
              <ul className="flex flex-col gap-0.5">
                {mine.map((r) => (
                  <li key={r.field.id} data-testid={`tally-${r.field.id}`} data-state={r.state} className="flex min-w-0 items-center gap-2">
                    {r.state === "filled" ? (
                      <Check className="size-3.5 shrink-0 text-chart-2" aria-hidden="true" />
                    ) : r.state === "missing" ? (
                      <Circle className="size-3.5 shrink-0 text-foreground" aria-hidden="true" />
                    ) : (
                      <Minus className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    )}
                    <span className="min-w-0 truncate">{tallyLabel(r.field.id, packaged)}</span>
                    <span className={cn("ml-auto shrink-0 text-xs", r.state === "missing" ? "font-medium text-foreground" : "text-muted-foreground")}>{WORD[r.state]}</span>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
    </details>
  )
}
