"use client"

import { modalityWord, problemWord } from "@/lib/register/code-words"
import type { AasFacts, DraftCheck } from "@/lib/register/draft"
import { FIELD_NAME, WHY } from "@/lib/register/field-names"
import { originOf, type Origin } from "@/lib/register/source-line"

import { FieldError, fieldId, ReadValue, ValueField } from "./fields"

/** 추론에 필요한 값. 고치는 칸이 아니라 무엇이 요청에 실리는지와 어디서 왔는지를 보인다. */
export function InferenceRows({ scope, facts, check, error }: { scope: number; facts: AasFacts; check: DraftCheck; error?: string }) {
  const id = fieldId(scope, "model.inference")
  const { modality, outputTarget, outputNames, problem } = facts.prefill
  const fromAas = (value: string) => originOf(value, { aas: value || null })
  const names = outputNames.value.join(" · ")
  const problemCode = check.inference.ok ? check.inference.body.problem.value : problem.value
  const problemText = problemCode ? problemWord(problemCode) : ""
  const problemOrigin: Origin = problem.value
    ? fromAas(problemText)
    : originOf(problemText, { aas: null, derived: problemText ? { value: problemText, kind: "default" } : null })
  const labels = check.inference.ok ? check.inference.body.class_values.value.join(" · ") : ""
  const modalityText = modality.value ? modalityWord(modality.value) : ""

  const rows: { key: string; label: string; value: string; origin: Origin }[] = [
    { key: "modality", label: FIELD_NAME.modality, value: modalityText, origin: fromAas(modalityText) },
    { key: "target", label: FIELD_NAME.target, value: outputTarget.value, origin: fromAas(outputTarget.value) },
    { key: "outputs", label: FIELD_NAME.outputNames, value: names, origin: fromAas(names) },
    { key: "problem", label: FIELD_NAME.problem, value: problemText, origin: problemOrigin },
    ...(problemCode === "classification"
      ? [{ key: "labels", label: FIELD_NAME.classValues, value: labels, origin: originOf(labels, { aas: null, derived: labels ? { value: labels, kind: "datasetFile" } : null }) }]
      : []),
  ]

  return (
    <div id={id} tabIndex={-1} className="flex flex-col gap-4 outline-none">
      <div className="flex flex-col gap-1">
        <h4 className="text-base font-semibold">추론 정보</h4>
        <p className="text-sm leading-relaxed text-muted-foreground">{WHY.inference}</p>
      </div>
      <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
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
