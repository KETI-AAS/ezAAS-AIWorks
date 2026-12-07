"use client"

// 2 단계 몸통: 머리 · 위 띠 · 답한 물음 줄들 · 지금 열린 물음 하나. 값은 register-workflow 가 들고, 여기는 순서대로 그리기만 한다(카드 0224).
// 물음의 순서 · 이동 규칙은 lib/register/question-flow.ts 한 곳, 글은 lib/register/question-text.ts 한 곳.
import { Sparkles } from "lucide-react"

import { AnsweredRow } from "@/components/register/step2/answered-row"
import { QuestionBand } from "@/components/register/step2/question-band"
import type { QuestionNav } from "@/components/register/step2/question-shell"
import { AasQuestion, type AasSummary, type InferenceView } from "@/components/register/step2/questions-aas"
import { DatasetQuestion, type DatasetView } from "@/components/register/step2/questions-dataset"
import { ModelQuestion, type ModelView } from "@/components/register/step2/questions-model"
import {
  advance,
  answeredBefore,
  back,
  canNext,
  FIRST_QUESTION,
  isLast,
  PROBLEM_QUESTION,
  questionOf,
  reopen,
  skip,
  type QuestionId,
  type Ready,
} from "@/lib/register/question-flow"
import { answerLine, BUTTON_TEXT, QUESTION_NAME, STEP2_HEAD, type AnswerValues } from "@/lib/register/question-text"

export type Step2BodyProps = {
  current: QuestionId
  setCurrent: (id: QuestionId) => void
  ready: Ready
  answers: AnswerValues
  aas: AasSummary
  inference: InferenceView
  model: ModelView
  dataset: DatasetView
  /** 첫 물음의 「이전」: 1 단계로. */
  onLeaveFirst: () => void
  /** 끝 물음의 「입력 내용 검토」: 3 단계로. */
  onReview: () => void
  /** 모든 물음이 채워졌나(검토로 갈 수 있나). */
  reviewReady: boolean
  /** 선택 물음을 넘길 때 그 값을 비운다. */
  onSkipped: (id: QuestionId) => void
}

type Shown = Exclude<QuestionId, "D3">

export function Step2Body(p: Step2BodyProps) {
  const { current } = p
  const go = (id: QuestionId) => {
    p.setCurrent(id)
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" })
  }
  const last = isLast(current)
  const nav: QuestionNav = {
    onPrev: () => (current === FIRST_QUESTION ? p.onLeaveFirst() : go(back(current))),
    onNext: () => (last ? p.onReview() : go(advance(current, p.ready))),
    nextDisabled: last ? !p.ready[current] || !p.reviewReady : !canNext(current, p.ready),
    nextLabel: current === "A1" ? BUTTON_TEXT.confirmAas : last ? BUTTON_TEXT.review : undefined,
    onSkip: questionOf(current).optional
      ? () => {
          p.onSkipped(current)
          go(skip(current))
        }
      : undefined,
  }
  const group = questionOf(current).group
  // 「문제 종류로 돌아가기」 는 모델 묶음의 알림에서 AAS 묶음의 문제 종류 물음을 연다.
  const model: ModelView = { ...p.model, onBackToProblem: () => go(reopen(PROBLEM_QUESTION)) }

  return (
    <div className="flex flex-col gap-6" data-testid="step2-body">
      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Sparkles className="size-5" />
        </span>
        <div className="flex flex-col">
          <h2 className="text-lg font-semibold">{STEP2_HEAD.title}</h2>
          <p className="text-sm text-muted-foreground">{STEP2_HEAD.help}</p>
        </div>
      </div>

      <QuestionBand current={current} onOpen={go} />

      <div className="flex flex-col gap-2">
        {answeredBefore(current).map((id) => (
          <AnsweredRow key={id} id={id} name={QUESTION_NAME[id as Shown]} answer={answerLine(id, p.answers)} onEdit={() => go(reopen(id))} />
        ))}
      </div>

      {group === "aas" && <AasQuestion id={current as "A1" | "A2" | "A3" | "A4"} aas={p.aas} inference={p.inference} nav={nav} />}
      {group === "model" && <ModelQuestion id={current as "M1" | "M2" | "M3" | "M4"} model={model} nav={nav} />}
      {group === "dataset" && <DatasetQuestion id={current as "D1" | "D2" | "D4"} dataset={p.dataset} nav={nav} />}
    </div>
  )
}
