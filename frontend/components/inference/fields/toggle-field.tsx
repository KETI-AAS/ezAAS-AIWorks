"use client"

import { Toggle } from "@/components/ui/toggle"

import type { FieldPartProps } from "./types"

// 켬 = true, 끔 = false, 건드리지 않음 = 빈 값.
export function ToggleField({ value, onChange, ariaLabel, invalid, disabled }: FieldPartProps) {
  return (
    <Toggle
      variant="outline"
      aria-label={ariaLabel}
      aria-invalid={invalid || undefined}
      pressed={value === "true"}
      disabled={disabled}
      onPressedChange={(p) => onChange(p ? "true" : "false")}
    >
      {value === "true" ? "예" : value === "false" ? "아니오" : "선택 안 함"}
    </Toggle>
  )
}
