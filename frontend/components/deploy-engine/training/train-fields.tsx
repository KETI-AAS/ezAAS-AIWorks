"use client"

import { createContext, useContext, useId, type ComponentProps, type ReactNode } from "react"

import { ChoiceSelect } from "@/components/choice-select"
import { Input } from "@/components/ui/input"
import type { TrainForm } from "@/lib/training/request-body"

export const CONTROL =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30"

export type FormProps = {
  form: TrainForm
  set: (patch: Partial<TrainForm>) => void
  errors: Record<string, string>
}

type Control = { id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }
const FieldContext = createContext<Control>({})

/** Field 안의 칸이 받아 붙일 id · 설명 연결. */
export const useFieldControl = () => useContext(FieldContext)

// 엔진 본문 칸 이름은 화면에 쓰지 않고 data-engine-field 로만 남긴다(개발 확인용). 칸 검사 문구는 칸 바로 아래.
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
  const id = useId()
  const described = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ")
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-medium" htmlFor={id} data-engine-field={engine}>
        {label}
      </label>
      <FieldContext.Provider value={{ id, "aria-describedby": described || undefined, "aria-invalid": error ? true : undefined }}>{children}</FieldContext.Provider>
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-xs text-destructive" role="alert" data-testid={`train-error-${errorKey}`}>
          {error}
        </p>
      )}
    </div>
  )
}

export function FieldSelect(props: Omit<ComponentProps<typeof ChoiceSelect>, "id" | "ariaDescribedBy" | "ariaInvalid">) {
  const field = useFieldControl()
  return <ChoiceSelect {...props} id={field.id} ariaDescribedBy={field["aria-describedby"]} ariaInvalid={field["aria-invalid"]} />
}

export function FieldInput(props: ComponentProps<typeof Input>) {
  return <Input {...useFieldControl()} {...props} />
}
