import { FileQuestion } from "lucide-react"

import type { FieldPartProps } from "./types"

export const UNSUPPORTED_TEXT = "이 칸 부품은 아직 없습니다. 객체 저장소를 고른 뒤 만듭니다."

export function UnsupportedField({ field }: FieldPartProps) {
  return (
    <div
      data-testid="unsupported-field"
      className="flex items-start gap-2 rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2 text-sm text-muted-foreground"
    >
      <FileQuestion className="mt-0.5 size-4 shrink-0" />
      <div>
        <p>{UNSUPPORTED_TEXT}</p>
        <p className="mt-0.5 font-mono text-xs">{field.dtype}</p>
      </div>
    </div>
  )
}
