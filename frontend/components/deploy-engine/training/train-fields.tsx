"use client"

import type { ReactNode } from "react"

import type { TrainForm } from "@/lib/training/request-body"

export const CONTROL =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30"

export type FormProps = {
  form: TrainForm
  set: (patch: Partial<TrainForm>) => void
  errors: Record<string, string>
}

// 엔진 본문 칸 이름은 화면에 쓰지 않고 data-engine-field 와 마우스 올림 글로만 남긴다(개발 확인용). 칸 검사 문구는 칸 바로 아래.
export function Field({
  label,
  engine,
  error,
  errorKey,
  hint,
  children,
}: {
  label: string
  engine: string
  error?: string
  errorKey: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-medium" data-engine-field={engine} title={engine}>
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && (
        <p className="text-xs text-destructive" role="alert" data-testid={`train-error-${errorKey}`}>
          {error}
        </p>
      )}
    </div>
  )
}
