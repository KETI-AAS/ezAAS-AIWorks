"use client"

import { Input } from "@/components/ui/input"

import type { FieldPartProps } from "./types"

export function NumberField({ field, value, onChange, ariaLabel, invalid, disabled }: FieldPartProps) {
  return (
    <Input
      type="number"
      inputMode={field.dtype === "int" ? "numeric" : "decimal"}
      step={field.dtype === "int" ? 1 : "any"}
      className="w-full min-w-0 font-mono"
      aria-label={ariaLabel}
      aria-invalid={invalid || undefined}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}
