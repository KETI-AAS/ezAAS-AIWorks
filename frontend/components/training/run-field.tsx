"use client"

import type { ReactNode } from "react"

import type { TrainForm } from "@/lib/training/request-body"

// 6단계 칸 한 개: 이름 · 칸 · 곁에 바로 보이는 한 줄 설명 · 칸 오류. 엔진 칸 이름은 내지 않는다.
export const RUN_INPUT =
  "h-9 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30"

// 6단계 절들이 같이 받는 값. disabled 는 학습이 도는 동안 칸을 잠근다.
export type RunFormProps = {
  form: TrainForm
  set: (patch: Partial<TrainForm>) => void
  errors: Record<string, string>
  disabled: boolean
}

export function RunField({
  label,
  hint,
  error,
  errorKey,
  children,
}: {
  label: string
  hint?: string
  error?: string
  errorKey: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-medium">{label}</p>
      {children}
      {hint && <p className="text-xs leading-5 text-muted-foreground">{hint}</p>}
      {error && (
        <p className="text-xs text-destructive" data-testid={`train-error-${errorKey}`}>
          {error}
        </p>
      )}
    </div>
  )
}

// 절 머리: 번호 동그라미 · 이름 · 한 줄 설명(v1 학습 설정의 머리 꼴).
export function SectionHead({ num, title, hint }: { num: string; title: string; hint: string }) {
  return (
    <div className="mb-4">
      <div className="flex items-center gap-2">
        <span className="flex size-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{num}</span>
        <h4 className="font-semibold">{title}</h4>
      </div>
      <p className="mt-1.5 pl-8 text-sm text-muted-foreground">{hint}</p>
    </div>
  )
}
