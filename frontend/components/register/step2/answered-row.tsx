"use client"

// 답한 물음 한 줄: 물음 이름 · 답 · 「고치기」. 누르면 그 물음이 다시 열리고 뒤 물음은 접힌다(값은 지우지 않는다).
import { CheckCircle2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { BUTTON_TEXT } from "@/lib/register/question-text"
import type { QuestionId } from "@/lib/register/question-flow"

export function AnsweredRow({ id, name, answer, onEdit }: { id: QuestionId; name: string; answer: string; onEdit: () => void }) {
  return (
    <div data-testid={`answered-${id}`} className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-muted/30 px-4 py-2.5 text-sm">
      <CheckCircle2 className="size-4 shrink-0 text-chart-2" aria-hidden="true" />
      <span className="shrink-0 whitespace-nowrap text-muted-foreground">{name}</span>
      <span className="min-w-0 flex-1 truncate font-medium" title={answer}>{answer}</span>
      <Button variant="ghost" size="sm" onClick={onEdit} data-testid={`edit-${id}`}>
        {BUTTON_TEXT.edit}
      </Button>
    </div>
  )
}
