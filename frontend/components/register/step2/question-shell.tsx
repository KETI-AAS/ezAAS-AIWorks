"use client"

// 한 물음의 틀: 제목 · 「계약서에서의 뜻」 한 줄 · 칸 · 이전 / 다음(· 넘기기) 단추. 이전은 왼쪽 · 다음은 오른쪽(옛 단추 자리 그대로).
import { ArrowLeft, ArrowRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import { BUTTON_TEXT, QUESTION_TEXT } from "@/lib/register/question-text"
import type { QuestionId } from "@/lib/register/question-flow"

/** 물음 아래 단추가 하는 일. 물음마다 같은 꼴로 넘긴다. */
export type QuestionNav = {
  onPrev: () => void
  onNext: () => void
  nextDisabled: boolean
  /** 기본은 「다음」. 첫 물음은 「이 AAS 로 등록합니다」, 끝 물음은 「입력 내용 검토」. */
  nextLabel?: string
  /** 있으면 「넘기기」 단추가 보인다(선택 물음만). */
  onSkip?: () => void
}

export function QuestionShell({ id, nav, children }: { id: Exclude<QuestionId, "D3">; nav: QuestionNav; children: React.ReactNode }) {
  const text = QUESTION_TEXT[id]
  return (
    <section data-testid="step2-question" data-question={id} className="flex flex-col gap-6 rounded-2xl border border-primary/25 bg-card p-5 shadow-sm ring-1 ring-primary/5 md:p-6">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold" data-testid="step2-question-title">{text.title}</h3>
        <p className="text-sm text-muted-foreground text-pretty" data-testid="step2-question-help">{text.help}</p>
      </div>
      <div className="flex flex-col gap-5">{children}</div>
      <div className="flex items-center justify-between gap-2 border-t border-border pt-5">
        <Button variant="outline" onClick={nav.onPrev} data-testid="step2-prev">
          <ArrowLeft data-icon="inline-start" />
          {BUTTON_TEXT.prev}
        </Button>
        <div className="flex items-center gap-2">
          {nav.onSkip && (
            <Button variant="ghost" onClick={nav.onSkip} data-testid="step2-skip">
              {BUTTON_TEXT.skip}
            </Button>
          )}
          <Button onClick={nav.onNext} disabled={nav.nextDisabled} data-testid="step2-next">
            {nav.nextLabel ?? BUTTON_TEXT.next}
            <ArrowRight data-icon="inline-end" />
          </Button>
        </div>
      </div>
    </section>
  )
}
