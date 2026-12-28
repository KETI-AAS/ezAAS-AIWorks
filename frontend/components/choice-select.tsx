"use client"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"

// 글자 목록에서 하나 고르는 칸. 날 <select> 대신 shadcn Select(ui/select) 로 그린다.
// 값과 onChange 는 날 <select> 때와 같은 문자열이다 — 부르는 쪽 상태 코드를 바꾸지 않아도 된다.
export type Choice = { value: string; label: string }

// "" (전체 · 사용 안 함 · 고른다 같은 빈 선택)도 항목으로 고를 수 있게, 안에서만 다른 값으로 바꿔 넘긴다.
// Base UI Select 는 값이 없으면(null) 자리 글자(placeholder)를 보인다.
const EMPTY = "__empty__"
const toInner = (v: string) => (v === "" ? EMPTY : v)
const toOuter = (v: string) => (v === EMPTY ? "" : v)

export function ChoiceSelect({
  value,
  onChange,
  choices,
  placeholder = "고른다",
  disabled,
  className,
  testId,
  ariaLabel,
  id,
  ariaDescribedBy,
  ariaInvalid,
}: {
  value: string
  onChange: (value: string) => void
  choices: Choice[]
  placeholder?: string
  disabled?: boolean
  className?: string
  // 고르는 칸에 붙는다. 항목에는 `<testId>-option-<값>` 이 붙는다(시험이 항목을 값으로 누를 수 있게)
  testId?: string
  ariaLabel?: string
  // 이름표(label htmlFor)와 도움말 · 오류를 잇는 값
  id?: string
  ariaDescribedBy?: string
  ariaInvalid?: boolean
}) {
  const inner = value === "" && !choices.some((c) => c.value === "") ? null : toInner(value)
  return (
    <Select id={id} value={inner} disabled={disabled} onValueChange={(v) => onChange(toOuter((v as string | null) ?? ""))}>
      <SelectTrigger className={cn("w-full min-w-0", className)} data-testid={testId} aria-label={ariaLabel} aria-describedby={ariaDescribedBy} aria-invalid={ariaInvalid}>
        <SelectValue placeholder={placeholder}>
          {(v: string | null) => choices.find((c) => toInner(c.value) === v)?.label ?? placeholder}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {choices.map((c) => (
          <SelectItem
            key={c.value}
            value={toInner(c.value)}
            data-testid={testId ? `${testId}-option-${c.value === "" ? "empty" : c.value}` : undefined}
          >
            {c.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
