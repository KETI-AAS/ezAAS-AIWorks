"use client"

import { Input } from "@/components/ui/input"

import type { FieldPartProps } from "./types"

export function TextField({ value, onChange, ariaLabel, invalid, disabled }: FieldPartProps) {
  return (
    <Input
      className="w-full min-w-0"
      aria-label={ariaLabel}
      aria-invalid={invalid || undefined}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}
