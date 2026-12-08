"use client"

import { paramSourceText } from "@/lib/training/param-origin"
import type { ParamField } from "@/lib/training/params"

import type { RunFormProps } from "./run-field"

// 칸 아래 출처 한 줄: 모델 AAS 학습 설정에서 · 엔진 기본값 · 직접 고침.
export function ParamSource({ field, props }: { field: ParamField; props: RunFormProps }) {
  const text = paramSourceText(field, props.form.paramOrigins?.[field.name], props.form.params[field.name] ?? "")
  return (
    <p className="text-xs leading-5 text-muted-foreground" data-testid={`train-param-source-${field.name}`}>
      {text}
    </p>
  )
}
