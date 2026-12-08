"use client"

import { paramSourceText } from "@/lib/training/param-origin"
import type { ParamField } from "@/lib/training/params"

import type { RunFormProps } from "./run-field"

// 칸 아래 출처 한 줄: AAS 에서 · 엔진 기본값 · 직접 입력. AAS 안 경로는 글 대신 data-from 에(영어 낱말이라 화면 글에 넣지 않는다).
export function ParamSource({ field, props }: { field: ParamField; props: RunFormProps }) {
  const origin = props.form.paramOrigins?.[field.name]
  const text = paramSourceText(field, origin, props.form.params[field.name] ?? "")
  return (
    <p className="text-xs leading-5 text-muted-foreground" data-testid={`train-param-source-${field.name}`} data-from={origin?.source === "aas" ? origin.from : undefined}>
      {text}
    </p>
  )
}
