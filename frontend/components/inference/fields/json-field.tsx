"use client"

import { Textarea } from "@/components/ui/textarea"

import type { FieldPartProps } from "./types"

// 모르는 dtype 은 JSON 글자로 받는다. 값은 쓴 그대로 보낸다.
export function JsonField({ value, onChange, ariaLabel, invalid, disabled }: FieldPartProps) {
  return (
    <Textarea
      className="min-h-16 w-full min-w-0 font-mono"
      aria-label={ariaLabel}
      aria-invalid={invalid || undefined}
      placeholder="JSON"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}
