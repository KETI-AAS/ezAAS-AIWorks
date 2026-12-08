"use client"

// 2 단계 몸통: 머리 · 위 띠 · 칸 단위 접힘 줄(0250) · 답한 물음 줄들 · 지금 열린 물음 하나. 값은 register-workflow 가 들고, 여기는 순서대로 그리기만 한다(카드 0224).
// 물음의 순서 · 이동 규칙은 lib/register/question-flow.ts 한 곳, 물음 안의 칸은 lib/register/step2-fields.ts 한 곳, 글은 lib/register/question-text.ts 한 곳.
import { Sparkles } from "lucide-react"

import { AnsweredRow } from "@/components/register/step2/answered-row"
import { FieldTally, type FieldTallyRow } from "@/components/register/step2/field-tally"
import { QuestionBand } from "@/components/register/step2/question-band"
import type { QuestionNav } from "@/components/register/step2/question-shell"
import type { AasSummary, InferenceView } from "@/components/register/step2/custom-aas"
import type { DatasetView } from "@/components/register/step2/custom-dataset"
import type { ModelView } from "@/components/register/step2/custom-model"
import { QuestionFields } from "@/components/register/step2/question-fields"
import {
  activeFor,
  advance,
  answeredBefore,
  back,
  canNext,
  FIRST_QUESTION,
  isLast,
  questionOf,
  reopen,
  skip,
  type Branch,
  type QuestionId,
  type Ready,
} from "@/lib/register/question-flow"
import type { FieldDef } from "@/lib/register/step2-fields"
import type { Prefill } from "@/lib/register/prefill"
import { answerLine, BUTTON_TEXT, questionName, questionText, STEP2_HEAD, type AnswerValues, type QuestionState } from "@/lib/register/question-text"

export type Step2BodyProps = {
  current: QuestionId
  setCurrent: (id: QuestionId) => void
  ready: Ready
  /** 올리기 방법 · 실행 코드 — 나오는 물음이 이것으로 정해진다 */
  branch: Branch
  /** 모델 패키지인가 · 실행 코드가 꼭 필요한가 — 물음 글이 따른다 */
  state: QuestionState
  answers: AnswerValues
  /** 고른 AAS 에 맞춘 칸 목록(fieldsForAas). */
  fields: readonly FieldDef[]
  aas: AasSummary
  inference: InferenceView
  model: ModelView
  dataset: DatasetView
  /** 이미 가진 값으로 미리 채운 글 칸(출처 줄) */
  prefill: Prefill
  /** 첫 물음의 「이전」: 1 단계로. */
  onLeaveFirst: () => void
  /** 끝 물음의 「입력 내용 검토」: 3 단계로. */
  onReview: () => void
  /** 모든 물음이 채워졌나(검토로 갈 수 있나). */
  reviewReady: boolean
  /** 선택 물음을 넘길 때 그 값을 비운다. */
  onSkipped: (id: QuestionId) => void
  /** 칸 단위 찬 것 · 남은 것(0250) — 위 띠 아래 접힘 줄. */
  tally: readonly FieldTallyRow[]
}

type Shown = Exclude<QuestionId, "D3">

export function Step2Body(p: Step2BodyProps) {
  const { current } = p
  const go = (id: QuestionId) => {
    p.setCurrent(id)
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" })
  }
  const questions = activeFor(p.branch)
  // 「넘기기」 는 선택 물음만. 실행 코드가 꼭 필요한 모델 파일이면 그 물음은 넘길 수 없다.
  const skippable = questionOf(current).optional && !(current === "ME" && p.state.entryNeeded)
  const last = isLast(current)
  const nav: QuestionNav = {
    onPrev: () => (current === FIRST_QUESTION ? p.onLeaveFirst() : go(back(current, questions))),
    onNext: () => (last ? p.onReview() : go(advance(current, p.ready, questions))),
    nextDisabled: last ? !p.ready[current] || !p.reviewReady : !canNext(current, p.ready, questions),
    nextLabel: current === "A1" ? BUTTON_TEXT.confirmAas : last ? BUTTON_TEXT.review : undefined,
    onSkip: skippable
      ? () => {
          p.onSkipped(current)
          // 실행 코드를 넘기면 그 코드의 라이브러리 목록 물음도 없다
          go(skip(current, current === "ME" ? activeFor({ ...p.branch, hasEntry: false }) : questions))
        }
      : undefined,
  }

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

      <QuestionBand current={current} list={questions} onOpen={go} />
      <FieldTally rows={p.tally} packaged={p.state.packaged} />

      <div className="flex flex-col gap-2">
        {answeredBefore(current, questions).map((id) => (
          <AnsweredRow key={id} id={id} name={questionName(id as Shown, p.state)} answer={answerLine(id, p.answers, p.fields)} onEdit={() => go(reopen(id, questions))} />
        ))}
      </div>

      <QuestionFields id={current as Shown} views={{ aas: p.aas, inference: p.inference, model: p.model, dataset: p.dataset, prefill: p.prefill }} nav={nav} list={p.fields} text={questionText(current as Shown, p.state)} />
    </div>
  )
}
