"use client"

// 기준 답 파일을 고르면 타깃 열의 고유값으로 라벨 칸을 채운다(카드 0231). 규칙은 lib/register/class-values-from-answer 에 있다.
import { useEffect, useRef } from "react"

import type { ReferenceRead } from "@/lib/register/bundle/reference"
import { answerFill, classValuesFromAnswer } from "@/lib/register/class-values-from-answer"
import type { InferenceForm } from "@/lib/register/inference-fields"
import { NOTE_TEXT } from "@/lib/register/question-text"

export function useAnswerLabels(o: {
  answer: ReferenceRead | null
  inference: InferenceForm
  /** AAS 가 준 라벨 글(없으면 "") */
  aas: string
  setForm: (next: (form: InferenceForm) => InferenceForm) => void
}): { values: string; reason: string | null } {
  const { answer, aas, setForm } = o
  const classification = o.inference.problem === "classification"
  const read = classification && answer?.ok ? classValuesFromAnswer(answer.file, o.inference.outputTarget) : null
  const values = read?.ok ? read.values.join(";") : ""
  const reason = classification && answer && !answer.ok ? answer.reason : read && !read.ok ? NOTE_TEXT.labelsNotRead : null
  const filled = useRef("")
  // 파일 · 타깃 열 · 문제 종류 · AAS 가 바뀔 때만 다시 채운다(사람이 칸을 지웠다고 되살리지 않는다)
  useEffect(() => {
    const before = filled.current
    filled.current = aas ? "" : values
    setForm((form) => {
      const next = answerFill({ current: form.classValues, aas, filled: before, answer: values })
      return next === null ? form : { ...form, classValues: next }
    })
  }, [values, aas, setForm])
  return { values, reason }
}
