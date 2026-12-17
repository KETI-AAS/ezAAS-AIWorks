"use client"

import { modalityWord, problemWord } from "@/lib/register/code-words"
import { TermTip } from "@/components/ui/term-tip"
import { cn } from "@/lib/utils"
import type { AasFacts, Draft, DraftCheck } from "@/lib/register/draft"
import { PROBLEM_OPTIONS } from "@/lib/register/inference-fields"
import { FIELD_NAME, WHY } from "@/lib/register/field-names"
import { originOf, type Origin } from "@/lib/register/source-line"

import { controlClass, FieldError, fieldId, ReadValue, ValueField } from "./fields"

type Props = {
  scope: number
  draft: Draft
  facts: AasFacts
  check: DraftCheck
  error?: string
  /** 태스크와 문제 유형이 다를 때의 알림 글 */
  notice: string | null
  onChange: (next: (draft: Draft) => Draft) => void
}

/** 추론에 필요한 값. 무엇이 요청에 실리는지와 어디서 왔는지를 보인다. 사람이 고치는 것은 문제 유형 하나다. */
export function InferenceRows({ scope, draft, facts, check, error, notice, onChange }: Props) {
  const id = fieldId(scope, "model.inference")
  const { modality, outputTarget, outputNames, problem } = facts.prefill
  const fromAas = (value: string) => originOf(value, { aas: value || null })
  const names = outputNames.value.join(" · ")
  const problemCode = check.inference.ok ? check.inference.body.problem.value : draft.problem || problem.value
  const problemText = problemCode ? problemWord(problemCode) : ""
  const problemOrigin: Origin = problem.value || draft.problem
    ? originOf(problemText, { aas: problem.value ? problemWord(problem.value) : null })
    : originOf(problemText, { aas: null, derived: problemText ? { value: problemText, kind: "default" } : null })
  const labels = check.inference.ok ? check.inference.body.class_values.value.join(" · ") : ""
  const modalityText = modality.value ? modalityWord(modality.value) : ""

  const rows: { key: string; label: string; value: string; origin: Origin }[] = [
    { key: "modality", label: FIELD_NAME.modality, value: modalityText, origin: fromAas(modalityText) },
    { key: "target", label: FIELD_NAME.target, value: outputTarget.value, origin: fromAas(outputTarget.value) },
    { key: "outputs", label: FIELD_NAME.outputNames, value: names, origin: fromAas(names) },
    ...(problemCode === "classification"
      ? [{ key: "labels", label: FIELD_NAME.classValues, value: labels, origin: originOf(labels, { aas: null, derived: labels ? { value: labels, kind: "datasetFile" } : null }) }]
      : []),
  ]

  return (
    <div id={id} tabIndex={-1} className="flex flex-col gap-4 outline-none">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1">
          <h4 className="text-base font-semibold">추론 정보</h4>
          <TermTip k="inference" />
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">{WHY.inference}</p>
      </div>
      <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
        <ValueField id={`${id}-problem`} label={FIELD_NAME.problem} origin={problemOrigin}>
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
        {rows.map((row) => (
          <ValueField key={row.key} id={`${id}-${row.key}`} label={row.label} origin={row.origin} control={false}>
            <ReadValue>{row.value}</ReadValue>
          </ValueField>
        ))}
      </div>
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
    </div>
  )
}
