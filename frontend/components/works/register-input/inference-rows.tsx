"use client"

import { AlertTriangle, CheckCircle2, Info } from "lucide-react"
import { useId } from "react"

import { problemWord } from "@/lib/register/code-words"
import { TermTip } from "@/components/ui/term-tip"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { NO_INFERENCE_EDIT, type AasFacts, type Draft, type DraftCheck } from "@/lib/register/draft"
import { PROBLEM_OPTIONS } from "@/lib/register/inference-fields"
import { inferenceCardOf, inferenceValues, NOT_IN_REGISTER_BADGE, NOT_IN_REGISTER_TIP, type EditableKey } from "@/lib/register/inference-card"
import { FIELD_NAME, WHY } from "@/lib/register/field-names"
import { originOf, type Origin } from "@/lib/register/source-line"
import { truthOfFacts, type InputTruth } from "@/lib/register/input-truth"

import { controlClass, fieldId, ValueField } from "./fields"
import { InputCheck } from "./input-check"

type Props = {
  scope: number
  draft: Draft
  facts: AasFacts
  check: DraftCheck
  /** 태스크와 문제 유형이 다를 때의 알림 글 */
  notice: string | null
  /** 모델 파일 · 데이터셋 파일까지 맞댄 결과. 없으면 AAS 만으로 맞댄다. */
  truth?: InputTruth | null
  onChange: (next: (draft: Draft) => Draft) => void
}

/** 「아직 등록에 반영되지 않아요」 옆의 ⓘ. 용어 풀이(GLOSSARY)가 아니라 이 칸만의 안내라 따로 둔다. */
function NoteTip({ text }: { text: string }) {
  const descId = useId()
  return (
    <>
      <Tooltip>
        <TooltipTrigger type="button" delay={150} aria-label="반영 안내" aria-describedby={descId} className="inline-flex shrink-0 cursor-help items-center justify-center rounded-full p-0.5 text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <Info aria-hidden className="size-4" />
        </TooltipTrigger>
        <TooltipContent side="top" className="text-left leading-relaxed">
          {text}
        </TooltipContent>
      </Tooltip>
      <span id={descId} hidden>
        {text}
      </span>
    </>
  )
}

const FIELD_LABEL: Record<EditableKey, string> = { modality: FIELD_NAME.modality, target: FIELD_NAME.target, outputNames: FIELD_NAME.outputNames }
const PLACEHOLDER: Record<EditableKey, string> = { modality: "예: 정형 데이터", target: "맞히는 열 이름", outputNames: "예: predicted" }

/**
 * 추론에 필요한 값. 모달리티 · 타깃 열 · 출력 이름은 AAS 값으로 미리 채워진 입력 칸이고(고치면 아래에 AAS 원래 값을 함께 보인다),
 * 문제 유형은 고르는 칸이다. 고친 값은 아직 등록 요청에 실리지 않는다(칸마다 그렇게 말한다).
 */
export function InferenceRows({ scope, draft, facts, check, notice, truth, onChange }: Props) {
  const id = fieldId(scope, "model.inference")
  const card = inferenceCardOf(facts, check)
  const values = inferenceValues(draft, facts)
  const { problem } = facts.prefill
  const problemCode = check.inference.ok ? check.inference.body.problem.value : draft.problem || problem.value
  const problemText = problemCode ? problemWord(problemCode) : ""
  const problemOrigin: Origin = problem.value || draft.problem
    ? originOf(problemText, { aas: problem.value ? problemWord(problem.value) : null })
    : originOf(problemText, { aas: null, derived: problemText ? { value: problemText, kind: "default" } : null })
  const labels = check.inference.ok ? check.inference.body.class_values.value.join(" · ") : ""
  const edit = (key: EditableKey, value: string) => onChange((d) => ({ ...d, inferenceEdit: { ...(d.inferenceEdit ?? NO_INFERENCE_EDIT), [key]: value } }))

  const ok = card.kind === "ok"
  const tone = ok ? "border-success/40 bg-success/5" : card.kind === "missing" ? "border-destructive/50 bg-destructive/5" : "border-warning/60 bg-warning/10"
  const Icon = ok ? CheckCircle2 : AlertTriangle

  return (
    <>
    <div id={id} tabIndex={-1} className={cn("flex flex-col gap-4 rounded-xl border p-4 outline-none md:p-5", tone)}>
      <div data-inference-card={card.kind} className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <Icon aria-hidden className={cn("size-5 shrink-0", ok ? "text-success" : card.kind === "missing" ? "text-destructive" : "text-warning-foreground")} />
          <h4 className="text-base font-semibold">{ok ? "AAS 추론 정보를 불러왔어요" : card.title}</h4>
          <TermTip k="inference" />
        </div>
        {ok ? (
          <p className="text-sm leading-relaxed text-muted-foreground">{WHY.inference}</p>
        ) : (
          <>
            <p role="status" data-inference-message className="text-sm font-medium leading-relaxed">
              {card.message}
            </p>
            {card.kind === "missing" ? (
              <ul aria-label="없는 항목" className="flex flex-wrap gap-1.5">
                {card.chips.map((chip) => (
                  <li key={chip} data-missing-chip className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-[13px] font-semibold text-destructive">
                    {chip}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </div>

      <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
        <ValueField id={`${id}-problem`} label={FIELD_NAME.problem} origin={problemOrigin} className="rounded-lg bg-card p-3 ring-1 ring-border">
          <select
            id={`${id}-problem`}
            value={problemCode}
            onChange={(e) => {
              const chosen = e.target.value
              onChange((d) => ({ ...d, problem: chosen === problem.value ? "" : chosen }))
            }}
            className={cn(controlClass(false), "h-11", !problemCode && "text-muted-foreground")}
          >
            {problemCode ? null : <option value="">고르지 않음</option>}
            {PROBLEM_OPTIONS.map((o) => (
              <option key={o.value} value={o.value} className="text-foreground">
                {o.label}
              </option>
            ))}
          </select>
          {notice ? (
            <p role="status" data-task-mismatch className="text-sm font-medium leading-relaxed">
              {notice}
            </p>
          ) : null}
        </ValueField>
        {(["modality", "target", "outputNames"] as const).map((key) => {
          const v = values[key]
          const inputId = `${id}-${key}`
          return (
            <ValueField key={key} id={inputId} label={FIELD_LABEL[key]} origin={originOf(v.value, { aas: v.aas || null, editable: true })} className="rounded-lg bg-card p-3 ring-1 ring-border">
              <input id={inputId} value={v.value} placeholder={`없음 — ${PLACEHOLDER[key]}`} onChange={(e) => edit(key, e.target.value)} className={cn(controlClass(false), "h-11")} />
              {v.edited ? (
                <p data-aas-original className="text-sm font-medium">
                  AAS: {v.aas || "없음"}
                </p>
              ) : null}
              <p data-not-applied className="flex items-center gap-1 text-[13px] text-muted-foreground">
                <span className="rounded bg-muted px-1.5 py-0.5 font-medium">{NOT_IN_REGISTER_BADGE}</span>
                <NoteTip text={NOT_IN_REGISTER_TIP} />
              </p>
            </ValueField>
          )
        })}
        {problemCode === "classification" ? (
          <ValueField id={`${id}-labels`} label={FIELD_NAME.classValues} origin={originOf(labels, { aas: null, derived: labels ? { value: labels, kind: "datasetFile" } : null })} control={false} className="rounded-lg bg-card p-3 ring-1 ring-border">
            <p className="flex min-h-11 items-center break-all rounded-lg bg-muted/50 px-3.5 py-2 text-[15px] font-medium">{labels || "없음"}</p>
          </ValueField>
        ) : null}
      </div>
    </div>
    <InputCheck truth={truth ?? truthOfFacts(facts, null, null)} />
    </>
  )
}
