"use client"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

import type { FieldPartProps } from "./types"

export function SelectField({ field, value, onChange, ariaLabel, invalid, disabled }: FieldPartProps) {
  const options = field.allowedValues ?? []
  return (
    <Select value={value === "" ? null : value} disabled={disabled} onValueChange={(v) => onChange(v ?? "")}>
      <SelectTrigger className="w-full min-w-0" aria-label={ariaLabel} aria-invalid={invalid || undefined}>
        <SelectValue placeholder="선택" />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
